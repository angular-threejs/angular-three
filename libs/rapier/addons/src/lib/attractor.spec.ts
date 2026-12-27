import { ChangeDetectionStrategy, Component, ComponentRef, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import RAPIER from '@dimforge/rapier3d-compat';
import { extend } from 'angular-three';
import { NgtrPhysics, NgtrPhysicsOptions } from 'angular-three-rapier';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { VertexNormalsHelper } from 'three-stdlib';
import { vi } from 'vitest';
import { applyAttractorForceOnRigidBody, NgtrAttractor } from './attractor';

extend({ Object3D: THREE.Object3D });

@Component({
	template: `
		<ngtr-physics [options]="physicsOptions()">
			<ng-template>
				<ngt-object3D [attractor]="{ strength: 5, range: 12 }" [position]="[3, 4, 5]" />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrAttractor],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class AttractorDebugScene {
	physicsOptions = signal<Partial<NgtrPhysicsOptions>>({ paused: true, debug: true });
}

async function mountAttractorScene() {
	await RAPIER.init();
	const testBed = NgtTestBed.create(AttractorDebugScene);
	const physics = testBed.fixture.debugElement.query((el) => el.providerTokens.includes(NgtrPhysics))
		?.componentInstance as NgtrPhysics | undefined;
	if (!physics) {
		testBed.fixture.destroy();
		throw new Error('AttractorDebugScene did not render <ngtr-physics>.');
	}

	const deadline = Date.now() + 5000;
	while (!physics.rapier()) {
		if (Date.now() > deadline) throw new Error('Timed out waiting for NgtrPhysics.rapier()');
		await new Promise((resolve) => setTimeout(resolve, 5));
		testBed.fixture.detectChanges();
		TestBed.flushEffects();
	}

	for (let i = 0; i < 3; i++) {
		testBed.fixture.detectChanges();
		TestBed.flushEffects();
		await Promise.resolve();
	}

	let destroyed = false;
	const destroy = () => {
		if (destroyed) return;
		destroyed = true;
		testBed.fixture.destroy();
	};

	const flush = async () => {
		for (let i = 0; i < 2; i++) {
			testBed.fixture.detectChanges();
			TestBed.flushEffects();
			await Promise.resolve();
		}
	};

	return {
		...testBed,
		sceneGraphComponentRef: testBed.sceneGraphComponentRef as unknown as ComponentRef<AttractorDebugScene>,
		physics,
		flush,
		destroy,
	};
}

function findAttractorDebugObjects(scene: THREE.Scene) {
	const mesh = scene.children.find(
		(child): child is THREE.Mesh =>
			child instanceof THREE.Mesh &&
			child.geometry instanceof THREE.SphereGeometry &&
			child.material instanceof THREE.MeshBasicMaterial,
	);
	const normalsHelper = scene.children.find(
		(child): child is VertexNormalsHelper => child instanceof VertexNormalsHelper,
	);
	return { mesh, normalsHelper };
}

describe('NgtrAttractor & attractorDebug (H7)', () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
		vi.restoreAllMocks();
	});

	it('creates debug SphereGeometry, MeshBasicMaterial, and VertexNormalsHelper and disposes them cleanly when debug toggles off without touching disposed objects on later frames', async () => {
		const mounted = await mountAttractorScene();
		destroyScene = mounted.destroy;

		const { mesh, normalsHelper } = findAttractorDebugObjects(mounted.scene);
		expect(mesh).toBeDefined();
		expect(normalsHelper).toBeDefined();

		const geomDispose = vi.spyOn(mesh!.geometry, 'dispose');
		const matDispose = vi.spyOn(mesh!.material as THREE.MeshBasicMaterial, 'dispose');
		const helperUpdate = vi.spyOn(normalsHelper!, 'update');
		const helperDispose =
			typeof (normalsHelper as { dispose?: () => void }).dispose === 'function'
				? vi.spyOn(normalsHelper as unknown as { dispose: () => void }, 'dispose')
				: vi.spyOn(normalsHelper!.geometry, 'dispose');

		// While debug is true, beforeRender syncs mesh position and updates normalsHelper
		await mounted.advance(1, 1 / 60);
		expect(mesh!.position.toArray()).toEqual([3, 4, 5]);
		expect(helperUpdate).toHaveBeenCalledOnce();

		// Toggle debug -> false
		mounted.sceneGraphComponentRef.instance.physicsOptions.set({ paused: true, debug: false });
		await mounted.flush();

		expect(mounted.scene.children).not.toContain(mesh);
		expect(mounted.scene.children).not.toContain(normalsHelper);
		expect(geomDispose).toHaveBeenCalledOnce();
		expect(matDispose).toHaveBeenCalledOnce();
		expect(helperDispose).toHaveBeenCalledOnce();

		// Subsequent beforeRender ticks must not throw or touch disposed objects
		helperUpdate.mockClear();
		await expect(mounted.advance(2, 1 / 60)).resolves.toBeUndefined();
		expect(helperUpdate).not.toHaveBeenCalled();
	});

	it('removes and disposes attractorDebug GPU resources on component destroy', async () => {
		const mounted = await mountAttractorScene();
		destroyScene = mounted.destroy;

		const { mesh, normalsHelper } = findAttractorDebugObjects(mounted.scene);
		expect(mesh).toBeDefined();
		expect(normalsHelper).toBeDefined();

		const geomDispose = vi.spyOn(mesh!.geometry, 'dispose');
		const matDispose = vi.spyOn(mesh!.material as THREE.MeshBasicMaterial, 'dispose');
		const helperDispose =
			typeof (normalsHelper as { dispose?: () => void }).dispose === 'function'
				? vi.spyOn(normalsHelper as unknown as { dispose: () => void }, 'dispose')
				: vi.spyOn(normalsHelper!.geometry, 'dispose');

		mounted.destroy();
		destroyScene = undefined;

		expect(mounted.scene.children).not.toContain(mesh);
		expect(mounted.scene.children).not.toContain(normalsHelper);
		expect(geomDispose).toHaveBeenCalledOnce();
		expect(matDispose).toHaveBeenCalledOnce();
		expect(helperDispose).toHaveBeenCalledOnce();
	});

	it('applies attraction impulse to a real-WASM dynamic RigidBody while reusing the Vector3 passed to getWorldPosition', async () => {
		await RAPIER.init();
		const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
		try {
			const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0));
			world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);

			const attractorObj = new THREE.Object3D();
			attractorObj.position.set(5, 0, 0);
			attractorObj.updateWorldMatrix(true, false);

			const receivedTargets: THREE.Vector3[] = [];
			const origGetWorldPosition = attractorObj.getWorldPosition.bind(attractorObj);
			vi.spyOn(attractorObj, 'getWorldPosition').mockImplementation((target: THREE.Vector3) => {
				receivedTargets.push(target);
				return origGetWorldPosition(target);
			});

			const opts = {
				object: attractorObj,
				strength: 10,
				range: 20,
				type: 'static' as const,
				gravitationalConstant: 6.673e-11,
			};

			applyAttractorForceOnRigidBody(body, opts);
			const vxAfterFirst = body.linvel().x;
			expect(vxAfterFirst).toBeGreaterThan(0);
			expect(body.linvel().y).toBeCloseTo(0, 5);
			expect(body.linvel().z).toBeCloseTo(0, 5);

			applyAttractorForceOnRigidBody(body, opts);
			expect(body.linvel().x).toBeGreaterThan(vxAfterFirst);

			expect(receivedTargets).toHaveLength(2);
			expect(receivedTargets[0]).toBeInstanceOf(THREE.Vector3);
			expect(receivedTargets[0]).toBe(receivedTargets[1]);
		} finally {
			world.free();
		}
	});
});
