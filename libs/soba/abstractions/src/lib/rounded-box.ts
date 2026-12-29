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
	extend,
	injectStore,
	NgtArgs,
	NgtAttachable,
	NgtObjectEvents,
	NgtThreeElements,
	omit,
	pick,
} from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { ExtrudeGeometry, Mesh } from 'three';
import { toCreasedNormals } from 'three-stdlib';

const eps = 0.00001;

/**
 * Creates a rounded rectangle shape for extrusion.
 *
 * @param width - Width of the rectangle
 * @param height - Height of the rectangle
 * @param radius0 - Corner radius (must be > eps)
 * @returns A THREE.Shape representing the rounded rectangle
 */
function createShape(width: number, height: number, radius0: number) {
	const shape = new THREE.Shape();
	const radius = radius0 - eps;
	shape.absarc(eps, eps, eps, -Math.PI / 2, -Math.PI, true);
	shape.absarc(eps, height - radius * 2, eps, Math.PI, Math.PI / 2, true);
	shape.absarc(width - radius * 2, height - radius * 2, eps, Math.PI / 2, 0, true);
	shape.absarc(width - radius * 2, eps, eps, 0, -Math.PI / 2, true);
	return shape;
}

/**
 * Creates a sharp rectangle shape for un-beveled extrusion when radius is zero.
 */
function createSharpShape(width: number, height: number) {
	const shape = new THREE.Shape();
	shape.moveTo(0, 0);
	shape.lineTo(width, 0);
	shape.lineTo(width, height);
	shape.lineTo(0, height);
	shape.closePath();
	return shape;
}

/**
 * Configuration options for the {@link NgtsRoundedBox} component.
 */
export interface NgtsRoundedBoxOptions extends Partial<NgtThreeElements['ngt-mesh']> {
	/**
	 * Width of the box (X-axis).
	 * @default 1
	 */
	width: number;
	/**
	 * Height of the box (Y-axis).
	 * @default 1
	 */
	height: number;
	/**
	 * Depth of the box (Z-axis).
	 * @default 1
	 */
	depth: number;
	/**
	 * Radius of the rounded corners.
	 * @default 0.05
	 */
	radius: number;
	/**
	 * Number of curve segments for corner smoothness.
	 * @default 4
	 */
	smoothness: number;
	/**
	 * Number of bevel segments.
	 * @default 4
	 */
	bevelSegments: number;
	/**
	 * Number of extrusion steps.
	 * @default 1
	 */
	steps: number;
	/**
	 * Angle threshold for creased normals calculation (in radians).
	 * @default 0.4
	 */
	creaseAngle: number;
}

/**
 * Configuration options for the standalone {@link NgtsRoundedBoxGeometry} component.
 */
export type NgtsRoundedBoxGeometryOptions = Pick<
	NgtsRoundedBoxOptions,
	'width' | 'height' | 'depth' | 'radius' | 'smoothness' | 'bevelSegments' | 'steps' | 'creaseAngle'
>;

const defaultGeometryOptions: NgtsRoundedBoxGeometryOptions = {
	width: 1,
	height: 1,
	depth: 1,
	radius: 0.05,
	smoothness: 4,
	bevelSegments: 4,
	creaseAngle: 0.4,
	steps: 1,
};

const defaultOptions: NgtsRoundedBoxOptions = {
	...defaultGeometryOptions,
};

/**
 * Standalone geometry component producing a centered rounded-box `ExtrudeGeometry`
 * with creased normals. Can be attached to any mesh, instanced mesh, or custom object.
 *
 * @example
 * ```html
 * <ngt-mesh>
 *     <ngts-rounded-box-geometry [options]="{ width: 2, height: 1, depth: 1, radius: 0.1 }" />
 *     <ngt-mesh-standard-material color="orange" />
 * </ngt-mesh>
 * ```
 */
@Component({
	selector: 'ngts-rounded-box-geometry',
	template: `
		<ngt-extrude-geometry #geometry *args="[shape(), geometryParameters()]" [attach]="attach()">
			<ng-content />
		</ngt-extrude-geometry>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs],
})
export class NgtsRoundedBoxGeometry {
	/**
	 * Defines how the geometry attaches to its parent.
	 * @default 'geometry'
	 */
	attach = input<NgtAttachable>('geometry');

	/**
	 * Dimensions, corner radius, bevel, and crease angle options.
	 */
	options = input(defaultGeometryOptions, { transform: mergeInputs(defaultGeometryOptions) });

	private width = pick(this.options, 'width');
	private height = pick(this.options, 'height');
	private depth = pick(this.options, 'depth');
	private radius = pick(this.options, 'radius');
	private smoothness = pick(this.options, 'smoothness');
	private bevelSegments = pick(this.options, 'bevelSegments');
	private steps = pick(this.options, 'steps');
	private creaseAngle = pick(this.options, 'creaseAngle');

	/**
	 * Reference to the underlying `THREE.ExtrudeGeometry`.
	 */
	geometryRef = viewChild<ElementRef<THREE.ExtrudeGeometry>>('geometry');

	private clampedRadius = computed(() => {
		const maxRadius = Math.min(this.width(), this.height(), this.depth()) / 2;
		return THREE.MathUtils.clamp(this.radius(), 0, Math.max(0, maxRadius));
	});

	protected shape = computed(() => {
		const width = this.width();
		const height = this.height();
		const radius = this.clampedRadius();

		if (radius <= eps) {
			return createSharpShape(width, height);
		}

		return createShape(width, height, radius);
	});

	protected geometryParameters = computed<THREE.ExtrudeGeometryOptions>(() => {
		const depth = this.depth();
		const radius = this.clampedRadius();
		const smoothness = this.smoothness();
		const bevelSegments = this.bevelSegments();
		const steps = this.steps();

		if (radius <= eps) {
			return {
				depth,
				bevelEnabled: false,
				steps,
				curveSegments: smoothness,
			};
		}

		return {
			depth: Math.max(0, depth - radius * 2),
			bevelEnabled: true,
			bevelSegments: bevelSegments * 2,
			steps,
			bevelSize: radius - eps,
			bevelThickness: radius,
			curveSegments: smoothness,
		};
	});

	private store = injectStore();

	constructor() {
		extend({ ExtrudeGeometry });

		effect(() => {
			const geometry = this.geometryRef()?.nativeElement;
			if (!geometry) return;

			geometry.center();
			toCreasedNormals(geometry, this.creaseAngle());
			this.store.snapshot.invalidate();
		});
	}
}

/**
 * A component that renders a box with rounded edges.
 * Creates smooth, beveled corners on all edges of the box.
 *
 * @example
 * ```html
 * <ngts-rounded-box [options]="{ width: 2, height: 1, depth: 1, radius: 0.1 }">
 *     <ngt-mesh-standard-material color="orange" />
 * </ngts-rounded-box>
 * ```
 *
 * @example
 * ```html
 * <!-- With higher smoothness for smoother corners -->
 * <ngts-rounded-box
 *     [options]="{ width: 1, height: 1, depth: 1, radius: 0.2, smoothness: 8 }"
 *     (click)="onClick($event)"
 * >
 *     <ngt-mesh-basic-material color="blue" />
 * </ngts-rounded-box>
 * ```
 */
@Component({
	selector: 'ngts-rounded-box',
	template: `
		<ngt-mesh #mesh [parameters]="parameters()">
			<ngts-rounded-box-geometry #roundedBoxGeometry [options]="geometryOptions()" />
			<ng-content />
		</ngt-mesh>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtsRoundedBoxGeometry],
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
export class NgtsRoundedBox {
	/**
	 * Configuration options for the rounded box dimensions and appearance.
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	protected parameters = omit(this.options, [
		'width',
		'height',
		'depth',
		'radius',
		'smoothness',
		'bevelSegments',
		'steps',
		'creaseAngle',
	]);

	protected geometryOptions = computed<NgtsRoundedBoxGeometryOptions>(() => {
		const { width, height, depth, radius, smoothness, bevelSegments, steps, creaseAngle } = this.options();
		return { width, height, depth, radius, smoothness, bevelSegments, steps, creaseAngle };
	});

	private roundedBoxGeometryRef = viewChild<NgtsRoundedBoxGeometry>('roundedBoxGeometry');

	/**
	 * Reference to the underlying Mesh Three.js object.
	 */
	meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

	/**
	 * Reference to the underlying ExtrudeGeometry Three.js object.
	 */
	geometryRef = computed(() => this.roundedBoxGeometryRef()?.geometryRef());

	constructor() {
		extend({ Mesh });

		const objectEvents = inject(NgtObjectEvents, { host: true });
		objectEvents.events.set(this.meshRef);
	}
}
