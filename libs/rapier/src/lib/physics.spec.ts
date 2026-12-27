import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { EventQueue, World } from '@dimforge/rapier3d-compat';
import { extend } from 'angular-three';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtrCuboidCollider } from './colliders';
import { NgtrPhysics } from './physics';
import { NgtrRigidBody } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type {
	NgtrIntersectionEnterPayload,
	NgtrIntersectionExitPayload,
	NgtrPhysicsOptions,
	NgtrRigidBodyState,
	NgtrWorldStepCallback,
} from './types';

extend({ Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

@Component({
	template: `
		<ngtr-physics [options]="physicsOptions()">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [position]="[0, 5, 0]">
					<ngt-mesh>
						<ngt-box-geometry />
					</ngt-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RealWasmPhysicsScene {
	physicsOptions = signal<Partial<NgtrPhysicsOptions>>({ paused: true, timeStep: 1 / 60 });
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="physicsOptions()">
			<ng-template />
		</ngtr-physics>
	`,
	imports: [NgtrPhysics],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class EmptyPhysicsScene {
	physicsOptions = signal<Partial<NgtrPhysicsOptions>>({ paused: true });
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true, timeStep: 1 / 60 }">
			<ng-template>
				<ngt-object3D rigidBody="dynamic" [position]="[0, 0, 0]" [options]="{ colliders: false, gravityScale: 0 }">
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[options]="{ sensor: true }"
						(intersectionEnter)="onSensorBEnter($event)"
						(intersectionExit)="onSensorBExit($event)"
						#sensorB="cuboidCollider"
					/>
				</ngt-object3D>
				@if (showSensorA()) {
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[position]="[0, 0, 0]"
						[options]="{ sensor: true }"
						(intersectionEnter)="onSensorAEnter($event)"
						(intersectionExit)="onSensorAExit($event)"
						#sensorA="cuboidCollider"
					/>
				}
				@if (showUnrelated()) {
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[position]="[100, 100, 100]"
						[options]="{ sensor: true }"
						(intersectionEnter)="onUnrelatedEnter($event)"
						(intersectionExit)="onUnrelatedExit($event)"
						#unrelated="cuboidCollider"
					/>
				}
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class SensorSlotReuseScene {
	showSensorA = signal(true);
	showUnrelated = signal(false);

	onSensorAEnter = vi.fn<(payload: NgtrIntersectionEnterPayload) => void>();
	onSensorAExit = vi.fn<(payload: NgtrIntersectionExitPayload) => void>();
	onSensorBEnter = vi.fn<(payload: NgtrIntersectionEnterPayload) => void>();
	onSensorBExit = vi.fn<(payload: NgtrIntersectionExitPayload) => void>();
	onUnrelatedEnter = vi.fn<(payload: NgtrIntersectionEnterPayload) => void>();
	onUnrelatedExit = vi.fn<(payload: NgtrIntersectionExitPayload) => void>();

	sensorA = viewChild<NgtrCuboidCollider>('sensorA');
	sensorB = viewChild<NgtrCuboidCollider>('sensorB');
	unrelated = viewChild<NgtrCuboidCollider>('unrelated');
}

type StepWorld = {
	timestep: number;
	step: ReturnType<typeof vi.fn>;
	forEachActiveRigidBody: ReturnType<typeof vi.fn>;
};

function createPhysicsStepHarness(timeStep: number | 'vary', paused = false) {
	const world: StepWorld = {
		timestep: 0,
		step: vi.fn(),
		forEachActiveRigidBody: vi.fn(),
	};
	const eventQueue = {
		drainCollisionEvents: vi.fn(),
		drainContactForceEvents: vi.fn(),
	};
	const physics = {
		worldSingleton: () => ({ proxy: world }),
		eventQueue: () => eventQueue,
		timeStep: () => timeStep,
		interpolate: () => false,
		paused: () => paused,
		beforeStepCallbacks: new Set<NgtrWorldStepCallback>(),
		afterStepCallbacks: new Set<NgtrWorldStepCallback>(),
		filterContactPairCallbacks: new Set(),
		filterIntersectionPairCallbacks: new Set(),
		rigidBodyStates: new Map(),
		colliderStates: new Map(),
		rigidBodyEvents: new Map(),
		colliderEvents: new Map(),
		store: { snapshot: { invalidate: vi.fn() } },
		steppingState: { accumulator: 0, previousState: {} },
	} as unknown as NgtrPhysics;

	const internalStep = Reflect.get(NgtrPhysics.prototype, 'internalStep') as (
		this: NgtrPhysics,
		delta: number,
	) => void;

	return { eventQueue, internalStep, physics, world };
}

describe(NgtrPhysics.name, () => {
	it.each([true, false])('applies minIslandSize only when Rapier exposes it (%s)', (supportsMinIslandSize) => {
		const integrationParameters = supportsMinIslandSize ? { minIslandSize: 128 } : {};
		const minIslandSize = vi.fn(() => 64);
		const physics = {
			worldSingleton: () => ({ proxy: { integrationParameters } }),
			vGravity: () => ({ x: 0, y: -9.81, z: 0 }),
			numSolverIterations: () => 4,
			numInternalPgsIterations: () => 1,
			allowedLinearError: () => 0.001,
			minIslandSize,
			maxCcdSubsteps: () => 1,
			predictionDistance: () => 0.002,
			contactNaturalFrequency: () => 30,
			lengthUnit: () => 1,
		};

		const updateWorld = Reflect.get(NgtrPhysics.prototype, 'updateWorldEffect') as (this: typeof physics) => void;
		updateWorld.call(physics);

		if (supportsMinIslandSize) expect(integrationParameters).toHaveProperty('minIslandSize', 64);
		else expect(integrationParameters).not.toHaveProperty('minIslandSize');
	});

	it('manual stepping advances while paused and ignores invalid deltas', () => {
		const internalStep = vi.fn();
		const physics = { internalStep } as unknown as NgtrPhysics;

		NgtrPhysics.prototype.step.call(physics, 1 / 60);
		NgtrPhysics.prototype.step.call(physics, 0);
		NgtrPhysics.prototype.step.call(physics, Number.NaN);

		expect(internalStep).toHaveBeenCalledOnce();
		expect(internalStep).toHaveBeenCalledWith(1 / 60);
	});

	it('automatic stepping alone respects the paused option', () => {
		const step = vi.fn();
		const automaticStep = Reflect.get(NgtrPhysics.prototype, 'automaticStep') as (
			this: { paused: () => boolean; step: (delta: number) => void },
			delta: number,
		) => void;
		const physics = { paused: () => true, step };

		automaticStep.call(physics, 1 / 60);
		expect(step).not.toHaveBeenCalled();

		physics.paused = () => false;
		automaticStep.call(physics, 1 / 60);
		expect(step).toHaveBeenCalledWith(1 / 60);
	});

	it('sets and supplies the current fixed timestep before pre-step callbacks run', () => {
		const fixedTimeStep = 1 / 60;
		const { internalStep, physics, world } = createPhysicsStepHarness(fixedTimeStep);
		const observedTimesteps: number[] = [];
		const observedDeltas: number[] = [];

		const legacyCallback: NgtrWorldStepCallback = (callbackWorld) => {
			observedTimesteps.push(callbackWorld.timestep);
		};
		const callbackWithDelta: NgtrWorldStepCallback = (callbackWorld, delta) => {
			observedTimesteps.push(callbackWorld.timestep);
			observedDeltas.push(delta!);
		};
		physics.beforeStepCallbacks.add(legacyCallback);
		physics.beforeStepCallbacks.add(callbackWithDelta);

		internalStep.call(physics, fixedTimeStep * 2);

		expect(observedTimesteps).toEqual([fixedTimeStep, fixedTimeStep, fixedTimeStep, fixedTimeStep]);
		expect(observedDeltas).toEqual([fixedTimeStep, fixedTimeStep]);
		expect(world.step).toHaveBeenCalledTimes(2);
	});

	it('manually advances a paused variable-timestep world by the exact requested delta', () => {
		const delta = 0.125;
		const { eventQueue, internalStep, physics, world } = createPhysicsStepHarness('vary', true);
		const beforeStep = vi.fn();
		const afterStep = vi.fn();
		physics.beforeStepCallbacks.add(beforeStep);
		physics.afterStepCallbacks.add(afterStep);
		Reflect.set(physics, 'internalStep', internalStep.bind(physics));

		NgtrPhysics.prototype.step.call(physics, delta);

		expect(world.timestep).toBe(delta);
		expect(beforeStep).toHaveBeenCalledWith(world, delta);
		expect(world.step).toHaveBeenCalledWith(eventQueue, undefined);
		expect(afterStep).toHaveBeenCalledWith(world, delta);
	});

	describe('real-WASM H6 runtime safety and disposal', () => {
		let destroyScene: (() => void) | undefined;

		afterEach(() => {
			destroyScene?.();
			destroyScene = undefined;
			vi.restoreAllMocks();
		});

		it('manually steps a paused real-WASM world and moves a dynamic rigid body under gravity', async () => {
			const mounted = await mountRapierScene(RealWasmPhysicsScene);
			destroyScene = mounted.destroy;

			const body = mounted.sceneGraphComponentRef.instance.body()?.rigidBody();
			expect(body).toBeTruthy();

			const initialY = body!.translation().y;
			expect(initialY).toBeCloseTo(5, 3);

			for (let i = 0; i < 10; i++) {
				mounted.physics.step(1 / 60);
			}

			expect(body!.translation().y).toBeLessThan(initialY);
			expect(body!.linvel().y).toBeLessThan(0);
		});

		it('does not allocate a WASM World or EventQueue when destroyed before world access', async () => {
			const worldFreeSpy = vi.spyOn(World.prototype, 'free');
			const eventQueueFreeSpy = vi.spyOn(EventQueue.prototype, 'free');
			const mounted = await mountRapierScene(EmptyPhysicsScene, { waitForRapier: false });
			destroyScene = mounted.destroy;

			// Wait for the dynamic import + rapier.init() microtasks to set rapierConstruct without flushing updateWorldEffect
			const deadline = Date.now() + 5000;
			while (!mounted.physics.rapier()) {
				if (Date.now() > deadline) throw new Error('Timed out waiting for rapier');
				await new Promise((resolve) => setTimeout(resolve, 5));
			}

			const worldSingleton = mounted.physics.worldSingleton()!;
			expect(worldSingleton).toBeTruthy();
			expect(worldSingleton.peek()).toBeUndefined();

			mounted.destroy();
			destroyScene = undefined;

			expect(worldSingleton.peek()).toBeUndefined();
			expect(worldFreeSpy).not.toHaveBeenCalled();
			expect(eventQueueFreeSpy).not.toHaveBeenCalled();
		});

		it('does not allocate EventQueue on an unstepped mounted physics world', async () => {
			const eventQueueFreeSpy = vi.spyOn(EventQueue.prototype, 'free');

			const unstepped = await mountRapierScene(EmptyPhysicsScene);
			destroyScene = unstepped.destroy;
			const unsteppedWorldSingleton = unstepped.physics.worldSingleton()!;

			unstepped.destroy();
			destroyScene = undefined;

			expect(eventQueueFreeSpy).not.toHaveBeenCalled();
			expect(unsteppedWorldSingleton.peek()).toBeUndefined();
		});

		it('frees both EventQueue and World cleanly when destroying a stepped physics world', async () => {
			const eventQueueFreeSpy = vi.spyOn(EventQueue.prototype, 'free');

			const stepped = await mountRapierScene(EmptyPhysicsScene);
			destroyScene = stepped.destroy;
			stepped.physics.step(1 / 60);

			const worldSingleton = stepped.physics.worldSingleton()!;
			const worldInstance = worldSingleton.peek();
			expect(worldInstance).toBeDefined();
			const worldFreeSpy = vi.spyOn(worldInstance!, 'free');

			stepped.destroy();
			destroyScene = undefined;

			expect(eventQueueFreeSpy).toHaveBeenCalledOnce();
			expect(worldFreeSpy).toHaveBeenCalledOnce();
			expect(worldSingleton.peek()).toBeUndefined();
		});

		it.each([0, -1 / 60, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
			'returns immediately without hanging or stepping when timeStep is invalid (%s)',
			async (invalidTimeStep) => {
				const mounted = await mountRapierScene(RealWasmPhysicsScene);
				destroyScene = mounted.destroy;

				const scene = mounted.sceneGraphComponentRef.instance;
				scene.physicsOptions.set({ paused: true, timeStep: invalidTimeStep });
				await mounted.flush();

				const body = scene.body()!.rigidBody()!;
				const initialY = body.translation().y;

				mounted.physics.step(1 / 60);

				expect(body.translation().y).toBeCloseTo(initialY, 5);
				expect(body.linvel().y).toBe(0);
			},
		);

		it('ignores stale/nullish rigidBody handles with sleep/wake listeners without throwing', async () => {
			const mounted = await mountRapierScene(EmptyPhysicsScene);
			destroyScene = mounted.destroy;

			const staleHandle = 999999;
			const onSleep = vi.fn();
			const onWake = vi.fn();

			mounted.physics.rigidBodyStates.set(staleHandle, {
				object: new THREE.Object3D(),
				invertedWorldMatrix: new THREE.Matrix4(),
				scale: new THREE.Vector3(1, 1, 1),
				isSleeping: false,
				meshType: 'mesh',
				setMatrix: vi.fn(),
				getMatrix: vi.fn(),
			} as unknown as NgtrRigidBodyState);
			mounted.physics.rigidBodyEvents.set(staleHandle, { onSleep, onWake });

			expect(() => mounted.physics.step(1 / 60)).not.toThrow();
			expect(onSleep).not.toHaveBeenCalled();
			expect(onWake).not.toHaveBeenCalled();
		});

		it('returns undefined from getSourceFromColliderHandle for nullish collider handles without throwing', async () => {
			const mounted = await mountRapierScene(EmptyPhysicsScene);
			destroyScene = mounted.destroy;

			const getSource = Reflect.get(NgtrPhysics.prototype, 'getSourceFromColliderHandle') as (
				this: NgtrPhysics,
				handle: number,
			) => unknown;

			expect(() => getSource.call(mounted.physics, 999999)).not.toThrow();
			expect(getSource.call(mounted.physics, 999999)).toBeUndefined();
		});

		it('does not route a removed sensor exit event to a new collider that reuses its freed arena slot (CR-2)', async () => {
			const mounted = await mountRapierScene(SensorSlotReuseScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			const sensorAHandle = scene.sensorA()!.collider()!.handle;

			// Step 1: intersecting sensors emit enter callbacks
			mounted.physics.step(1 / 60);
			expect(scene.onSensorAEnter).toHaveBeenCalledOnce();
			expect(scene.onSensorBEnter).toHaveBeenCalledOnce();

			// Remove sensor A and immediately create a new unrelated collider far away before the next step
			scene.showSensorA.set(false);
			await mounted.flush();
			scene.showUnrelated.set(true);
			await mounted.flush();

			const unrelatedCollider = scene.unrelated()!.collider()!;
			const world = mounted.physics.worldSingleton()!.proxy;
			expect(unrelatedCollider).toBeTruthy();
			expect(unrelatedCollider.handle).not.toBe(sensorAHandle);
			// Confirm Rapier WASM reused sensor A's freed arena slot for the new collider
			expect(world.getCollider(sensorAHandle)?.handle).toBe(unrelatedCollider.handle);

			// Direct lookup by stale handle must return undefined (not the replacement collider)
			const getSource = Reflect.get(NgtrPhysics.prototype, 'getSourceFromColliderHandle') as (
				this: NgtrPhysics,
				handle: number,
			) => unknown;
			expect(getSource.call(mounted.physics, sensorAHandle)).toBeUndefined();

			// Step 2: Rapier drains the stopped event for the old handle; neither sensor B nor the new collider should receive a misdirected exit callback
			mounted.physics.step(1 / 60);
			expect(scene.onSensorBExit).not.toHaveBeenCalled();
			expect(scene.onUnrelatedEnter).not.toHaveBeenCalled();
			expect(scene.onUnrelatedExit).not.toHaveBeenCalled();
		});
	});
});
