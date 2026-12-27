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
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, getInstanceState, injectStore, NgtArgs, NgtThreeElements, omit, pick } from 'angular-three';
import { Outlines, type OutlinesProps, type OutlinesType } from 'angular-three-soba/vanilla-exports';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';

/**
 * Configuration options for the NgtsOutlines component.
 * Combines Three.js group element properties with outline shader options.
 */
export type NgtsOutlinesOptions = Partial<Omit<NgtThreeElements['ngt-group'], 'attach' | 'dispose' | 'children'>> &
	Omit<OutlinesProps, 'gl' | 'color'> & {
		/**
		 * Outline color. Accepts any Three.js color representation (hex, CSS string, or `THREE.Color`).
		 * @default 'black'
		 */
		color?: THREE.ColorRepresentation;
	};

const defaultOutlinesOptions: NgtsOutlinesOptions = {
	color: 'black',
	opacity: 1,
	transparent: false,
	screenspace: false,
	toneMapped: true,
	polygonOffset: false,
	polygonOffsetFactor: 0,
	renderOrder: 0,
	thickness: 0.05,
	angle: Math.PI,
};

/**
 * Renders an inverted-hull outline around its parent mesh, skinned mesh, or instanced mesh.
 * Must be placed as a child of a mesh with a geometry.
 *
 * Non-indexed parent geometries are cloned before creased normal computation so the parent's
 * geometry normals are never mutated in-place, and borrowed geometries or `InstancedMesh.instanceMatrix`
 * buffers are never disposed when the outline rebuilds or destroys.
 *
 * @example
 * ```html
 * <ngt-mesh>
 *   <ngt-box-geometry />
 *   <ngt-mesh-standard-material color="orange" />
 *   <ngts-outlines [options]="{ color: '#00ffff', thickness: 0.05 }" />
 * </ngt-mesh>
 * ```
 */
@Component({
	selector: 'ngts-outlines',
	template: `
		<ngt-primitive #group *args="[outlines().group]" [parameters]="parameters()" />
		<ng-content />
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	imports: [NgtArgs],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsOutlines {
	/**
	 * Configuration options for the outline appearance, crease angle, and underlying group transform.
	 */
	options = input(defaultOutlinesOptions, { transform: mergeInputs(defaultOutlinesOptions) });
	protected parameters = omit(this.options, [
		'color',
		'opacity',
		'transparent',
		'screenspace',
		'toneMapped',
		'polygonOffset',
		'polygonOffsetFactor',
		'renderOrder',
		'thickness',
		'angle',
	]);

	private color = pick(this.options, 'color');
	private opacity = pick(this.options, 'opacity');
	private transparent = pick(this.options, 'transparent');
	private screenspace = pick(this.options, 'screenspace');
	private toneMapped = pick(this.options, 'toneMapped');
	private polygonOffset = pick(this.options, 'polygonOffset');
	private polygonOffsetFactor = pick(this.options, 'polygonOffsetFactor');
	private renderOrder = pick(this.options, 'renderOrder');
	private thickness = pick(this.options, 'thickness');
	private angle = pick(this.options, 'angle');

	/**
	 * Reference to the Three.js `Group` containing the generated outline mesh.
	 */
	groupRef = viewChild<ElementRef<THREE.Group>>('group');

	private store = injectStore();
	private destroyRef = inject(DestroyRef);
	private ownedGeometries = new WeakSet<THREE.BufferGeometry>();
	private generatedMeshes = new WeakSet<THREE.Object3D>();
	private lastParentGeometry: THREE.BufferGeometry | undefined;
	private geometryVersion = signal(0);

	/**
	 * The underlying vanilla `Outlines` controller bound to the active WebGLRenderer.
	 */
	readonly outlines: Signal<OutlinesType> = computed(() => Outlines({ gl: this.store.gl() }));

	constructor() {
		effect((onCleanup) => {
			const outlines = this.outlines();
			onCleanup(() => {
				this.disposeOutlinesGroup(outlines.group);
			});

			const group = this.groupRef()?.nativeElement;
			if (!group) return;

			const parent = getInstanceState(group)?.parent() as unknown as THREE.Object3D | undefined;
			if (!parent) {
				this.lastParentGeometry = undefined;
				this.disposeOutlinesGroup(group);
				return;
			}

			// Track late-attached child geometries (<ngt-box-geometry />) and direct [geometry] replacements.
			const parentState = getInstanceState(parent);
			parentState?.nonObjects();
			parentState?.hierarchyStore.geometryStamp();
			this.geometryVersion();

			const angle = this.angle() ?? Math.PI;
			const parentGeometry = (parent as THREE.Mesh).geometry;
			this.lastParentGeometry = parentGeometry;

			this.disposeOutlinesGroup(group);
			if (!parentGeometry || !parentGeometry.getAttribute('position')) return;

			const realParent = group.parent;
			let clonedGeometry: THREE.BufferGeometry | undefined;

			try {
				// Update internal closure shapeProps.angle safely while group.parent is null so updateProps() does not trigger an unguarded updateMesh().
				group.parent = null;
				outlines.updateProps({ angle });

				if (angle && !parentGeometry.index) {
					// BufferGeometryUtils.toCreasedNormals mutates non-indexed geometry in-place, so run generate() against a cloned proxy parent.
					clonedGeometry = parentGeometry.clone();
					const proxyParent: {
						geometry: THREE.BufferGeometry;
						skeleton?: THREE.Skeleton;
						bindMatrix?: THREE.Matrix4;
						isInstancedMesh?: boolean;
						count?: number;
						instanceMatrix?: THREE.InstancedBufferAttribute;
					} = { geometry: clonedGeometry };

					if ('skeleton' in parent && (parent as THREE.SkinnedMesh).skeleton) {
						const skinned = parent as THREE.SkinnedMesh;
						proxyParent.skeleton = skinned.skeleton;
						proxyParent.bindMatrix = skinned.bindMatrix;
					} else if ((parent as THREE.InstancedMesh).isInstancedMesh) {
						const instanced = parent as THREE.InstancedMesh;
						proxyParent.isInstancedMesh = true;
						proxyParent.count = instanced.count;
						proxyParent.instanceMatrix = instanced.instanceMatrix;
					}

					group.parent = proxyParent as unknown as THREE.Object3D;
					outlines.generate();

					const generatedMesh = group.children[0] as THREE.Mesh | undefined;
					if (generatedMesh) {
						this.generatedMeshes.add(generatedMesh);
						if (generatedMesh.geometry) {
							if (generatedMesh.geometry !== clonedGeometry) {
								clonedGeometry.dispose();
							}
							this.ownedGeometries.add(generatedMesh.geometry);
						} else {
							clonedGeometry.dispose();
						}
					} else {
						clonedGeometry.dispose();
					}
					clonedGeometry = undefined;
				} else {
					group.parent = realParent;
					outlines.generate();

					const generatedMesh = group.children[0] as THREE.Mesh | undefined;
					if (generatedMesh) {
						this.generatedMeshes.add(generatedMesh);
						if (angle && generatedMesh.geometry && generatedMesh.geometry !== parentGeometry) {
							this.ownedGeometries.add(generatedMesh.geometry);
						}
					}
				}
			} finally {
				clonedGeometry?.dispose();
				group.parent = realParent;
			}

			untracked(() => {
				this.applyAppearanceProps(outlines);
			});
		});

		effect(() => {
			const outlines = this.outlines();
			const screenspace = this.screenspace();
			if (screenspace) {
				this.store.size.width();
				this.store.size.height();
				this.store.viewport.dpr();
			}
			this.applyAppearanceProps(outlines);
		});

		beforeRender(() => {
			const group = this.groupRef()?.nativeElement;
			if (!group) return;
			const parent = group.parent as THREE.Mesh | null;
			if (parent && parent.geometry !== this.lastParentGeometry) {
				this.geometryVersion.update((v) => v + 1);
			}
			const outlineMesh = group.children[0];
			if (
				outlineMesh instanceof THREE.InstancedMesh &&
				this.generatedMeshes.has(outlineMesh) &&
				parent instanceof THREE.InstancedMesh
			) {
				outlineMesh.frustumCulled = parent.frustumCulled;
				const nextCount = Math.min(parent.count, outlineMesh.instanceMatrix.count);
				if (outlineMesh.count !== nextCount) {
					outlineMesh.count = nextCount;
					outlineMesh.boundingSphere = null;
					outlineMesh.boundingBox = null;
				}
			}
		});

		this.destroyRef.onDestroy(() => {
			this.disposeOutlinesGroup(untracked(this.outlines).group);
		});
	}

	private applyAppearanceProps(outlines: OutlinesType) {
		const color = this.color();
		const normalizedColor = color instanceof THREE.Color ? color.clone() : new THREE.Color(color ?? 'black');

		outlines.updateProps({
			color: normalizedColor,
			opacity: this.opacity() ?? 1,
			transparent: this.transparent() ?? false,
			screenspace: this.screenspace() ?? false,
			toneMapped: this.toneMapped() ?? true,
			polygonOffset: this.polygonOffset() ?? false,
			polygonOffsetFactor: this.polygonOffsetFactor() ?? 0,
			renderOrder: this.renderOrder() ?? 0,
			thickness: this.thickness() ?? 0.05,
		});
	}

	private disposeOutlinesGroup(group: THREE.Group) {
		for (const child of [...group.children]) {
			if (!this.generatedMeshes.has(child)) continue;

			if (child instanceof THREE.InstancedMesh) {
				// Detach shared instanceMatrix before disposing so parent's GPU buffer is never disposed.
				child.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(0), 16);
			}

			if (child instanceof THREE.Mesh) {
				if (Array.isArray(child.material)) {
					for (const material of child.material) {
						material.dispose();
					}
				} else if (child.material) {
					child.material.dispose();
				}

				if (child.geometry && this.ownedGeometries.has(child.geometry)) {
					child.geometry.dispose();
					this.ownedGeometries.delete(child.geometry);
				}
			}

			if (child instanceof THREE.InstancedMesh) {
				child.dispose();
			}

			this.generatedMeshes.delete(child);
			group.remove(child);
		}
	}
}
