import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import {
	beforeRender,
	extend,
	injectStore,
	NgtArgs,
	NgtObjectEvents,
	NgtThreeElements,
	omit,
	pick,
} from 'angular-three';
import { textureResource } from 'angular-three-soba/loaders';
import { ImageMaterial } from 'angular-three-soba/shaders';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Mesh, PlaneGeometry } from 'three';

function resolvePositiveDimension(...candidates: unknown[]): number {
	for (const candidate of candidates) {
		if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
			return candidate;
		}
	}
	return 1;
}

function getImageBounds(texture: THREE.Texture | null): [number, number] {
	const image = texture?.image as
		| {
				videoWidth?: number;
				videoHeight?: number;
				naturalWidth?: number;
				naturalHeight?: number;
				width?: number;
				height?: number;
		  }
		| undefined;

	if (!image || typeof image !== 'object') return [1, 1];

	return [
		resolvePositiveDimension(image.videoWidth, image.naturalWidth, image.width),
		resolvePositiveDimension(image.videoHeight, image.naturalHeight, image.height),
	];
}

/**
 * Configuration options for the {@link NgtsImage} component.
 */
export interface NgtsImageOptions extends Omit<
	Partial<NgtThreeElements['ngt-mesh']>,
	'scale' | 'geometry' | 'material'
> {
	/**
	 * Number of width and height segments for the default plane geometry.
	 * @default 1
	 */
	segments: number;
	/**
	 * Uniform or 2D `[width, height]` scale of the image plane.
	 * @default 1
	 */
	scale: number | [number, number];
	/**
	 * Optional caller-owned geometry replacing the default plane geometry.
	 * Never disposed by `NgtsImage`.
	 */
	geometry?: THREE.BufferGeometry;
	/**
	 * Tint color multiplied with the sampled image texture.
	 * @default 'white'
	 */
	color: THREE.ColorRepresentation;
	/**
	 * Cover zoom factor (`>= 1` zooms in around the center).
	 * @default 1
	 */
	zoom: number;
	/**
	 * Rounded corner radius in plane-scale units.
	 * @default 0
	 */
	radius: number;
	/**
	 * Grayscale blend factor in `[0, 1]`.
	 * @default 0
	 */
	grayscale: number;
	/**
	 * Whether the material is affected by renderer tone mapping.
	 * @default true
	 */
	toneMapped?: boolean;
	/**
	 * Explicit transparency override. Defaults to `radius > 0 || opacity < 1`.
	 */
	transparent?: boolean;
	/**
	 * Opacity multiplier in `[0, 1]`.
	 * @default 1
	 */
	opacity: number;
	/**
	 * Which face side to render.
	 * @default THREE.FrontSide
	 */
	side?: THREE.Side;
}

const defaultImageOptions: NgtsImageOptions = {
	segments: 1,
	scale: 1,
	color: 'white',
	zoom: 1,
	radius: 0,
	grayscale: 0,
	toneMapped: true,
	opacity: 1,
	side: THREE.FrontSide,
};

/**
 * Renders a cover-fitted image plane using {@link ImageMaterial}, supporting URL loading
 * via {@link textureResource} or a direct `THREE.Texture`, rounded corners, tinting,
 * grayscale, zoom, and optional caller-owned custom geometry.
 *
 * @example
 * ```html
 * <ngts-image url="/photo.jpg" [options]="{ scale: [4, 3], radius: 0.2, zoom: 1.1 }" />
 * ```
 *
 * @example
 * ```html
 * <ngts-image [texture]="myTexture()" [options]="{ grayscale: 0.5, opacity: 0.9 }" />
 * ```
 */
@Component({
	selector: 'ngts-image',
	template: `
		@if (resolvedTexture(); as map) {
			<ngt-mesh #mesh [scale]="meshScale()" [parameters]="meshParameters()">
				@if (!customGeometry()) {
					<ngt-plane-geometry *args="[1, 1, segments(), segments()]" />
				}
				<ngt-image-material
					#material
					[map]="map"
					[color]="color()"
					[scale]="planeBounds()"
					[imageBounds]="imageBounds()"
					[zoom]="zoom()"
					[radius]="radius()"
					[grayscale]="grayscale()"
					[opacity]="opacity()"
					[transparent]="transparent()"
					[toneMapped]="toneMapped()"
					[side]="side()"
				/>
				<ng-content />
			</ngt-mesh>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs],
	hostDirectives: [
		{
			directive: NgtObjectEvents,
			outputs: [
				'click',
				'dblclick',
				'contextmenu',
				'pointerup',
				'pointerdown',
				'pointerover',
				'pointerout',
				'pointerenter',
				'pointerleave',
				'pointermove',
				'pointermissed',
				'pointercancel',
				'wheel',
			],
		},
	],
})
export class NgtsImage {
	/**
	 * Optional texture URL to load when `[texture]` is not provided.
	 */
	url = input<string>();

	/**
	 * Direct `THREE.Texture` instance; takes precedence over `url` and skips URL loading.
	 */
	texture = input<THREE.Texture | null>(null);

	/**
	 * Configuration options for image layout, shader uniforms, and mesh props.
	 */
	options = input(defaultImageOptions, { transform: mergeInputs(defaultImageOptions) });

	private parameters = omit(this.options, [
		'segments',
		'scale',
		'geometry',
		'color',
		'zoom',
		'radius',
		'grayscale',
		'toneMapped',
		'transparent',
		'opacity',
		'side',
	]);

	protected segments = pick(this.options, 'segments');
	private scaleOption = pick(this.options, 'scale');
	protected customGeometry = pick(this.options, 'geometry');
	protected color = pick(this.options, 'color');
	protected zoom = pick(this.options, 'zoom');
	protected radius = pick(this.options, 'radius');
	protected grayscale = pick(this.options, 'grayscale');
	private toneMappedOption = pick(this.options, 'toneMapped');
	private transparentOption = pick(this.options, 'transparent');
	protected opacity = pick(this.options, 'opacity');
	private sideOption = pick(this.options, 'side');

	// pass [] when a direct texture is provided or url is unset so no fetch runs
	private loadedTexture = textureResource(() => {
		if (this.texture()) return [];
		const url = this.url();
		return url ? [url] : [];
	});

	protected resolvedTexture = computed<THREE.Texture | null>(() => {
		const direct = this.texture();
		if (direct) return direct;
		if (!this.url()) return null;
		return this.loadedTexture.hasValue() ? (this.loadedTexture.value()[0] ?? null) : null;
	});

	private scalePair = computed<[number, number]>(() => {
		const scale = this.scaleOption();
		return Array.isArray(scale) ? [scale[0], scale[1]] : [scale, scale];
	});

	protected meshScale = computed<[number, number, number]>(() => {
		const [sx, sy] = this.scalePair();
		return [sx, sy, 1];
	});

	protected meshParameters = computed(() => {
		const params = this.parameters();
		const geometry = this.customGeometry();
		return geometry ? { ...params, geometry } : params;
	});

	protected planeBounds = computed<[number, number]>(() => {
		const [sx, sy] = this.scalePair();
		const geometry = this.customGeometry();
		if (!geometry) return [sx, sy];

		if (!geometry.boundingBox) {
			geometry.computeBoundingBox();
		}

		const box = geometry.boundingBox;
		if (box && !box.isEmpty()) {
			const w = box.max.x - box.min.x;
			const h = box.max.y - box.min.y;
			if (w > 0 && h > 0) {
				return [sx * w, sy * h];
			}
		}

		return [sx, sy];
	});

	protected imageBounds = computed<[number, number]>(() => getImageBounds(this.resolvedTexture()));

	protected transparent = computed(() => this.transparentOption() ?? (this.radius() > 0 || this.opacity() < 1));
	protected toneMapped = computed(() => this.toneMappedOption() ?? true);
	protected side = computed(() => this.sideOption() ?? THREE.FrontSide);

	/**
	 * Reference to the underlying `THREE.Mesh` when a texture is resolved.
	 */
	meshRef = viewChild<ElementRef<THREE.Mesh>>('mesh');

	/**
	 * Reference to the underlying {@link ImageMaterial} when a texture is resolved.
	 */
	materialRef = viewChild<ElementRef<InstanceType<typeof ImageMaterial>>>('material');

	/**
	 * Texture loading error when loading via `url`; `undefined` when a direct `texture` is provided.
	 */
	error = computed(() => (this.texture() ? undefined : this.loadedTexture.error()));

	private store = injectStore();

	constructor() {
		extend({ Mesh, PlaneGeometry, ImageMaterial });

		const objectEvents = inject(NgtObjectEvents, { host: true });
		objectEvents.events.set(this.meshRef);

		const syncImageBounds = () => {
			const texture = this.resolvedTexture();
			const material = this.materialRef()?.nativeElement;
			if (!texture || !material) return;

			const [w, h] = getImageBounds(texture);
			const current = material.uniforms['imageBounds']?.value as THREE.Vector2 | undefined;
			if (current && (current.x !== w || current.y !== h)) {
				current.set(w, h);
				this.store.snapshot.invalidate();
			}
		};

		// wake idle demand-mode canvases when async HTMLImageElement or HTMLVideoElement metadata arrives
		effect((onCleanup) => {
			const texture = this.resolvedTexture();
			const material = this.materialRef()?.nativeElement;
			if (!texture || !material) return;

			syncImageBounds();

			const image = texture.image as EventTarget | undefined;
			if (image && typeof image.addEventListener === 'function') {
				const onMediaReady = () => syncImageBounds();
				image.addEventListener('load', onMediaReady);
				image.addEventListener('loadedmetadata', onMediaReady);
				image.addEventListener('resize', onMediaReady);

				onCleanup(() => {
					image.removeEventListener('load', onMediaReady);
					image.removeEventListener('loadedmetadata', onMediaReady);
					image.removeEventListener('resize', onMediaReady);
				});
			}
		});

		beforeRender(() => {
			syncImageBounds();
		});
	}
}
