import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { extend, NgtArgs } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NgtsOutlines, type NgtsOutlinesOptions } from './outlines';

// Use the real Outlines implementation without loading unrelated browser-only exports.
vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/Outlines.cjs.js'),
);

type OutlinesShaderMaterial = THREE.ShaderMaterial & {
	size: THREE.Vector2;
	thickness: number;
};

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe(NgtsOutlines.name, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});
	it('attaches a back-side outline mesh to a parent mesh including late-attached geometry', () => {
		@Component({
			template: `
				<ngt-mesh #mesh>
					@if (attachGeometry()) {
						<ngt-box-geometry />
					}
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class LateGeometryScene {
			attachGeometry = signal(false);
			options = signal<NgtsOutlinesOptions>({ color: 'black', thickness: 0.05 });
			meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({
					Mesh: THREE.Mesh,
					BoxGeometry: THREE.BoxGeometry,
					MeshBasicMaterial: THREE.MeshBasicMaterial,
				});
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(LateGeometryScene);
		const instance = getInstance<LateGeometryScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		// Before geometry is attached, the parent mesh has an empty BufferGeometry or no geometry children;
		// once <ngt-box-geometry /> attaches reactively, the outline regenerates from the new BoxGeometry.
		const initialChild = outlinesGroup.children[0] as THREE.Mesh | undefined;
		const initialVertexCount = initialChild?.geometry.getAttribute('position')?.count ?? 0;

		instance.attachGeometry.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(outlinesGroup.children.length).toBe(1);
		const outlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(outlineMesh).toBeInstanceOf(THREE.Mesh);
		expect((outlineMesh.material as THREE.ShaderMaterial).side).toBe(THREE.BackSide);
		expect(outlineMesh.geometry.getAttribute('position').count).toBeGreaterThan(initialVertexCount);

		destroy();
	});

	it('preserves non-indexed parent geometry normals without in-place mutation', () => {
		const nonIndexedGeometry = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
		const originalNormals = Array.from(nonIndexedGeometry.getAttribute('normal').array as Float32Array);

		@Component({
			template: `
				<ngt-mesh [geometry]="geometry">
					<ngt-mesh-basic-material />
					<ngts-outlines />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class NonIndexedScene {
			geometry = nonIndexedGeometry;
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(NonIndexedScene);
		const outlinesGroup = getInstance<NonIndexedScene>(sceneGraphComponentRef).outlines().outlines().group;

		expect(outlinesGroup.children.length).toBe(1);
		const outlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(outlineMesh.geometry).not.toBe(nonIndexedGeometry);

		const afterNormals = Array.from(nonIndexedGeometry.getAttribute('normal').array as Float32Array);
		expect(afterNormals).toEqual(originalNormals);

		const parentDisposeSpy = vi.spyOn(nonIndexedGeometry, 'dispose');
		const ownedDisposeSpy = vi.spyOn(outlineMesh.geometry, 'dispose');

		destroy();

		expect(ownedDisposeSpy).toHaveBeenCalledTimes(1);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		parentDisposeSpy.mockRestore();
		nonIndexedGeometry.dispose();
	});

	it('shares parent geometry when angle is 0 and never disposes parent geometry on rebuild or destroy', () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);
		const parentDisposeSpy = vi.spyOn(parentGeometry, 'dispose');

		@Component({
			template: `
				<ngt-mesh [geometry]="geometry">
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ZeroAngleScene {
			geometry = parentGeometry;
			options = signal<NgtsOutlinesOptions>({ angle: 0 });
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ZeroAngleScene);
		const instance = getInstance<ZeroAngleScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		expect(outlinesGroup.children.length).toBe(1);
		const outlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(outlineMesh.geometry).toBe(parentGeometry);

		// Rebuild to creased angle and back to 0
		instance.options.set({ angle: Math.PI });
		fixture.detectChanges();
		TestBed.flushEffects();

		const creasedMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(creasedMesh.geometry).not.toBe(parentGeometry);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		instance.options.set({ angle: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect((outlinesGroup.children[0] as THREE.Mesh).geometry).toBe(parentGeometry);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		destroy();

		expect(parentDisposeSpy).not.toHaveBeenCalled();
		expect(outlinesGroup.children.length).toBe(0);

		parentDisposeSpy.mockRestore();
		parentGeometry.dispose();
	});

	it('disposes previous owned creased geometry and material when angle changes without disposing parent geometry', () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);
		const parentDisposeSpy = vi.spyOn(parentGeometry, 'dispose');

		@Component({
			template: `
				<ngt-mesh [geometry]="geometry">
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class AngleChangeScene {
			geometry = parentGeometry;
			options = signal<NgtsOutlinesOptions>({ angle: Math.PI });
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(AngleChangeScene);
		const instance = getInstance<AngleChangeScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		const firstMesh = outlinesGroup.children[0] as THREE.Mesh;
		const firstGeoDispose = vi.spyOn(firstMesh.geometry, 'dispose');
		const firstMatDispose = vi.spyOn(firstMesh.material as THREE.Material, 'dispose');

		instance.options.set({ angle: 0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(firstGeoDispose).toHaveBeenCalledTimes(1);
		expect(firstMatDispose).toHaveBeenCalledTimes(1);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		const secondMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(secondMesh).not.toBe(firstMesh);
		expect(secondMesh.geometry).not.toBe(parentGeometry);
		const secondGeoDispose = vi.spyOn(secondMesh.geometry, 'dispose');
		const secondMatDispose = vi.spyOn(secondMesh.material as THREE.Material, 'dispose');

		instance.options.set({ angle: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(secondGeoDispose).toHaveBeenCalledTimes(1);
		expect(secondMatDispose).toHaveBeenCalledTimes(1);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		const thirdMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(thirdMesh.geometry).toBe(parentGeometry);
		const thirdMatDispose = vi.spyOn(thirdMesh.material as THREE.Material, 'dispose');

		destroy();

		expect(thirdMatDispose).toHaveBeenCalledTimes(1);
		expect(parentDisposeSpy).not.toHaveBeenCalled();

		parentDisposeSpy.mockRestore();
		parentGeometry.dispose();
	});

	it('coerces string/hex color to THREE.Color on the outline shader uniform', () => {
		@Component({
			template: `
				<ngt-mesh>
					<ngt-box-geometry />
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ColorScene {
			options = signal<NgtsOutlinesOptions>({ color: '#00ffff' });
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({
					Mesh: THREE.Mesh,
					BoxGeometry: THREE.BoxGeometry,
					MeshBasicMaterial: THREE.MeshBasicMaterial,
				});
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ColorScene);
		const instance = getInstance<ColorScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;
		const mesh = outlinesGroup.children[0] as THREE.Mesh;
		const material = mesh.material as OutlinesShaderMaterial;

		expect(material.uniforms['color'].value).toBeInstanceOf(THREE.Color);
		expect((material.uniforms['color'].value as THREE.Color).getHexString()).toBe('00ffff');

		instance.options.set({ color: 0xff00aa });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(material.uniforms['color'].value).toBeInstanceOf(THREE.Color);
		expect((material.uniforms['color'].value as THREE.Color).getHexString()).toBe('ff00aa');

		destroy();
	});

	it('updates material size when screenspace is true and store size changes', () => {
		@Component({
			template: `
				<ngt-mesh>
					<ngt-box-geometry />
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="{ screenspace: true, thickness: 4 }" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ScreenspaceScene {
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({
					Mesh: THREE.Mesh,
					BoxGeometry: THREE.BoxGeometry,
					MeshBasicMaterial: THREE.MeshBasicMaterial,
				});
			}
		}

		const { fixture, store, sceneGraphComponentRef, destroy } = NgtTestBed.create(ScreenspaceScene);
		const outlinesGroup = getInstance<ScreenspaceScene>(sceneGraphComponentRef).outlines().outlines().group;
		const mesh = outlinesGroup.children[0] as THREE.Mesh;
		const material = mesh.material as OutlinesShaderMaterial;

		expect(material.size.x).toBe(1280);
		expect(material.size.y).toBe(800);

		store.snapshot.setSize(640, 480);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(material.size.x).toBe(640);
		expect(material.size.y).toBe(480);

		destroy();
	});

	it('creates an InstancedMesh outline sharing instanceMatrix and detaches it before disposing', () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);
		const parentMaterial = new THREE.MeshBasicMaterial();

		@Component({
			template: `
				<ngt-instanced-mesh #instanced *args="[geometry, material, 3]">
					<ngts-outlines [options]="options()" />
				</ngt-instanced-mesh>
			`,
			imports: [NgtsOutlines, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InstancedScene {
			geometry = parentGeometry;
			material = parentMaterial;
			options = signal<NgtsOutlinesOptions>({ angle: Math.PI });
			instancedRef = viewChild.required<ElementRef<THREE.InstancedMesh>>('instanced');
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ InstancedMesh: THREE.InstancedMesh });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(InstancedScene);
		const instance = getInstance<InstancedScene>(sceneGraphComponentRef);
		const parentInstanced = instance.instancedRef().nativeElement;
		const outlinesGroup = instance.outlines().outlines().group;

		expect(outlinesGroup.children.length).toBe(1);
		const outlineInstanced = outlinesGroup.children[0] as THREE.InstancedMesh;
		expect(outlineInstanced).toBeInstanceOf(THREE.InstancedMesh);
		expect(outlineInstanced.instanceMatrix).toBe(parentInstanced.instanceMatrix);

		const parentMatrixDisposeSpy = vi.spyOn(parentInstanced.instanceMatrix, 'dispose');
		const outlineDisposeSpy = vi.spyOn(outlineInstanced, 'dispose');

		// Regenerate with a new angle
		instance.options.set({ angle: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(outlineDisposeSpy).toHaveBeenCalledTimes(1);
		expect(parentMatrixDisposeSpy).not.toHaveBeenCalled();

		const secondOutlineInstanced = outlinesGroup.children[0] as THREE.InstancedMesh;
		expect(secondOutlineInstanced).toBeInstanceOf(THREE.InstancedMesh);
		expect(secondOutlineInstanced.instanceMatrix).toBe(parentInstanced.instanceMatrix);

		const secondOutlineDisposeSpy = vi.spyOn(secondOutlineInstanced, 'dispose');

		destroy();

		expect(secondOutlineDisposeSpy).toHaveBeenCalledTimes(1);
		expect(parentMatrixDisposeSpy).not.toHaveBeenCalled();

		parentMatrixDisposeSpy.mockRestore();
		parentGeometry.dispose();
		parentMaterial.dispose();
	});

	it('never disposes or clears projected user mesh and InstancedMesh children across angle changes and destruction', () => {
		const userMeshGeometry = new THREE.BoxGeometry(0.5, 0.5, 0.5);
		const userMeshMaterial = new THREE.MeshBasicMaterial({ color: 'red' });
		const userInstancedGeometry = new THREE.BoxGeometry(0.25, 0.25, 0.25);
		const userInstancedMaterial = new THREE.MeshBasicMaterial({ color: 'blue' });

		@Component({
			template: `
				<ngt-mesh #parent>
					<ngt-box-geometry />
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()">
						<ngt-mesh #projectedMesh [geometry]="userMeshGeometry" [material]="userMeshMaterial" />
						<ngt-instanced-mesh
							#projectedInstanced
							*args="[userInstancedGeometry, userInstancedMaterial, 2]"
						/>
					</ngts-outlines>
				</ngt-mesh>
			`,
			imports: [NgtsOutlines, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ProjectedChildrenScene {
			userMeshGeometry = userMeshGeometry;
			userMeshMaterial = userMeshMaterial;
			userInstancedGeometry = userInstancedGeometry;
			userInstancedMaterial = userInstancedMaterial;
			options = signal<NgtsOutlinesOptions>({ angle: Math.PI });
			parentRef = viewChild.required<ElementRef<THREE.Mesh>>('parent');
			projectedMeshRef = viewChild.required<ElementRef<THREE.Mesh>>('projectedMesh');
			projectedInstancedRef = viewChild.required<ElementRef<THREE.InstancedMesh>>('projectedInstanced');
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({
					Mesh: THREE.Mesh,
					InstancedMesh: THREE.InstancedMesh,
					BoxGeometry: THREE.BoxGeometry,
					MeshBasicMaterial: THREE.MeshBasicMaterial,
				});
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ProjectedChildrenScene);
		const instance = getInstance<ProjectedChildrenScene>(sceneGraphComponentRef);
		const parentMesh = instance.parentRef().nativeElement;
		const projectedMesh = instance.projectedMeshRef().nativeElement;
		const projectedInstanced = instance.projectedInstancedRef().nativeElement;
		const outlinesGroup = instance.outlines().outlines().group;
		const originalInstanceMatrix = projectedInstanced.instanceMatrix;

		// Projected children attach to the parent mesh rather than Outlines' internal group.
		expect(projectedMesh.parent).toBe(parentMesh);
		expect(projectedInstanced.parent).toBe(parentMesh);
		expect(outlinesGroup.children.length).toBe(1);

		const userMeshMatDisposeSpy = vi.spyOn(userMeshMaterial, 'dispose');
		const userInstMatDisposeSpy = vi.spyOn(userInstancedMaterial, 'dispose');
		const userInstMatrixDisposeSpy = vi.spyOn(originalInstanceMatrix, 'dispose');

		// Change angle multiple times so Outlines regenerates and calls group.clear() internally.
		instance.options.set({ angle: 0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		instance.options.set({ angle: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(projectedMesh.parent).toBe(parentMesh);
		expect(projectedInstanced.parent).toBe(parentMesh);
		expect(projectedMesh.material).toBe(userMeshMaterial);
		expect(projectedInstanced.material).toBe(userInstancedMaterial);
		expect(projectedInstanced.instanceMatrix).toBe(originalInstanceMatrix);
		expect(userMeshMatDisposeSpy).not.toHaveBeenCalled();
		expect(userInstMatDisposeSpy).not.toHaveBeenCalled();
		expect(userInstMatrixDisposeSpy).not.toHaveBeenCalled();

		// Also verify unrelated children on outlinesGroup are never disposed or removed by disposeOutlinesGroup.
		const extraChildMat = new THREE.MeshBasicMaterial();
		const extraChild = new THREE.Mesh(userMeshGeometry, extraChildMat);
		const extraMatDisposeSpy = vi.spyOn(extraChildMat, 'dispose');
		outlinesGroup.add(extraChild);

		destroy();

		expect(projectedInstanced.instanceMatrix).toBe(originalInstanceMatrix);
		expect(userMeshMatDisposeSpy).not.toHaveBeenCalled();
		expect(userInstMatDisposeSpy).not.toHaveBeenCalled();
		expect(userInstMatrixDisposeSpy).not.toHaveBeenCalled();
		expect(extraMatDisposeSpy).not.toHaveBeenCalled();
		expect(outlinesGroup.children).toContain(extraChild);

		extraChildMat.dispose();
		userMeshGeometry.dispose();
		userMeshMaterial.dispose();
		userInstancedGeometry.dispose();
		userInstancedMaterial.dispose();
	});

	it('regenerates the outline when parent mesh [geometry] is replaced directly', () => {
		let now = 1000;
		vi.spyOn(Date, 'now').mockImplementation(() => ++now);

		const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
		const sphereGeometry = new THREE.SphereGeometry(1, 16, 16);

		@Component({
			template: `
				<ngt-mesh [geometry]="geo()">
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="{ angle: 0 }" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SwapGeometryScene {
			geo = signal<THREE.BufferGeometry>(boxGeometry);
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(SwapGeometryScene);
		const instance = getInstance<SwapGeometryScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		expect(outlinesGroup.children.length).toBe(1);
		const firstOutlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(firstOutlineMesh.geometry).toBe(boxGeometry);
		const boxVertexCount = firstOutlineMesh.geometry.getAttribute('position').count;

		instance.geo.set(sphereGeometry);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(outlinesGroup.children.length).toBe(1);
		const secondOutlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(secondOutlineMesh).not.toBe(firstOutlineMesh);
		expect(secondOutlineMesh.geometry).toBe(sphereGeometry);
		expect(secondOutlineMesh.geometry.getAttribute('position').count).toBeGreaterThan(boxVertexCount);

		destroy();
		boxGeometry.dispose();
		sphereGeometry.dispose();
	});

	it('synchronizes InstancedMesh outline count dynamically each frame', async () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);
		const parentMaterial = new THREE.MeshBasicMaterial();

		@Component({
			template: `
				<ngt-instanced-mesh #instanced *args="[geometry, material, 5]">
					<ngts-outlines />
				</ngt-instanced-mesh>
			`,
			imports: [NgtsOutlines, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DynamicInstancedCountScene {
			geometry = parentGeometry;
			material = parentMaterial;
			instancedRef = viewChild.required<ElementRef<THREE.InstancedMesh>>('instanced');
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ InstancedMesh: THREE.InstancedMesh });
			}
		}

		const { sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(DynamicInstancedCountScene);
		const instance = getInstance<DynamicInstancedCountScene>(sceneGraphComponentRef);
		const parentInstanced = instance.instancedRef().nativeElement;
		const outlinesGroup = instance.outlines().outlines().group;
		const outlineInstanced = outlinesGroup.children[0] as THREE.InstancedMesh;

		expect(outlineInstanced).toBeInstanceOf(THREE.InstancedMesh);
		expect(outlineInstanced.count).toBe(5);

		parentInstanced.count = 2;
		await advance(1);
		expect(outlineInstanced.count).toBe(2);

		parentInstanced.count = 10;
		await advance(1);
		expect(outlineInstanced.count).toBe(5);

		parentInstanced.count = 0;
		await advance(1);
		expect(outlineInstanced.count).toBe(0);

		destroy();
		parentGeometry.dispose();
		parentMaterial.dispose();
	});

	it('normalizes explicit undefined options to defaults while preserving valid 0 values', () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);

		@Component({
			template: `
				<ngt-mesh [geometry]="geometry">
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="options()" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DefaultsNormalizationScene {
			geometry = parentGeometry;
			options = signal<NgtsOutlinesOptions>({ thickness: undefined, opacity: undefined });
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DefaultsNormalizationScene);
		const instance = getInstance<DefaultsNormalizationScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		const initialMesh = outlinesGroup.children[0] as THREE.Mesh;
		const initialMaterial = initialMesh.material as OutlinesShaderMaterial;
		expect(initialMaterial.thickness).toBe(0.05);
		expect(initialMaterial.opacity).toBe(1);

		instance.options.set({ thickness: 0, opacity: 0, angle: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const zeroMesh = outlinesGroup.children[0] as THREE.Mesh;
		const zeroMaterial = zeroMesh.material as OutlinesShaderMaterial;
		expect(zeroMesh.geometry).toBe(parentGeometry);
		expect(zeroMaterial.thickness).toBe(0);
		expect(zeroMaterial.opacity).toBe(0);

		destroy();
		parentGeometry.dispose();
	});

	it('clears cached InstancedMesh boundingSphere and boundingBox and syncs frustumCulled when count changes', async () => {
		const parentGeometry = new THREE.BoxGeometry(1, 1, 1);
		const parentMaterial = new THREE.MeshBasicMaterial();

		@Component({
			template: `
				<ngt-instanced-mesh #instanced *args="[geometry, material, 3]">
					<ngts-outlines />
				</ngt-instanced-mesh>
			`,
			imports: [NgtsOutlines, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InstancedBoundsScene {
			geometry = parentGeometry;
			material = parentMaterial;
			instancedRef = viewChild.required<ElementRef<THREE.InstancedMesh>>('instanced');
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ InstancedMesh: THREE.InstancedMesh });
			}
		}

		const { sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(InstancedBoundsScene);
		const instance = getInstance<InstancedBoundsScene>(sceneGraphComponentRef);
		const parentInstanced = instance.instancedRef().nativeElement;
		const outlinesGroup = instance.outlines().outlines().group;
		const outlineInstanced = outlinesGroup.children[0] as THREE.InstancedMesh;

		// Position instance 0 offscreen and instance 1 at origin, then cache bounds at count = 1.
		parentInstanced.setMatrixAt(0, new THREE.Matrix4().makeTranslation(1000, 0, 0));
		parentInstanced.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, 0));
		parentInstanced.instanceMatrix.needsUpdate = true;
		parentInstanced.count = 1;
		await advance(1);

		expect(outlineInstanced.count).toBe(1);
		outlineInstanced.computeBoundingSphere();
		outlineInstanced.computeBoundingBox();
		expect(outlineInstanced.boundingSphere).not.toBeNull();
		expect(outlineInstanced.boundingBox).not.toBeNull();

		// Increasing count clears stale cached bounds and syncs frustumCulled.
		parentInstanced.frustumCulled = false;
		parentInstanced.count = 2;
		await advance(1);

		expect(outlineInstanced.count).toBe(2);
		expect(outlineInstanced.boundingSphere).toBeNull();
		expect(outlineInstanced.boundingBox).toBeNull();
		expect(outlineInstanced.frustumCulled).toBe(false);

		destroy();
		parentGeometry.dispose();
		parentMaterial.dispose();
	});

	it('regenerates the outline when [geometry] is swapped within the same millisecond (frozen Date.now)', async () => {
		vi.spyOn(Date, 'now').mockReturnValue(1000);

		const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
		const sphereGeometry = new THREE.SphereGeometry(1, 16, 16);

		@Component({
			template: `
				<ngt-mesh [geometry]="geo()">
					<ngt-mesh-basic-material />
					<ngts-outlines [options]="{ angle: 0 }" />
				</ngt-mesh>
			`,
			imports: [NgtsOutlines],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SameMillisecondSwapScene {
			geo = signal<THREE.BufferGeometry>(boxGeometry);
			outlines = viewChild.required(NgtsOutlines);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(SameMillisecondSwapScene);
		const instance = getInstance<SameMillisecondSwapScene>(sceneGraphComponentRef);
		const outlinesGroup = instance.outlines().outlines().group;

		const firstOutlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(firstOutlineMesh.geometry).toBe(boxGeometry);
		const boxVertexCount = firstOutlineMesh.geometry.getAttribute('position').count;

		instance.geo.set(sphereGeometry);
		fixture.detectChanges();
		TestBed.flushEffects();
		await advance(1);
		TestBed.flushEffects();

		expect(outlinesGroup.children.length).toBe(1);
		const secondOutlineMesh = outlinesGroup.children[0] as THREE.Mesh;
		expect(secondOutlineMesh).not.toBe(firstOutlineMesh);
		expect(secondOutlineMesh.geometry).toBe(sphereGeometry);
		expect(secondOutlineMesh.geometry.getAttribute('position').count).toBeGreaterThan(boxVertexCount);

		destroy();
		boxGeometry.dispose();
		sphereGeometry.dispose();
	});
});
