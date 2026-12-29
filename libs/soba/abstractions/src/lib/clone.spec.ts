import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ImageMaterial } from 'angular-three-soba/shaders';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsClone, type NgtsCloneOptions } from './clone';

function createSourceHierarchy() {
	const sharedGeo = new THREE.BoxGeometry(1, 1, 1);
	const sharedTexture = new THREE.Texture();
	const sharedMat = new THREE.MeshStandardMaterial({ color: 'red', map: sharedTexture });
	const multiMatA = new THREE.MeshBasicMaterial({ color: 'green' });
	const multiMatB = new THREE.MeshBasicMaterial({ color: 'blue' });

	const root = new THREE.Group();
	root.name = 'root';

	const meshA = new THREE.Mesh(sharedGeo, sharedMat);
	meshA.name = 'meshA';
	meshA.castShadow = true;
	meshA.receiveShadow = true;

	const meshB = new THREE.Mesh(sharedGeo, sharedMat);
	meshB.name = 'meshB';

	const multiMesh = new THREE.Mesh(sharedGeo, [multiMatA, multiMatB]);
	multiMesh.name = 'multiMesh';

	root.add(meshA, meshB, multiMesh);

	return { root, meshA, meshB, multiMesh, sharedGeo, sharedMat, sharedTexture, multiMatA, multiMatB };
}

function createSkinnedRig() {
	const rootBone = new THREE.Bone();
	rootBone.name = 'rootBone';
	const childBone = new THREE.Bone();
	childBone.name = 'childBone';
	childBone.position.set(0, 1, 0);
	rootBone.add(childBone);

	const geometry = new THREE.BoxGeometry(1, 2, 1);
	const vertexCount = geometry.attributes['position'].count;
	const skinIndices = new Uint16Array(vertexCount * 4);
	const skinWeights = new Float32Array(vertexCount * 4);
	for (let i = 0; i < vertexCount; i++) {
		skinIndices[i * 4] = 0;
		skinWeights[i * 4] = 1;
	}
	geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
	geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

	const material = new THREE.MeshStandardMaterial({ color: 'purple' });
	const skinnedMesh = new THREE.SkinnedMesh(geometry, material);
	skinnedMesh.name = 'skinnedMesh';
	const skeleton = new THREE.Skeleton([rootBone, childBone]);
	skinnedMesh.add(rootBone);
	skinnedMesh.bind(skeleton);

	const root = new THREE.Group();
	root.name = 'rig';
	root.add(skinnedMesh);

	return { root, skinnedMesh, skeleton, geometry, material };
}

describe(NgtsClone.name, () => {
	it('shallow-clones single and array objects without re-cloning on transform-only option changes', () => {
		const { root, meshA, sharedGeo, sharedMat, multiMatA, multiMatB, sharedTexture } = createSourceHierarchy();
		const extraRoot = new THREE.Mesh(sharedGeo, sharedMat);
		extraRoot.name = 'extraRoot';

		@Component({
			template: `
				<ngts-clone [object]="object()" [options]="options()" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ShallowScene {
			object = signal<THREE.Object3D | readonly THREE.Object3D[]>(root);
			options = signal<Partial<NgtsCloneOptions>>({ position: [1, 2, 3] });
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ShallowScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const cloneCmp = sceneGraphComponentRef.instance.cloneCmp();
		const group = cloneCmp.groupRef().nativeElement;
		const initialClones = cloneCmp.clones();

		expect(group.position.toArray()).toEqual([1, 2, 3]);
		expect(initialClones.length).toBe(1);
		expect(initialClones[0]).not.toBe(root);

		const clonedMeshA = initialClones[0].getObjectByName('meshA') as THREE.Mesh;
		expect(clonedMeshA).not.toBe(meshA);
		expect(clonedMeshA.geometry).toBe(sharedGeo);
		expect(clonedMeshA.material).toBe(sharedMat);

		// transform-only option update MUST NOT re-clone
		sceneGraphComponentRef.instance.options.set({ position: [4, 5, 6], rotation: [0, Math.PI / 2, 0] });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(cloneCmp.clones()).toBe(initialClones);
		expect(cloneCmp.clones()[0]).toBe(initialClones[0]);
		expect(group.position.toArray()).toEqual([4, 5, 6]);
		expect(group.rotation.y).toBeCloseTo(Math.PI / 2);

		// array of roots
		sceneGraphComponentRef.instance.object.set([root, extraRoot]);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(cloneCmp.clones().length).toBe(2);
		expect(cloneCmp.clones()[0].name).toBe('root');
		expect(cloneCmp.clones()[1].name).toBe('extraRoot');

		destroy();
		sharedGeo.dispose();
		sharedMat.dispose();
		multiMatA.dispose();
		multiMatB.dispose();
		sharedTexture.dispose();
	});

	it('deduplicates deep-cloned geometries and materials across roots, preserves textures, and disposes owned resources once', () => {
		const { root, sharedGeo, sharedMat, sharedTexture, multiMatA, multiMatB } = createSourceHierarchy();
		const secondRoot = new THREE.Mesh(sharedGeo, sharedMat);
		secondRoot.name = 'secondRoot';

		const sourceGeoDispose = vi.spyOn(sharedGeo, 'dispose');
		const sourceMatDispose = vi.spyOn(sharedMat, 'dispose');
		const sourceTextureDispose = vi.spyOn(sharedTexture, 'dispose');

		@Component({
			template: `
				<ngts-clone [object]="object()" [options]="options()" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DeepScene {
			object = signal<THREE.Object3D | readonly THREE.Object3D[]>([root, secondRoot]);
			options = signal<Partial<NgtsCloneOptions>>({ deep: true });
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DeepScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const cloneCmp = sceneGraphComponentRef.instance.cloneCmp();
		const [clonedRoot1, clonedRoot2] = cloneCmp.clones();
		const clonedMeshA = clonedRoot1.getObjectByName('meshA') as THREE.Mesh;
		const clonedMeshB = clonedRoot1.getObjectByName('meshB') as THREE.Mesh;
		const clonedMultiMesh = clonedRoot1.getObjectByName('multiMesh') as THREE.Mesh;
		const clonedSecond = clonedRoot2 as THREE.Mesh;

		// geometries deduplicated across meshes AND across roots
		expect(clonedMeshA.geometry).not.toBe(sharedGeo);
		expect(clonedMeshB.geometry).toBe(clonedMeshA.geometry);
		expect(clonedMultiMesh.geometry).toBe(clonedMeshA.geometry);
		expect(clonedSecond.geometry).toBe(clonedMeshA.geometry);

		// materials deduplicated across meshes AND across roots; textures shared
		expect(clonedMeshA.material).not.toBe(sharedMat);
		expect(clonedMeshB.material).toBe(clonedMeshA.material);
		expect(clonedSecond.material).toBe(clonedMeshA.material);
		expect((clonedMeshA.material as THREE.MeshStandardMaterial).map).toBe(sharedTexture);

		// material[] arrays deep-cloned
		const clonedMultiMats = clonedMultiMesh.material as THREE.Material[];
		expect(Array.isArray(clonedMultiMats)).toBe(true);
		expect(clonedMultiMats[0]).not.toBe(multiMatA);
		expect(clonedMultiMats[1]).not.toBe(multiMatB);

		const ownedGeoDispose = vi.spyOn(clonedMeshA.geometry, 'dispose');
		const ownedMatDispose = vi.spyOn(clonedMeshA.material as THREE.Material, 'dispose');
		const ownedMultiADispose = vi.spyOn(clonedMultiMats[0], 'dispose');
		const ownedMultiBDispose = vi.spyOn(clonedMultiMats[1], 'dispose');

		// switching deep mode to materialsOnly disposes previous owned resources once
		sceneGraphComponentRef.instance.options.set({ deep: 'materialsOnly' });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(ownedGeoDispose).toHaveBeenCalledTimes(1);
		expect(ownedMatDispose).toHaveBeenCalledTimes(1);
		expect(ownedMultiADispose).toHaveBeenCalledTimes(1);
		expect(ownedMultiBDispose).toHaveBeenCalledTimes(1);
		expect(sourceGeoDispose).not.toHaveBeenCalled();
		expect(sourceMatDispose).not.toHaveBeenCalled();
		expect(sourceTextureDispose).not.toHaveBeenCalled();

		const matOnlyMeshA = cloneCmp.clones()[0].getObjectByName('meshA') as THREE.Mesh;
		expect(matOnlyMeshA.geometry).toBe(sharedGeo);
		expect(matOnlyMeshA.material).not.toBe(sharedMat);
		const matOnlyDispose = vi.spyOn(matOnlyMeshA.material as THREE.Material, 'dispose');

		// switching to geometriesOnly
		sceneGraphComponentRef.instance.options.set({ deep: 'geometriesOnly' });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(matOnlyDispose).toHaveBeenCalledTimes(1);
		const geoOnlyMeshA = cloneCmp.clones()[0].getObjectByName('meshA') as THREE.Mesh;
		expect(geoOnlyMeshA.geometry).not.toBe(sharedGeo);
		expect(geoOnlyMeshA.material).toBe(sharedMat);
		const geoOnlyDispose = vi.spyOn(geoOnlyMeshA.geometry, 'dispose');

		destroy();

		expect(geoOnlyDispose).toHaveBeenCalledTimes(1);
		expect(sourceGeoDispose).not.toHaveBeenCalled();
		expect(sourceMatDispose).not.toHaveBeenCalled();
		expect(sourceTextureDispose).not.toHaveBeenCalled();

		sharedGeo.dispose();
		sharedMat.dispose();
		multiMatA.dispose();
		multiMatB.dispose();
		sharedTexture.dispose();
	});

	it('preserves SkinnedMesh skeletons via SkeletonUtils.clone and disposes cloned skeletons without touching source', () => {
		const { root, skinnedMesh, skeleton, geometry, material } = createSkinnedRig();
		const sourceSkeletonDispose = vi.spyOn(skeleton, 'dispose');

		@Component({
			template: `
				<ngts-clone [object]="object" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SkinnedScene {
			object = root;
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(SkinnedScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const clonedRig = sceneGraphComponentRef.instance.cloneCmp().clones()[0];
		const clonedSkinned = clonedRig.getObjectByName('skinnedMesh') as THREE.SkinnedMesh;

		expect(clonedSkinned).toBeInstanceOf(THREE.SkinnedMesh);
		expect(clonedSkinned).not.toBe(skinnedMesh);
		expect(clonedSkinned.skeleton).not.toBe(skeleton);
		expect(clonedSkinned.skeleton.bones.length).toBe(2);
		expect(clonedSkinned.skeleton.bones[0]).not.toBe(skeleton.bones[0]);

		const clonedSkeletonDispose = vi.spyOn(clonedSkinned.skeleton, 'dispose');

		destroy();

		expect(clonedSkeletonDispose).toHaveBeenCalledTimes(1);
		expect(sourceSkeletonDispose).not.toHaveBeenCalled();

		geometry.dispose();
		material.dispose();
		skeleton.dispose();
	});

	it('applies castShadow/receiveShadow overrides and Material inject without deep-cloning or disposing injected material', () => {
		const { root, sharedGeo, sharedMat, multiMatA, multiMatB, sharedTexture } = createSourceHierarchy();
		const overrideMaterial = new THREE.MeshNormalMaterial();
		const overrideDisposeSpy = vi.spyOn(overrideMaterial, 'dispose');
		const sharedMatCloneSpy = vi.spyOn(sharedMat, 'clone');

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="options()" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InjectMaterialScene {
			object = root;
			options = signal<Partial<NgtsCloneOptions>>({
				deep: true,
				castShadow: false,
				receiveShadow: true,
				inject: overrideMaterial,
			});
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(InjectMaterialScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const clonedRoot = sceneGraphComponentRef.instance.cloneCmp().clones()[0];
		const clonedMeshA = clonedRoot.getObjectByName('meshA') as THREE.Mesh;
		const clonedMeshB = clonedRoot.getObjectByName('meshB') as THREE.Mesh;

		expect(clonedMeshA.castShadow).toBe(false);
		expect(clonedMeshA.receiveShadow).toBe(true);
		expect(clonedMeshB.castShadow).toBe(false);
		expect(clonedMeshB.receiveShadow).toBe(true);
		expect(clonedMeshA.material).toBe(overrideMaterial);
		expect(clonedMeshB.material).toBe(overrideMaterial);
		// skipped deep-cloning mesh material because inject material replaced it
		expect(sharedMatCloneSpy).not.toHaveBeenCalled();

		destroy();

		expect(overrideDisposeSpy).not.toHaveBeenCalled();

		overrideMaterial.dispose();
		sharedGeo.dispose();
		sharedMat.dispose();
		multiMatA.dispose();
		multiMatB.dispose();
		sharedTexture.dispose();
	});

	it('snapshots (source, clone) pairs before invoking inject callback so added children/materials are safe', () => {
		const { root, sharedGeo, sharedMat, multiMatA, multiMatB, sharedTexture } = createSourceHierarchy();
		const visited: Array<[string, string]> = [];
		const callerMat = new THREE.MeshBasicMaterial({ color: 'yellow' });
		const callerMatDispose = vi.spyOn(callerMat, 'dispose');

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="options()" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InjectCallbackScene {
			object = root;
			options = signal<Partial<NgtsCloneOptions>>({
				deep: false,
				inject: (source, clone) => {
					visited.push([source.name, clone.name]);
					// mutate children during inject — must not desync subsequent pairs
					if (source.name === 'root') {
						clone.add(new THREE.Group());
					}
					if (source.name === 'meshB' && clone instanceof THREE.Mesh) {
						clone.material = callerMat;
					}
				},
			});
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(InjectCallbackScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(visited).toEqual([
			['root', 'root'],
			['meshA', 'meshA'],
			['meshB', 'meshB'],
			['multiMesh', 'multiMesh'],
		]);

		const clonedMeshB = sceneGraphComponentRef.instance
			.cloneCmp()
			.clones()[0]
			.getObjectByName('meshB') as THREE.Mesh;
		expect(clonedMeshB.material).toBe(callerMat);

		destroy();

		// caller-assigned material inside inject is never disposed as internally owned
		expect(callerMatDispose).not.toHaveBeenCalled();

		callerMat.dispose();
		sharedGeo.dispose();
		sharedMat.dispose();
		multiMatA.dispose();
		multiMatB.dispose();
		sharedTexture.dispose();
	});

	it('preserves exact source texture references on deep-cloned ShaderMaterial and ImageMaterial uniforms', () => {
		const dataTexture = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1);
		const renderTarget = new THREE.WebGLRenderTarget(16, 16);
		const rtTexture = renderTarget.texture;
		const arrayTexture = new THREE.DataTexture(new Uint8Array([0, 255, 0, 255]), 1, 1);

		const shaderMat = new THREE.ShaderMaterial({
			uniforms: {
				uData: { value: dataTexture },
				uRenderTarget: { value: rtTexture },
				uTextures: { value: [dataTexture, rtTexture, arrayTexture] },
				uScalar: { value: 1 },
			},
		});
		const imageMat = new ImageMaterial();
		imageMat.map = dataTexture;

		const geo = new THREE.PlaneGeometry(1, 1);
		const root = new THREE.Group();
		const shaderMesh = new THREE.Mesh(geo, shaderMat);
		shaderMesh.name = 'shaderMesh';
		const imageMesh = new THREE.Mesh(geo, imageMat);
		imageMesh.name = 'imageMesh';
		root.add(shaderMesh, imageMesh);

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="{ deep: 'materialsOnly' }" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ShaderUniformScene {
			object = root;
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ShaderUniformScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const clonedRoot = sceneGraphComponentRef.instance.cloneCmp().clones()[0];
		const clonedShaderMesh = clonedRoot.getObjectByName('shaderMesh') as THREE.Mesh;
		const clonedImageMesh = clonedRoot.getObjectByName('imageMesh') as THREE.Mesh;

		const clonedShaderMat = clonedShaderMesh.material as THREE.ShaderMaterial;
		const clonedImageMat = clonedImageMesh.material as InstanceType<typeof ImageMaterial>;

		expect(clonedShaderMat).not.toBe(shaderMat);
		expect(clonedShaderMat.uniforms['uData'].value).toBe(dataTexture);
		expect(clonedShaderMat.uniforms['uRenderTarget'].value).toBe(rtTexture);
		expect(clonedShaderMat.uniforms['uTextures'].value).not.toBe(shaderMat.uniforms['uTextures'].value);
		expect(clonedShaderMat.uniforms['uTextures'].value).toEqual([dataTexture, rtTexture, arrayTexture]);
		expect(clonedShaderMat.uniforms['uTextures'].value[0]).toBe(dataTexture);
		expect(clonedShaderMat.uniforms['uTextures'].value[1]).toBe(rtTexture);
		expect(clonedShaderMat.uniforms['uTextures'].value[2]).toBe(arrayTexture);

		expect(clonedImageMat).not.toBe(imageMat);
		expect(clonedImageMat.map).toBe(dataTexture);
		expect(clonedImageMat.uniforms['map'].value).toBe(dataTexture);

		destroy();
		geo.dispose();
		shaderMat.dispose();
		imageMat.dispose();
		dataTexture.dispose();
		arrayTexture.dispose();
		renderTarget.dispose();
	});

	it('disposes internally cloned InstancedMesh nodes once in both shallow and deep modes without disposing caller-added ones', () => {
		const geo = new THREE.BoxGeometry(1, 1, 1);
		const mat = new THREE.MeshBasicMaterial({ color: 'teal' });
		const sourceInstanced = new THREE.InstancedMesh(geo, mat, 4);
		sourceInstanced.name = 'instanced';
		const sourceDisposeSpy = vi.spyOn(sourceInstanced, 'dispose');

		const callerInstanced = new THREE.InstancedMesh(geo, mat, 2);
		const callerDisposeSpy = vi.spyOn(callerInstanced, 'dispose');

		const root = new THREE.Group();
		root.add(sourceInstanced);

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="options()" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InstancedScene {
			object = root;
			options = signal<Partial<NgtsCloneOptions>>({
				deep: false,
				inject: (source, clone) => {
					if (source === root) {
						clone.add(callerInstanced);
					}
				},
			});
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(InstancedScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const cloneCmp = sceneGraphComponentRef.instance.cloneCmp();
		const shallowClone = cloneCmp.clones()[0].getObjectByName('instanced') as THREE.InstancedMesh;
		expect(shallowClone).toBeInstanceOf(THREE.InstancedMesh);
		expect(shallowClone).not.toBe(sourceInstanced);
		const shallowDisposeSpy = vi.spyOn(shallowClone, 'dispose');

		// switching from shallow to deep disposes the shallow InstancedMesh clone once
		sceneGraphComponentRef.instance.options.set({ deep: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(shallowDisposeSpy).toHaveBeenCalledTimes(1);
		expect(callerDisposeSpy).not.toHaveBeenCalled();

		const deepClone = cloneCmp.clones()[0].getObjectByName('instanced') as THREE.InstancedMesh;
		expect(deepClone).toBeInstanceOf(THREE.InstancedMesh);
		expect(deepClone).not.toBe(sourceInstanced);
		expect(deepClone).not.toBe(shallowClone);
		const deepDisposeSpy = vi.spyOn(deepClone, 'dispose');

		destroy();

		expect(deepDisposeSpy).toHaveBeenCalledTimes(1);
		expect(sourceDisposeSpy).not.toHaveBeenCalled();
		expect(callerDisposeSpy).not.toHaveBeenCalled();

		sourceInstanced.dispose();
		callerInstanced.dispose();
		geo.dispose();
		mat.dispose();
	});

	it('rebinds SkinnedMesh skeleton to cloned sibling armature bones across multi-root arrays', () => {
		const rootBone = new THREE.Bone();
		rootBone.name = 'armatureRootBone';
		const childBone = new THREE.Bone();
		childBone.name = 'armatureChildBone';
		childBone.position.set(0, 1, 0);
		rootBone.add(childBone);

		const armature = new THREE.Group();
		armature.name = 'armature';
		armature.add(rootBone);

		const geometry = new THREE.BoxGeometry(1, 2, 1);
		const vertexCount = geometry.attributes['position'].count;
		const skinIndices = new Uint16Array(vertexCount * 4);
		const skinWeights = new Float32Array(vertexCount * 4);
		for (let i = 0; i < vertexCount; i++) {
			skinIndices[i * 4] = 0;
			skinWeights[i * 4] = 1;
		}
		geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
		geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

		const material = new THREE.MeshStandardMaterial({ color: 'orange' });
		const skinnedMesh = new THREE.SkinnedMesh(geometry, material);
		skinnedMesh.name = 'siblingSkinnedMesh';
		const sourceSkeleton = new THREE.Skeleton([rootBone, childBone]);
		skinnedMesh.bind(sourceSkeleton);

		const sourceSkeletonDispose = vi.spyOn(sourceSkeleton, 'dispose');

		@Component({
			template: `
				<ngts-clone [object]="object" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SiblingArmatureScene {
			object = [skinnedMesh, armature] as const;
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(SiblingArmatureScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const [clonedSkinned, clonedArmature] = sceneGraphComponentRef.instance.cloneCmp().clones() as [
			THREE.SkinnedMesh,
			THREE.Group,
		];
		const clonedRootBone = clonedArmature.getObjectByName('armatureRootBone') as THREE.Bone;
		const clonedChildBone = clonedArmature.getObjectByName('armatureChildBone') as THREE.Bone;

		expect(clonedSkinned.skeleton).not.toBe(sourceSkeleton);
		expect(clonedSkinned.skeleton.bones).toEqual([clonedRootBone, clonedChildBone]);
		expect(clonedSkinned.skeleton.bones[0]).toBe(clonedRootBone);
		expect(clonedSkinned.skeleton.bones[1]).toBe(clonedChildBone);
		expect(() => clonedSkinned.computeBoundingBox()).not.toThrow();

		const reboundDisposeSpy = vi.spyOn(clonedSkinned.skeleton, 'dispose');

		destroy();

		expect(reboundDisposeSpy).toHaveBeenCalledTimes(1);
		expect(sourceSkeletonDispose).not.toHaveBeenCalled();

		geometry.dispose();
		material.dispose();
		sourceSkeleton.dispose();
	});

	it('handles shared and frozen texture uniform objects on ShaderMaterial without mutating caller uniforms', () => {
		const dataTexture = new THREE.DataTexture(new Uint8Array([255, 128, 0, 255]), 1, 1);
		const sharedUniform = new THREE.Uniform(dataTexture);
		const frozenUniform = Object.freeze(new THREE.Uniform(dataTexture));
		const metadataUniform = { value: dataTexture, needsUpdate: false };

		const shaderMat = new THREE.ShaderMaterial({
			uniforms: {
				uFirst: sharedUniform,
				uSecond: sharedUniform,
				uFrozen: frozenUniform,
				uMeta: metadataUniform,
			},
		});

		const geo = new THREE.PlaneGeometry(1, 1);
		const root = new THREE.Mesh(geo, shaderMat);

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="{ deep: 'materialsOnly' }" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SharedUniformScene {
			object = root;
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(SharedUniformScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const clonedMesh = sceneGraphComponentRef.instance.cloneCmp().clones()[0] as THREE.Mesh;
		const clonedMat = clonedMesh.material as THREE.ShaderMaterial;

		expect(clonedMat).not.toBe(shaderMat);
		expect(clonedMat.uniforms['uFirst'].value).toBe(dataTexture);
		expect(clonedMat.uniforms['uSecond'].value).toBe(dataTexture);
		expect(clonedMat.uniforms['uFrozen'].value).toBe(dataTexture);
		expect(clonedMat.uniforms['uMeta'].value).toBe(dataTexture);
		expect((clonedMat.uniforms['uMeta'] as { needsUpdate?: boolean }).needsUpdate).toBe(false);
		expect(sharedUniform.value).toBe(dataTexture);
		expect(frozenUniform.value).toBe(dataTexture);

		destroy();
		geo.dispose();
		shaderMat.dispose();
		dataTexture.dispose();
	});

	it('preserves root-local skeleton bindings when cloning repeated skinned roots ([rig, rig])', () => {
		const rootBone = new THREE.Bone();
		rootBone.name = 'rigBone';
		const rig = new THREE.Group();
		rig.add(rootBone);

		const geometry = new THREE.BoxGeometry(1, 1, 1);
		const vertexCount = geometry.attributes['position'].count;
		const skinIndices = new Uint16Array(vertexCount * 4);
		const skinWeights = new Float32Array(vertexCount * 4);
		for (let i = 0; i < vertexCount; i++) {
			skinIndices[i * 4] = 0;
			skinWeights[i * 4] = 1;
		}
		geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
		geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

		const material = new THREE.MeshStandardMaterial({ color: 'violet' });
		const skinnedMesh = new THREE.SkinnedMesh(geometry, material);
		skinnedMesh.name = 'rigSkinnedMesh';
		const sourceSkeleton = new THREE.Skeleton([rootBone]);
		skinnedMesh.bind(sourceSkeleton);
		rig.add(skinnedMesh);

		@Component({
			template: `
				<ngts-clone [object]="object" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class RepeatedRigScene {
			object = [rig, rig] as const;
			cloneCmp = viewChild.required(NgtsClone);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(RepeatedRigScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const [cloneA, cloneB] = sceneGraphComponentRef.instance.cloneCmp().clones();
		const skinnedA = cloneA.getObjectByName('rigSkinnedMesh') as THREE.SkinnedMesh;
		const boneA = cloneA.getObjectByName('rigBone') as THREE.Bone;
		const skinnedB = cloneB.getObjectByName('rigSkinnedMesh') as THREE.SkinnedMesh;
		const boneB = cloneB.getObjectByName('rigBone') as THREE.Bone;

		expect(boneA).not.toBe(boneB);
		expect(skinnedA.skeleton.bones[0]).toBe(boneA);
		expect(skinnedB.skeleton.bones[0]).toBe(boneB);

		destroy();
		geometry.dispose();
		material.dispose();
		sourceSkeleton.dispose();
	});

	it('disposes originally cloned instanceColor without disposing caller-injected source instanceColor', () => {
		const geo = new THREE.BoxGeometry(1, 1, 1);
		const mat = new THREE.MeshBasicMaterial({ color: 'cyan' });
		const sourceInstanced = new THREE.InstancedMesh(geo, mat, 2);
		sourceInstanced.setColorAt(0, new THREE.Color('red'));
		sourceInstanced.setColorAt(1, new THREE.Color('blue'));

		const sourceColor = sourceInstanced.instanceColor!;
		const sourceColorDisposeSpy = vi.spyOn(sourceColor, 'dispose');
		let originalClonedColorDisposeSpy: ReturnType<typeof vi.spyOn> | undefined;

		@Component({
			template: `
				<ngts-clone [object]="object" [options]="options" />
			`,
			imports: [NgtsClone],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InjectedInstanceColorScene {
			object = sourceInstanced;
			options: Partial<NgtsCloneOptions> = {
				inject: (source, clone) => {
					if (source instanceof THREE.InstancedMesh && clone instanceof THREE.InstancedMesh) {
						originalClonedColorDisposeSpy = vi.spyOn(clone.instanceColor!, 'dispose');
						clone.instanceColor = source.instanceColor;
					}
				},
			};
		}

		const { fixture, destroy } = NgtTestBed.create(InjectedInstanceColorScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		destroy();

		expect(originalClonedColorDisposeSpy).toHaveBeenCalledTimes(1);
		expect(sourceColorDisposeSpy).not.toHaveBeenCalled();

		sourceInstanced.dispose();
		geo.dispose();
		mat.dispose();
	});
});
