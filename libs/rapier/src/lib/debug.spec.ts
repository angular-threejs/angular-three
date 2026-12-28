import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { extend } from 'angular-three';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtrCuboidCollider } from './colliders';
import { NgtrDebug } from './debug';
import { NgtrPhysics } from './physics';
import { mountRapierScene } from './test-utils';
import type { NgtrPhysicsOptions } from './types';

extend({ Group: THREE.Group, Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

@Component({
	template: `
		<ngtr-physics [options]="physicsOptions()">
			<ng-template>
				<ngt-object3D [cuboidCollider]="[1, 1, 1]" />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DebugScene {
	physicsOptions = signal<Partial<NgtrPhysicsOptions>>({ paused: true, debug: true });
}

function findLineSegments(root: THREE.Object3D): THREE.LineSegments | null {
	let found: THREE.LineSegments | null = null;
	root.traverse((obj) => {
		if (!found && obj instanceof THREE.LineSegments) {
			found = obj;
		}
	});
	return found;
}

describe(NgtrDebug.name, () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
		vi.restoreAllMocks();
	});

	it('preserves declarative geometry on Frame 1, disposes imperative geometry per frame, and disposes final geometry on destroy without double-disposing declarative material', async () => {
		const mounted = await mountRapierScene(DebugScene);
		destroyScene = mounted.destroy;

		const lineSegments = findLineSegments(mounted.scene);
		expect(lineSegments).toBeTruthy();

		const declarativeGeometry = lineSegments!.geometry;
		const declarativeMaterial = lineSegments!.material as THREE.LineBasicMaterial;
		expect(declarativeGeometry).toBeInstanceOf(THREE.BufferGeometry);
		expect(declarativeMaterial).toBeInstanceOf(THREE.LineBasicMaterial);

		const declarativeGeomDispose = vi.spyOn(declarativeGeometry, 'dispose');
		const declarativeMatDispose = vi.spyOn(declarativeMaterial, 'dispose');

		// frame 1: creates imperative BufferGeometry from real WASM debugRender() and does NOT dispose declarative geometry
		await mounted.advance(1, 1 / 60);
		const frame1Geometry = lineSegments!.geometry;
		expect(frame1Geometry).not.toBe(declarativeGeometry);
		expect(frame1Geometry.getAttribute('position').count).toBeGreaterThan(0);
		expect(declarativeGeomDispose).not.toHaveBeenCalled();

		const frame1Dispose = vi.spyOn(frame1Geometry, 'dispose');

		// frame 2: disposes frame 1's imperative geometry and replaces it with frame 2's geometry
		await mounted.advance(1, 1 / 60);
		const frame2Geometry = lineSegments!.geometry;
		expect(frame2Geometry).not.toBe(frame1Geometry);
		expect(frame2Geometry.getAttribute('position').count).toBeGreaterThan(0);
		expect(frame1Dispose).toHaveBeenCalledOnce();
		expect(declarativeGeomDispose).not.toHaveBeenCalled();

		const frame2Dispose = vi.spyOn(frame2Geometry, 'dispose');

		// destroy NgtrDebug by toggling debug -> false
		mounted.sceneGraphComponentRef.instance.physicsOptions.set({ paused: true, debug: false });
		await mounted.flush();

		expect(frame2Dispose).toHaveBeenCalledOnce();
		// declarative material may be disposed once by Angular Three's renderer, never double-disposed by NgtrDebug
		expect(declarativeMatDispose.mock.calls.length).toBeLessThanOrEqual(1);
	});
});
