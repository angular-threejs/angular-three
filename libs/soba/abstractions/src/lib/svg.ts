import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	Signal,
	viewChild,
} from '@angular/core';
import { extend, NgtArgs, NgtObjectEvents, NgtThreeElements, omit, pick } from 'angular-three';
import { NgtsSVGSource, svgResource } from 'angular-three-soba/loaders';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';
import { SVGLoader, SVGResult } from 'three-stdlib';

interface SVGBuild {
	meshes: readonly THREE.Mesh[];
	dispose: () => void;
}

function isSVGResult(value: unknown): value is SVGResult {
	return typeof value === 'object' && value !== null && 'paths' in value && Array.isArray((value as SVGResult).paths);
}

function parseOpacity(value: unknown, fallback: number): number {
	if (typeof value === 'number') {
		return Number.isFinite(value) ? value : fallback;
	}
	if (typeof value === 'string') {
		const trimmed = value.trim();
		if (trimmed === '') return fallback;
		const parsed = Number(trimmed);
		return Number.isFinite(parsed) ? parsed : fallback;
	}
	return fallback;
}

function clampOpacity(value: number): number {
	return Math.min(1, Math.max(0, value));
}

/**
 * Configuration options for the {@link NgtsSVG} component.
 */
export interface NgtsSVGOptions extends Partial<Omit<NgtThreeElements['ngt-group'], 'children'>> {
	/**
	 * When `true`, skips generating fill meshes for SVG paths.
	 * @default false
	 */
	skipFills: boolean;
	/**
	 * When `true`, skips generating stroke meshes for SVG paths.
	 * @default false
	 */
	skipStrokes: boolean;
	/**
	 * Optional opacity override (`0`–`1`) applied to internally created fill materials.
	 */
	fillOpacity?: number;
	/**
	 * Optional opacity override (`0`–`1`) applied to internally created stroke materials.
	 */
	strokeOpacity?: number;
	/**
	 * Caller-owned material used for all fill meshes instead of creating internal materials.
	 * Never mutated in-place and never disposed by `NgtsSVG`.
	 */
	fillMaterial?: THREE.Material;
	/**
	 * Caller-owned material used for all stroke meshes instead of creating internal materials.
	 * Never mutated in-place and never disposed by `NgtsSVG`.
	 */
	strokeMaterial?: THREE.Material;
	/**
	 * Number of curve segments passed to `THREE.ShapeGeometry` for fill shapes.
	 * @default 12
	 */
	curveSegments?: number;
	/**
	 * Layer ordering strategy for overlapping SVG paths:
	 * - `'renderOrder'`: assigns ascending `mesh.renderOrder` and sets `transparent: true` and `depthWrite: false` on internal materials.
	 * - `'offset'`: offsets each layer along Z by `layerIndex * 0.001` with `depthWrite: true` on internal materials.
	 * @default 'renderOrder'
	 */
	depth: 'renderOrder' | 'offset';
}

const defaultSVGOptions: NgtsSVGOptions = {
	skipFills: false,
	skipStrokes: false,
	curveSegments: 12,
	depth: 'renderOrder',
};

/**
 * Renders an SVG URL, inline `{ svg: string }` markup, or pre-parsed `SVGResult` as planar
 * Three.js fill (`ShapeGeometry`) and stroke (`SVGLoader.pointsToStroke`) meshes inside a
 * Y-flipped inner group.
 *
 * Automatically disposes all internally generated geometries and materials when inputs change
 * or when the component is destroyed, while leaving caller-provided `fillMaterial` and
 * `strokeMaterial` instances untouched.
 *
 * @example
 * ```html
 * <ngts-svg [src]="'/assets/logo.svg'" [options]="{ scale: 0.01, depth: 'renderOrder' }" />
 * ```
 *
 * @example
 * ```html
 * <ngts-svg [src]="{ svg: '<svg viewBox=\"0 0 10 10\"><rect width=\"10\" height=\"10\" fill=\"#ff0000\" /></svg>' }" />
 * ```
 */
@Component({
	selector: 'ngts-svg',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ngt-group [scale.y]="-1">
				@for (mesh of meshes(); track mesh.uuid) {
					<ngt-primitive *args="[mesh]" />
				}
			</ngt-group>
			<ng-content />
		</ngt-group>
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
export class NgtsSVG {
	/**
	 * SVG source to render: a URL string, inline `{ svg: string }` markup, pre-parsed `SVGResult`,
	 * or nullish to render an empty group.
	 */
	src = input.required<NgtsSVGSource | SVGResult>();

	/**
	 * Fill/stroke rendering, layering, material override, and wrapper group options.
	 */
	options = input(defaultSVGOptions, { transform: mergeInputs(defaultSVGOptions) });

	protected parameters = omit(this.options, [
		'skipFills',
		'skipStrokes',
		'fillOpacity',
		'strokeOpacity',
		'fillMaterial',
		'strokeMaterial',
		'curveSegments',
		'depth',
	]);

	private skipFills = pick(this.options, 'skipFills');
	private skipStrokes = pick(this.options, 'skipStrokes');
	private fillOpacity = pick(this.options, 'fillOpacity');
	private strokeOpacity = pick(this.options, 'strokeOpacity');
	private fillMaterial = pick(this.options, 'fillMaterial');
	private strokeMaterial = pick(this.options, 'strokeMaterial');
	private curveSegments = pick(this.options, 'curveSegments');
	private depth = pick(this.options, 'depth');

	private svgRes = svgResource(() => {
		const source = this.src();
		return isSVGResult(source) ? null : source;
	});

	private resolvedSVG = computed<SVGResult | undefined>(() => {
		const source = this.src();
		if (isSVGResult(source)) {
			return source;
		}
		return this.svgRes.hasValue() ? this.svgRes.value() : undefined;
	});

	private trackedBuilds = new Set<SVGBuild>();

	private svgBuild = computed<SVGBuild>(() => {
		const svgResult = this.resolvedSVG();
		const skipFills = this.skipFills();
		const skipStrokes = this.skipStrokes();
		const fillOpacityOption = this.fillOpacity();
		const strokeOpacityOption = this.strokeOpacity();
		const fillMaterialOption = this.fillMaterial();
		const strokeMaterialOption = this.strokeMaterial();
		const curveSegments = this.curveSegments() ?? 12;
		const depth = this.depth();

		const ownedGeometries = new Set<THREE.BufferGeometry>();
		const ownedMaterials = new Set<THREE.Material>();
		const meshes: THREE.Mesh[] = [];

		if (svgResult) {
			let layerIndex = 0;

			for (const path of svgResult.paths) {
				const style = (path.userData?.['style'] ?? {}) as Record<string, unknown>;
				const elementOpacity = parseOpacity(style['opacity'], 1);

				if (!skipFills && style['fill'] !== undefined && style['fill'] !== 'none') {
					const shapes = SVGLoader.createShapes(path as unknown as THREE.ShapePath);
					for (const shape of shapes) {
						const geometry = new THREE.ShapeGeometry(shape, curveSegments);
						ownedGeometries.add(geometry);

						let material: THREE.Material;
						if (fillMaterialOption) {
							material = fillMaterialOption;
						} else {
							const resolvedFillOpacity = clampOpacity(
								fillOpacityOption !== undefined
									? parseOpacity(fillOpacityOption, 1)
									: parseOpacity(style['fillOpacity'], 1) * elementOpacity,
							);
							material = new THREE.MeshBasicMaterial({
								color: path.color,
								opacity: resolvedFillOpacity,
								transparent: depth === 'renderOrder' ? true : resolvedFillOpacity < 1,
								side: THREE.DoubleSide,
								depthWrite: depth !== 'renderOrder',
							});
							ownedMaterials.add(material);
						}

						const mesh = new THREE.Mesh(geometry, material);
						if (depth === 'renderOrder') {
							mesh.renderOrder = layerIndex;
						} else {
							mesh.position.z = layerIndex * 0.001;
						}
						meshes.push(mesh);
						layerIndex++;
					}
				}

				if (!skipStrokes && style['stroke'] !== undefined && style['stroke'] !== 'none') {
					for (const subPath of path.subPaths) {
						const geometry = SVGLoader.pointsToStroke(
							subPath.getPoints(),
							style as unknown as Parameters<typeof SVGLoader.pointsToStroke>[1],
						);
						if (!geometry) continue;
						ownedGeometries.add(geometry);

						let material: THREE.Material;
						if (strokeMaterialOption) {
							material = strokeMaterialOption;
						} else {
							const resolvedStrokeOpacity = clampOpacity(
								strokeOpacityOption !== undefined
									? parseOpacity(strokeOpacityOption, 1)
									: parseOpacity(style['strokeOpacity'], 1) * elementOpacity,
							);
							const strokeColor = new THREE.Color().setStyle(
								String(style['stroke']),
								THREE.SRGBColorSpace,
							);
							material = new THREE.MeshBasicMaterial({
								color: strokeColor,
								opacity: resolvedStrokeOpacity,
								transparent: depth === 'renderOrder' ? true : resolvedStrokeOpacity < 1,
								side: THREE.DoubleSide,
								depthWrite: depth !== 'renderOrder',
							});
							ownedMaterials.add(material);
						}

						const mesh = new THREE.Mesh(geometry, material);
						if (depth === 'renderOrder') {
							mesh.renderOrder = layerIndex;
						} else {
							mesh.position.z = layerIndex * 0.001;
						}
						meshes.push(mesh);
						layerIndex++;
					}
				}
			}
		}

		let disposed = false;
		const build: SVGBuild = {
			meshes,
			dispose: () => {
				if (disposed) return;
				disposed = true;
				for (const geometry of ownedGeometries) {
					geometry.dispose();
				}
				for (const material of ownedMaterials) {
					material.dispose();
				}
				ownedGeometries.clear();
				ownedMaterials.clear();
			},
		};

		this.trackedBuilds.add(build);
		return build;
	});

	/**
	 * Reference to the outer wrapper `THREE.Group`.
	 */
	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');

	/**
	 * Current planar fill and stroke meshes rendered inside the Y-flipped inner group.
	 */
	meshes: Signal<readonly THREE.Mesh[]> = computed(() => this.svgBuild().meshes);

	constructor() {
		extend({ Group });

		const objectEvents = inject(NgtObjectEvents, { host: true });
		objectEvents.events.set(this.groupRef);

		const destroyRef = inject(DestroyRef);

		effect((onCleanup) => {
			const build = this.svgBuild();
			// dispose any superseded builds created between effect flushes
			for (const tracked of this.trackedBuilds) {
				if (tracked !== build) {
					tracked.dispose();
					this.trackedBuilds.delete(tracked);
				}
			}
			onCleanup(() => {
				build.dispose();
				this.trackedBuilds.delete(build);
			});
		});

		destroyRef.onDestroy(() => {
			for (const tracked of this.trackedBuilds) {
				tracked.dispose();
			}
			this.trackedBuilds.clear();
		});
	}
}
