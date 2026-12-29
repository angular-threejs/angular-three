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
import { extend, is, NgtArgs, NgtObjectEvents, NgtThreeElements, omit, pick } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';
import { SkeletonUtils } from 'three-stdlib';

type ClonePair = [source: THREE.Object3D, clone: THREE.Object3D];

interface CloneBuild {
	clones: readonly THREE.Object3D[];
	dispose: () => void;
}

function collectNodePairs(source: THREE.Object3D, clone: THREE.Object3D, pairs: ClonePair[]): void {
	pairs.push([source, clone]);
	const count = Math.min(source.children.length, clone.children.length);
	for (let i = 0; i < count; i++) {
		collectNodePairs(source.children[i], clone.children[i], pairs);
	}
}

function cloneMaterialWithSharedTextures(material: THREE.Material): THREE.Material {
	if (!('uniforms' in material)) {
		return material.clone();
	}

	const sourceUniforms = material.uniforms as Record<string, THREE.IUniform> | undefined;
	if (!sourceUniforms) {
		return material.clone();
	}

	// build a shallow uniforms table with fresh null placeholders for texture entries so
	// caller-owned THREE.Uniform objects are never mutated (safe with shared or frozen uniforms)
	const savedTextures = new Map<string, THREE.Texture | unknown[]>();
	const safeUniforms: Record<string, THREE.IUniform> = {};
	for (const key of Object.keys(sourceUniforms)) {
		const uniform = sourceUniforms[key];
		if (!uniform) continue;

		const value = uniform.value;
		if (
			is.three<THREE.Texture>(value, 'isTexture') ||
			(Array.isArray(value) && value.some((item) => is.three<THREE.Texture>(item, 'isTexture')))
		) {
			savedTextures.set(key, value);
			safeUniforms[key] = { ...uniform, value: null };
		} else {
			safeUniforms[key] = uniform;
		}
	}

	let cloned: THREE.Material;
	const uniformsDescriptor = Object.getOwnPropertyDescriptor(material, 'uniforms');
	const canSwapUniforms = savedTextures.size > 0 && uniformsDescriptor?.writable === true;

	if (canSwapUniforms) {
		try {
			(material as THREE.ShaderMaterial).uniforms = safeUniforms;
			cloned = material.clone();
		} finally {
			(material as THREE.ShaderMaterial).uniforms = sourceUniforms;
		}
	} else {
		cloned = material.clone();
	}

	if ('uniforms' in cloned) {
		const clonedUniforms = cloned.uniforms as Record<string, THREE.IUniform> | undefined;
		if (clonedUniforms) {
			for (const [key, value] of savedTextures) {
				const clonedUniform = clonedUniforms[key];
				if (!clonedUniform) continue;
				clonedUniform.value = Array.isArray(value) ? value.slice() : value;
			}
		}
	}

	return cloned;
}

function cloneMaterialDeduplicated(
	material: THREE.Material,
	materialMap: Map<THREE.Material, THREE.Material>,
	ownedMaterials: Set<THREE.Material>,
): THREE.Material {
	let cloned = materialMap.get(material);
	if (!cloned) {
		cloned = cloneMaterialWithSharedTextures(material);
		materialMap.set(material, cloned);
		ownedMaterials.add(cloned);
	}
	return cloned;
}

/**
 * Configuration options for the {@link NgtsClone} component.
 */
export interface NgtsCloneOptions extends Partial<Omit<NgtThreeElements['ngt-group'], 'children'>> {
	/**
	 * Controls deep cloning of geometries and materials while keeping textures shared:
	 * - `false`: shallow clone sharing geometries and materials with the source.
	 * - `true`: deep-clones both geometries and materials (deduplicated across roots).
	 * - `'materialsOnly'`: deep-clones only materials.
	 * - `'geometriesOnly'`: deep-clones only geometries.
	 * @default false
	 */
	deep: boolean | 'materialsOnly' | 'geometriesOnly';
	/**
	 * Overrides `castShadow` on cloned meshes when defined.
	 */
	castShadow?: boolean;
	/**
	 * Overrides `receiveShadow` on cloned meshes when defined.
	 */
	receiveShadow?: boolean;
	/**
	 * Either a `THREE.Material` assigned to every cloned mesh, or a callback invoked
	 * for each `(source, clone)` node pair after cloning.
	 *
	 * Note: when `deep` is `false` (or `'geometriesOnly'`), materials are shared with
	 * the source object, so mutating a shared material inside `inject` also affects
	 * the source.
	 */
	inject?: THREE.Material | ((source: THREE.Object3D, clone: THREE.Object3D) => void);
}

const defaultCloneOptions: NgtsCloneOptions = {
	deep: false,
};

/**
 * Clones one or more `THREE.Object3D` hierarchies (including `SkinnedMesh` skeletons via
 * `SkeletonUtils.clone`), with optional deduplicated deep cloning of geometries/materials,
 * shadow overrides, post-clone injection, and automatic disposal of internally owned clones.
 *
 * @example
 * ```html
 * <ngts-clone [object]="gltf.scene" [options]="{ position: [2, 0, 0], deep: 'materialsOnly', castShadow: true }" />
 * ```
 *
 * @example
 * ```html
 * <ngts-clone [object]="[treeA, treeB]" [options]="{ inject: overrideMaterial }" />
 * ```
 */
@Component({
	selector: 'ngts-clone',
	template: `
		<ngt-group #group [parameters]="parameters()">
			@for (item of clones(); track item.uuid) {
				<ngt-primitive *args="[item]" />
			}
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
export class NgtsClone {
	/**
	 * Source Three.js object or list of objects to clone.
	 */
	object = input.required<THREE.Object3D | readonly THREE.Object3D[]>();

	/**
	 * Cloning, shadow override, injection, and wrapper group options.
	 */
	options = input(defaultCloneOptions, { transform: mergeInputs(defaultCloneOptions) });

	protected parameters = omit(this.options, ['deep', 'castShadow', 'receiveShadow', 'inject']);

	private deep = pick(this.options, 'deep');
	private castShadow = pick(this.options, 'castShadow');
	private receiveShadow = pick(this.options, 'receiveShadow');
	private injectOption = pick(this.options, 'inject');

	private trackedBuilds = new Set<CloneBuild>();

	private cloneBuild = computed<CloneBuild>(() => {
		const sourceInput = this.object();
		const deep = this.deep();
		const castShadow = this.castShadow();
		const receiveShadow = this.receiveShadow();
		const injectOption = this.injectOption();

		const roots = Array.isArray(sourceInput) ? sourceInput : [sourceInput];
		const isInjectMaterial =
			injectOption != null &&
			typeof injectOption !== 'function' &&
			is.three<THREE.Material>(injectOption, 'isMaterial');

		const cloneGeometries = deep === true || deep === 'geometriesOnly';
		const cloneMaterials = deep === true || deep === 'materialsOnly';

		const geometryMap = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
		const materialMap = new Map<THREE.Material, THREE.Material>();

		interface OwnedInstancedMeshRecord {
			mesh: THREE.InstancedMesh;
			instanceMatrix: THREE.InstancedBufferAttribute;
			instanceColor: THREE.InstancedBufferAttribute | null;
			morphTexture: THREE.DataTexture | null;
		}

		const ownedGeometries = new Set<THREE.BufferGeometry>();
		const ownedMaterials = new Set<THREE.Material>();
		const ownedSkeletons = new Set<THREE.Skeleton>();
		const ownedInstancedMeshes: OwnedInstancedMeshRecord[] = [];

		const clones: THREE.Object3D[] = [];
		const pairs: ClonePair[] = [];
		const rootPairGroups: Array<{ pairs: ClonePair[]; localMap: Map<THREE.Object3D, THREE.Object3D> }> = [];
		const globalCloneBySource = new Map<THREE.Object3D, THREE.Object3D>();

		for (const root of roots) {
			const clonedRoot = SkeletonUtils.clone(root);
			clones.push(clonedRoot);
			const rootPairs: ClonePair[] = [];
			collectNodePairs(root, clonedRoot, rootPairs);
			const localMap = new Map<THREE.Object3D, THREE.Object3D>();
			for (const [sourceNode, cloneNode] of rootPairs) {
				pairs.push([sourceNode, cloneNode]);
				localMap.set(sourceNode, cloneNode);
				if (!globalCloneBySource.has(sourceNode)) {
					globalCloneBySource.set(sourceNode, cloneNode);
				}
			}
			rootPairGroups.push({ pairs: rootPairs, localMap });
		}

		// clone owned geometries/materials and record owned skeletons/instanced meshes before invoking inject
		for (const { pairs: rootPairs, localMap } of rootPairGroups) {
			for (const [sourceNode, cloneNode] of rootPairs) {
				const isMesh = is.three<THREE.Mesh>(cloneNode, 'isMesh');

				if (is.three<THREE.InstancedMesh>(cloneNode, 'isInstancedMesh')) {
					ownedInstancedMeshes.push({
						mesh: cloneNode,
						instanceMatrix: cloneNode.instanceMatrix,
						instanceColor: cloneNode.instanceColor,
						morphTexture: cloneNode.morphTexture,
					});
				}

				if (
					cloneGeometries &&
					'geometry' in cloneNode &&
					is.three<THREE.BufferGeometry>(cloneNode.geometry, 'isBufferGeometry')
				) {
					const sourceGeo = cloneNode.geometry;
					let clonedGeo = geometryMap.get(sourceGeo);
					if (!clonedGeo) {
						clonedGeo = sourceGeo.clone();
						geometryMap.set(sourceGeo, clonedGeo);
						ownedGeometries.add(clonedGeo);
					}
					cloneNode.geometry = clonedGeo;
				}

				// skip deep-cloning a mesh material that inject material immediately replaces
				if (cloneMaterials && !(isInjectMaterial && isMesh) && 'material' in cloneNode && cloneNode.material) {
					if (Array.isArray(cloneNode.material)) {
						cloneNode.material = cloneNode.material.map((mat) =>
							is.three<THREE.Material>(mat, 'isMaterial')
								? cloneMaterialDeduplicated(mat, materialMap, ownedMaterials)
								: mat,
						);
					} else if (is.three<THREE.Material>(cloneNode.material, 'isMaterial')) {
						cloneNode.material = cloneMaterialDeduplicated(cloneNode.material, materialMap, ownedMaterials);
					}
				}

				if (
					is.three<THREE.SkinnedMesh>(sourceNode, 'isSkinnedMesh') &&
					is.three<THREE.SkinnedMesh>(cloneNode, 'isSkinnedMesh')
				) {
					const sourceSkeleton = sourceNode.skeleton;
					if (sourceSkeleton) {
						const sourceBones = sourceSkeleton.bones;
						// prefer root-local cloned bones (handles repeated roots like [rig, rig]),
						// falling back to cross-root lookup for sibling armatures ([skinnedMesh, armature])
						const expectedBones = sourceBones.map(
							(bone) => ((localMap.get(bone) ?? globalCloneBySource.get(bone)) as THREE.Bone) ?? bone,
						);
						const currentSkeleton = cloneNode.skeleton;
						const needsRebind =
							!currentSkeleton ||
							currentSkeleton.bones.length !== expectedBones.length ||
							expectedBones.some(
								(expectedBone, index) =>
									!currentSkeleton.bones[index] || currentSkeleton.bones[index] !== expectedBone,
							);

						if (needsRebind) {
							const intermediateSkeleton =
								currentSkeleton && currentSkeleton !== sourceSkeleton ? currentSkeleton : null;
							const clonedBoneInverses = sourceSkeleton.boneInverses.map((matrix) => matrix.clone());
							intermediateSkeleton?.dispose();
							const reboundSkeleton = new THREE.Skeleton(expectedBones, clonedBoneInverses);
							cloneNode.bindMatrix.copy(sourceNode.bindMatrix);
							cloneNode.bind(reboundSkeleton, cloneNode.bindMatrix);
							ownedSkeletons.add(reboundSkeleton);
						} else if (currentSkeleton !== sourceSkeleton) {
							ownedSkeletons.add(currentSkeleton);
						}
					} else if (cloneNode.skeleton && cloneNode.skeleton !== sourceNode.skeleton) {
						ownedSkeletons.add(cloneNode.skeleton);
					}
				}

				if (isMesh) {
					if (castShadow !== undefined) cloneNode.castShadow = castShadow;
					if (receiveShadow !== undefined) cloneNode.receiveShadow = receiveShadow;
				}
			}
		}

		if (isInjectMaterial) {
			for (const [, cloneNode] of pairs) {
				if (is.three<THREE.Mesh>(cloneNode, 'isMesh')) {
					cloneNode.material = injectOption;
				}
			}
		} else if (typeof injectOption === 'function') {
			for (const [sourceNode, cloneNode] of pairs) {
				injectOption(sourceNode, cloneNode);
			}
		}

		let disposed = false;
		const build: CloneBuild = {
			clones,
			dispose: () => {
				if (disposed) return;
				disposed = true;
				for (const geometry of ownedGeometries) {
					geometry.dispose();
				}
				for (const material of ownedMaterials) {
					material.dispose();
				}
				for (const skeleton of ownedSkeletons) {
					skeleton.dispose();
				}
				for (const record of ownedInstancedMeshes) {
					const { mesh, instanceMatrix, instanceColor, morphTexture } = record;
					const currentMatrix = mesh.instanceMatrix;
					const currentColor = mesh.instanceColor;
					const currentMorph = mesh.morphTexture;
					const replaced =
						currentMatrix !== instanceMatrix ||
						currentColor !== instanceColor ||
						currentMorph !== morphTexture;

					if (replaced) {
						// restore originally cloned instance attributes so mesh.dispose() only releases
						// internally owned buffers and never disposes caller-injected attributes
						mesh.instanceMatrix = instanceMatrix;
						mesh.instanceColor = instanceColor;
						mesh.morphTexture = morphTexture;
					}
					try {
						mesh.dispose();
					} finally {
						if (replaced) {
							mesh.instanceMatrix = currentMatrix;
							mesh.instanceColor = currentColor;
							mesh.morphTexture = currentMorph;
						}
					}
				}
				ownedGeometries.clear();
				ownedMaterials.clear();
				ownedSkeletons.clear();
				ownedInstancedMeshes.length = 0;
			},
		};

		this.trackedBuilds.add(build);
		return build;
	});

	/**
	 * Reference to the wrapper `THREE.Group` containing the cloned objects.
	 */
	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');

	/**
	 * Current cloned root objects rendered inside the wrapper group.
	 */
	clones: Signal<readonly THREE.Object3D[]> = computed(() => this.cloneBuild().clones);

	constructor() {
		extend({ Group });

		const objectEvents = inject(NgtObjectEvents, { host: true });
		objectEvents.events.set(this.groupRef);

		const destroyRef = inject(DestroyRef);

		effect((onCleanup) => {
			const build = this.cloneBuild();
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
