import { Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { extend, NgtComputeFunction, NgtDomEvent } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsFisheye, NgtsFisheyeOptions } from './fisheye';

vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/Fisheye.cjs.js'),
);

@Component({
	template: `
		@if (mounted()) {
			<ngts-fisheye [options]="options()">
				<ngt-mesh name="child-box">
					<ngt-box-geometry />
					<ngt-mesh-basic-material />
				</ngt-mesh>
			</ngts-fisheye>
		}
	`,
	imports: [NgtsFisheye],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class SceneGraph {
	mounted = signal(true);
	options = signal<NgtsFisheyeOptions>({});
	fisheye = viewChild(NgtsFisheye);

	constructor() {
		extend({ Mesh, BoxGeometry, MeshBasicMaterial });
	}
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

function requireDefined<T>(value: T | undefined, label: string): T {
	if (value === undefined) {
		throw new Error(`Expected ${label} to be defined`);
	}
	return value;
}

describe(NgtsFisheye.name, () => {
	it('renders projected content inside ngt-group and creates Fisheye with defaults', () => {
		const { sceneGraphComponentRef, toGraph } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1000, height: 1000 },
		});
		const component = requireDefined(getInstance<SceneGraph>(sceneGraphComponentRef).fisheye(), 'NgtsFisheye');
		const fisheye = component.fisheye();

		expect(fisheye.resolution).toBe(896);
		expect(fisheye.segments).toBe(64);
		expect(fisheye.zoom).toBe(0);
		expect(component.groupRef()?.nativeElement).toBeInstanceOf(THREE.Group);
		expect(toGraph()).toContainEqual({
			type: 'Group',
			name: '',
			children: [{ type: 'Mesh', name: 'child-box', children: [] }],
		});
	});

	it('registers beforeRender with priority >= 1 (clamping <= 0) and calls fisheye.render(gl, scene, camera)', async () => {
		const { advance, fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const component = requireDefined(instance.fisheye(), 'NgtsFisheye');

		expect(store.snapshot.internal.subscribers.some((sub) => sub.priority === 1)).toBe(true);

		instance.options.set({ renderPriority: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(store.snapshot.internal.subscribers.some((sub) => (sub.priority ?? 0) >= 1)).toBe(true);
		expect(store.snapshot.internal.subscribers.some((sub) => sub.priority === 0)).toBe(false);

		instance.options.set({ renderPriority: 3 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(store.snapshot.internal.subscribers.some((sub) => sub.priority === 3)).toBe(true);

		const renderSpy = vi.spyOn(component.fisheye(), 'render').mockImplementation(() => undefined);
		const updateMatrixSpy = vi.spyOn(store.snapshot.camera, 'updateWorldMatrix');

		await advance(1);

		expect(updateMatrixSpy).toHaveBeenCalledWith(true, false);
		expect(renderSpy).toHaveBeenCalledTimes(1);
		expect(renderSpy).toHaveBeenCalledWith(store.snapshot.gl, scene, store.snapshot.camera);
	});

	it('updates resolution via fisheye.updateResolution without recreating Fisheye', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const component = requireDefined(instance.fisheye(), 'NgtsFisheye');
		const initialFisheye = component.fisheye();
		const updateResolutionSpy = vi.spyOn(initialFisheye, 'updateResolution');

		instance.options.set({ resolution: 512 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(component.fisheye()).toBe(initialFisheye);
		expect(updateResolutionSpy).toHaveBeenCalledWith(512);
		expect(initialFisheye.renderTarget.width).toBe(512);
	});

	it('updates zoom and store.size via fisheye.onResize(width, height)', () => {
		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 800, height: 600 },
		});
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const component = requireDefined(instance.fisheye(), 'NgtsFisheye');
		const fisheye = component.fisheye();
		const onResizeSpy = vi.spyOn(fisheye, 'onResize');

		instance.options.set({ zoom: 0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(fisheye.zoom).toBe(0.5);
		expect(onResizeSpy).toHaveBeenCalledWith(800, 600);

		onResizeSpy.mockClear();
		store.update((prev) => ({ size: { ...prev.size, width: 1200, height: 900 } }));
		TestBed.flushEffects();

		expect(onResizeSpy).toHaveBeenCalledWith(1200, 900);
		expect(fisheye.orthoCamera.right).toBe(600);
		expect(fisheye.orthoCamera.top).toBe(450);
	});

	it('recreates Fisheye when segments changes, disposes old resources, and re-applies current store.size', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1280, height: 720 },
		});
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const component = requireDefined(instance.fisheye(), 'NgtsFisheye');
		const firstFisheye = component.fisheye();

		const disposeRenderTarget = vi.spyOn(firstFisheye.renderTarget, 'dispose');
		const disposeGeometry = vi.spyOn(firstFisheye.sphereMesh.geometry, 'dispose');
		const disposeMaterial = vi.spyOn(firstFisheye.sphereMesh.material, 'dispose');

		instance.options.set({ segments: 32, zoom: 0.25 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const secondFisheye = component.fisheye();
		expect(secondFisheye).not.toBe(firstFisheye);
		expect(secondFisheye.segments).toBe(32);
		expect(disposeRenderTarget).toHaveBeenCalledTimes(1);
		expect(disposeGeometry).toHaveBeenCalledTimes(1);
		expect(disposeMaterial).toHaveBeenCalledTimes(1);
		expect(secondFisheye.orthoCamera.right).toBe(640);
		expect(secondFisheye.orthoCamera.top).toBe(360);
		expect(secondFisheye.zoom).toBe(0.25);
	});

	it('computes raycast on sphere hit, clears camera on miss, syncs cubeCamera, and handles default undefined oldCompute', () => {
		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1000, height: 1000 },
		});
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const component = requireDefined(instance.fisheye(), 'NgtsFisheye');
		const fisheye = component.fisheye();

		// Shrink sphere so corners miss while center hits
		instance.options.set({ zoom: -0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		store.snapshot.camera.position.set(1, 2, 5);
		store.snapshot.camera.lookAt(0, 0, 0);

		const compute = requireDefined(store.snapshot.events.compute, 'events.compute');
		const raycastSpy = vi.spyOn(fisheye, 'computeRaycastRayDirection');

		// Center click -> hits fisheye sphere
		const centerEvent = { offsetX: 500, offsetY: 500 } as NgtDomEvent;
		compute(centerEvent, store, null);

		expect(fisheye.cubeCamera.position.x).toBeCloseTo(1);
		expect(fisheye.cubeCamera.position.y).toBeCloseTo(2);
		expect(fisheye.cubeCamera.position.z).toBeCloseTo(5);
		expect(raycastSpy).toHaveBeenCalledTimes(1);
		expect(store.snapshot.raycaster.camera).toBe(store.snapshot.camera);
		expect(store.snapshot.raycaster.ray.origin.x).toBeCloseTo(1);
		expect(store.snapshot.raycaster.ray.origin.y).toBeCloseTo(2);
		expect(store.snapshot.raycaster.ray.origin.z).toBeCloseTo(5);
		expect(store.snapshot.raycaster.ray.direction.length()).toBeCloseTo(1);

		// Corner click -> misses fisheye sphere (radius ~3.54, corner distance ~7.07)
		raycastSpy.mockClear();
		const cornerEvent = { offsetX: 0, offsetY: 0 } as NgtDomEvent;
		compute(cornerEvent, store, null);

		expect(raycastSpy).not.toHaveBeenCalled();
		expect(store.snapshot.raycaster.camera).toBeUndefined();
	});

	it('produces the exact same off-center ray direction before the first render() as after render()', () => {
		const { scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1000, height: 1000 },
		});
		const component = requireDefined(getInstance<SceneGraph>(sceneGraphComponentRef).fisheye(), 'NgtsFisheye');
		const fisheye = component.fisheye();
		const compute = requireDefined(store.snapshot.events.compute, 'events.compute');

		store.snapshot.camera.position.set(0, 0, 5);
		store.snapshot.camera.lookAt(0, 0, 0);

		const offCenterEvent = { offsetX: 700, offsetY: 400 } as NgtDomEvent;

		compute(offCenterEvent, store, null);
		const beforeDir = store.snapshot.raycaster.ray.direction.clone();

		// Stub cubeCamera.update (mock WebGL context lacks cube render target drawBuffers),
		// letting fisheye.render run gl.render(sphereMesh, orthoCamera) normally.
		vi.spyOn(fisheye.cubeCamera, 'update').mockImplementation(() => undefined);
		fisheye.render(store.snapshot.gl, scene, store.snapshot.camera);

		compute(offCenterEvent, store, null);
		const afterDir = store.snapshot.raycaster.ray.direction.clone();

		expect(beforeDir.x).toBeCloseTo(afterDir.x, 5);
		expect(beforeDir.y).toBeCloseTo(afterDir.y, 5);
		expect(beforeDir.z).toBeCloseTo(afterDir.z, 5);
		expect(beforeDir.x).toBeGreaterThan(0);
	});

	it('updates cubeCamera world position and ray origin for a camera mounted inside a translated/rotated parent rig', async () => {
		const { advance, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1000, height: 1000 },
		});
		const component = requireDefined(getInstance<SceneGraph>(sceneGraphComponentRef).fisheye(), 'NgtsFisheye');
		const fisheye = component.fisheye();
		const compute = requireDefined(store.snapshot.events.compute, 'events.compute');

		const rig = new THREE.Group();
		const camera = store.snapshot.camera;
		camera.position.set(0, 0, 0);
		camera.rotation.set(0, 0, 0);
		rig.add(camera);
		scene.add(rig);

		rig.position.set(3, 4, 5);
		rig.rotation.set(0, Math.PI / 2, 0);

		compute({ offsetX: 500, offsetY: 500 } as NgtDomEvent, store, null);

		expect(fisheye.cubeCamera.position.x).toBeCloseTo(3);
		expect(fisheye.cubeCamera.position.y).toBeCloseTo(4);
		expect(fisheye.cubeCamera.position.z).toBeCloseTo(5);
		expect(store.snapshot.raycaster.ray.origin.x).toBeCloseTo(3);
		expect(store.snapshot.raycaster.ray.origin.y).toBeCloseTo(4);
		expect(store.snapshot.raycaster.ray.origin.z).toBeCloseTo(5);
		expect(store.snapshot.raycaster.ray.direction.x).toBeCloseTo(-1);
		expect(store.snapshot.raycaster.ray.direction.y).toBeCloseTo(0);
		expect(store.snapshot.raycaster.ray.direction.z).toBeCloseTo(0);

		rig.position.set(6, 7, 8);
		const renderSpy = vi.spyOn(fisheye, 'render').mockImplementation(() => undefined);

		await advance(1);

		expect(renderSpy).toHaveBeenCalledTimes(1);
		const cameraWorldPos = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
		expect(cameraWorldPos.x).toBeCloseTo(6);
		expect(cameraWorldPos.y).toBeCloseTo(7);
		expect(cameraWorldPos.z).toBeCloseTo(8);
	});

	it('chains oldCompute, respects skipped rays when oldCompute clears raycaster.camera, and restores oldCompute only if still installed', () => {
		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			mockCanvasOptions: { width: 1000, height: 1000 },
		});
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);

		// Unmount initial fisheye so we can install a prior compute function cleanly
		instance.mounted.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		let skipRay = false;
		const oldCompute: NgtComputeFunction = vi.fn((event, root) => {
			const state = root.snapshot;
			state.pointer.set((event.offsetX / state.size.width) * 2 - 1, -(event.offsetY / state.size.height) * 2 + 1);
			state.raycaster.camera = skipRay ? (undefined as unknown as THREE.Camera) : state.camera;
		});

		store.update((prev) => ({ events: { ...prev.events, compute: oldCompute } }));

		// Mount fisheye with oldCompute installed
		instance.mounted.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		const fisheyeCompute = requireDefined(store.snapshot.events.compute, 'events.compute');
		expect(fisheyeCompute).not.toBe(oldCompute);

		const fisheye = requireDefined(instance.fisheye(), 'NgtsFisheye').fisheye();
		const raycastSpy = vi.spyOn(fisheye, 'computeRaycastRayDirection');

		// 1. When oldCompute keeps raycaster.camera, fisheyeCompute runs after it
		fisheyeCompute({ offsetX: 500, offsetY: 500 } as NgtDomEvent, store, null);
		expect(oldCompute).toHaveBeenCalledTimes(1);
		expect(raycastSpy).toHaveBeenCalledTimes(1);
		expect(store.snapshot.raycaster.camera).toBe(store.snapshot.camera);

		// 2. When oldCompute clears raycaster.camera, fisheyeCompute returns early
		skipRay = true;
		raycastSpy.mockClear();
		fisheyeCompute({ offsetX: 500, offsetY: 500 } as NgtDomEvent, store, null);
		expect(oldCompute).toHaveBeenCalledTimes(2);
		expect(raycastSpy).not.toHaveBeenCalled();
		expect(store.snapshot.raycaster.camera).toBeUndefined();

		// 3. Unmounting while fisheyeCompute is still active restores oldCompute
		instance.mounted.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(store.snapshot.events.compute).toBe(oldCompute);

		// 4. Mount again, install a newer compute function, then unmount -> must NOT clobber newerCompute
		instance.mounted.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(store.snapshot.events.compute).not.toBe(oldCompute);

		const newerCompute: NgtComputeFunction = vi.fn();
		store.update((prev) => ({ events: { ...prev.events, compute: newerCompute } }));

		instance.mounted.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(store.snapshot.events.compute).toBe(newerCompute);
	});

	it('disposes renderTarget, sphereMesh geometry, and sphereMesh material on destroy', () => {
		const { destroy, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const fisheye = requireDefined(instance.fisheye(), 'NgtsFisheye').fisheye();

		const disposeRenderTarget = vi.spyOn(fisheye.renderTarget, 'dispose');
		const disposeGeometry = vi.spyOn(fisheye.sphereMesh.geometry, 'dispose');
		const disposeMaterial = vi.spyOn(fisheye.sphereMesh.material, 'dispose');

		destroy();

		expect(disposeRenderTarget).toHaveBeenCalledTimes(1);
		expect(disposeGeometry).toHaveBeenCalledTimes(1);
		expect(disposeMaterial).toHaveBeenCalledTimes(1);
	});
});
