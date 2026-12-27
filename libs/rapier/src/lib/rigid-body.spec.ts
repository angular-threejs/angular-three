import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { extend, getInstanceState, NgtEuler, NgtInstanceNode, NgtQuaternion, NgtVector3 } from 'angular-three';
import * as THREE from 'three';
import { NgtrBallCollider, NgtrCuboidCollider } from './colliders';
import { NgtrInstancedRigidBodies, NgtrInstancedRigidBodyOptions } from './instanced-rigid-bodies';
import { NgtrPhysics } from './physics';
import { NgtrRigidBody } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type { NgtrRigidBodyOptions } from './types';

extend({
	Group: THREE.Group,
	Mesh: THREE.Mesh,
	InstancedMesh: THREE.InstancedMesh,
	BoxGeometry: THREE.BoxGeometry,
});

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D
					rigidBody
					#body="rigidBody"
					[position]="position()"
					[rotation]="rotation()"
					[quaternion]="quaternion()"
					[scale]="scale()"
					[userData]="userData()"
					[options]="options()"
				>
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
class ReactiveRigidBodyScene {
	position = signal<NgtVector3 | undefined>([0, 10, 0]);
	rotation = signal<NgtEuler | undefined>(undefined);
	quaternion = signal<NgtQuaternion | undefined>(undefined);
	scale = signal<NgtVector3 | undefined>([1, 1, 1]);
	userData = signal<Record<string, unknown> | undefined>({ tag: 'initial' });
	options = signal<Partial<NgtrRigidBodyOptions>>({});
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-group [position]="[10, 5, 0]">
					<ngt-object3D rigidBody #omittedPosBody="rigidBody">
						<ngt-mesh><ngt-box-geometry /></ngt-mesh>
					</ngt-object3D>
				</ngt-group>

				<ngt-object3D
					rigidBody
					#optionsPosFallback="rigidBody"
					[options]="{ position: [5, 5, 5] }"
				>
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>

				<ngt-object3D
					rigidBody
					#explicitZeroPos="rigidBody"
					[position]="[0, 0, 0]"
					[options]="{ position: [5, 5, 5] }"
				>
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PositionPrecedenceScene {
	omittedPosBody = viewChild<NgtrRigidBody>('omittedPosBody');
	optionsPosFallback = viewChild<NgtrRigidBody>('optionsPosFallback');
	explicitZeroPos = viewChild<NgtrRigidBody>('explicitZeroPos');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [position]="[0, 10, 0]" [scale]="scale()" [options]="{ colliders: false }">
					<ngt-object3D [cuboidCollider]="[0.5, 0.5, 0.5]" #cuboid="cuboidCollider" />
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ScaleUpdateScene {
	scale = signal<[number, number, number]>([1, 1, 1]);
	body = viewChild(NgtrRigidBody);
	cuboid = viewChild(NgtrCuboidCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [instancedRigidBodies]="instances" [options]="sharedOptions()" #instanced="instancedRigidBodies">
					<ngt-instanced-mesh [count]="instances.length">
						<ngt-box-geometry />
					</ngt-instanced-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrInstancedRigidBodies],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class InstancedReactiveOptionsScene {
	sharedOptions = signal<Readonly<Partial<NgtrRigidBodyOptions>>>(Object.freeze({ friction: 0.3 }));
	readonly instances: NgtrInstancedRigidBodyOptions[] = [
		{ key: 'i0', position: [0, 0, 0] },
		{ key: 'i1', position: [3, 0, 0] },
	];
	instanced = viewChild(NgtrInstancedRigidBodies);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [options]="options()">
					<ngt-object3D [cuboidCollider]="[0.5, 0.5, 0.5]" [position]="[-1, 0, 0]" #colA="cuboidCollider" />
					<ngt-object3D [ballCollider]="[0.5]" [position]="[1, 0, 0]" #colB="ballCollider" />
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider, NgtrBallCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class MultiColliderRecreationScene {
	options = signal<Partial<NgtrRigidBodyOptions>>({ colliders: false, canSleep: true });
	body = viewChild(NgtrRigidBody);
	colA = viewChild<NgtrCuboidCollider>('colA');
	colB = viewChild<NgtrBallCollider>('colB');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-group #targetParent [position]="[10, 0, 0]" />
				<ngt-box-geometry attach="none">
					<ngt-object3D
						rigidBody
						#body="rigidBody"
						[position]="[1, 2, 3]"
						[rotation]="[0, halfPi, 0]"
						[options]="{ gravityScale: 2 }"
					>
						<ngt-mesh>
							<ngt-box-geometry />
						</ngt-mesh>
					</ngt-object3D>
					<ngt-object3D
						#standaloneColliderObj
						[cuboidCollider]="[0.5, 0.5, 0.5]"
						[position]="[2, 3, 4]"
						#standaloneCollider="cuboidCollider"
					/>
				</ngt-box-geometry>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DelayedParentScene {
	readonly halfPi = Math.PI / 2;
	targetParent = viewChild<ElementRef<THREE.Group>>('targetParent');
	body = viewChild(NgtrRigidBody);
	standaloneCollider = viewChild<NgtrCuboidCollider>('standaloneCollider');
	standaloneColliderObj = viewChild<ElementRef<THREE.Object3D>>('standaloneColliderObj');
}

describe(NgtrRigidBody.name, () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	it('preserves handle, live velocity, and live position across reactive option and userData updates', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const rb = scene.body()!;
		const body = rb.rigidBody()!;
		const initialHandle = body.handle;

		for (let i = 0; i < 10; i++) {
			mounted.physics.step(1 / 60);
		}

		const fallenY = body.translation().y;
		const fallenVy = body.linvel().y;
		expect(fallenY).toBeLessThan(10);
		expect(fallenVy).toBeLessThan(0);

		scene.options.set({
			gravityScale: 2,
			linearDamping: 0.4,
			ccd: true,
			dominanceGroup: 5,
		});
		scene.userData.set({ tag: 'updated' });
		await mounted.flush();

		expect(rb.rigidBody()!.handle).toBe(initialHandle);
		expect(body.linvel().y).toBeCloseTo(fallenVy, 5);
		expect(body.translation().y).toBeCloseTo(fallenY, 5);
		expect(body.gravityScale()).toBeCloseTo(2, 5);
		expect(body.linearDamping()).toBeCloseTo(0.4, 5);
		expect(body.isCcdEnabled()).toBe(true);
		expect(body.dominanceGroup()).toBe(5);
		expect(body.userData).toEqual({ tag: 'updated' });
	});

	it('does not wake a sleeping body or snap Three.js object.position back to spawn on userData or non-waking option updates', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const rb = scene.body()!;
		const body = rb.rigidBody()!;

		// Step so the body falls away from spawn (y=10) and syncs object.position
		for (let i = 0; i < 10; i++) {
			mounted.physics.step(1 / 60);
		}
		const settledObjY = rb.objectRef.nativeElement.position.y;
		expect(settledObjY).toBeLessThan(10);

		body.sleep();
		expect(body.isSleeping()).toBe(true);

		scene.userData.set({ tag: 'still-asleep' });
		scene.options.set({ linearDamping: 0.7, ccd: true, dominanceGroup: 2 });
		await mounted.flush();

		expect(body.isSleeping()).toBe(true);
		expect(rb.objectRef.nativeElement.position.y).toBeCloseTo(settledObjY, 5);
	});

	it('moves the Rapier body and wakes a sleeping body on reactive [position], [rotation], and [quaternion] updates', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;

		// Reactive [position]
		body.sleep();
		expect(body.isSleeping()).toBe(true);
		scene.position.set([4, 2, -3]);
		await mounted.flush();

		expect(body.isSleeping()).toBe(false);
		expect(body.translation().x).toBeCloseTo(4, 4);
		expect(body.translation().y).toBeCloseTo(2, 4);
		expect(body.translation().z).toBeCloseTo(-3, 4);

		// Reactive [rotation]
		body.sleep();
		expect(body.isSleeping()).toBe(true);
		scene.rotation.set([0, Math.PI / 2, 0]);
		await mounted.flush();

		expect(body.isSleeping()).toBe(false);
		const expectedFromEuler = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
		expect(Math.abs(body.rotation().y)).toBeCloseTo(Math.abs(expectedFromEuler.y), 4);
		expect(Math.abs(body.rotation().w)).toBeCloseTo(Math.abs(expectedFromEuler.w), 4);

		// Reactive [quaternion]
		body.sleep();
		expect(body.isSleeping()).toBe(true);
		const targetQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 3);
		scene.quaternion.set([targetQuat.x, targetQuat.y, targetQuat.z, targetQuat.w]);
		await mounted.flush();

		expect(body.isSleeping()).toBe(false);
		expect(body.rotation().x).toBeCloseTo(targetQuat.x, 4);
		expect(body.rotation().w).toBeCloseTo(targetQuat.w, 4);
	});

	it('spawns at parent world position when [position] is omitted and respects [position] precedence over options.position', async () => {
		const mounted = await mountRapierScene(PositionPrecedenceScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const omitted = scene.omittedPosBody()!.rigidBody()!.translation();
		expect(omitted.x).toBeCloseTo(10, 4);
		expect(omitted.y).toBeCloseTo(5, 4);
		expect(omitted.z).toBeCloseTo(0, 4);

		const fallback = scene.optionsPosFallback()!.rigidBody()!.translation();
		expect(fallback.x).toBeCloseTo(5, 4);
		expect(fallback.y).toBeCloseTo(5, 4);
		expect(fallback.z).toBeCloseTo(5, 4);

		const explicitZero = scene.explicitZeroPos()!.rigidBody()!.translation();
		expect(explicitZero.x).toBeCloseTo(0, 4);
		expect(explicitZero.y).toBeCloseTo(0, 4);
		expect(explicitZero.z).toBeCloseTo(0, 4);
	});

	it('refreshes state.scale and child collider dimensions on reactive [scale] without teleporting a moved body', async () => {
		const mounted = await mountRapierScene(ScaleUpdateScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const rb = scene.body()!;
		const body = rb.rigidBody()!;

		for (let i = 0; i < 10; i++) {
			mounted.physics.step(1 / 60);
		}
		const fallenY = body.translation().y;
		expect(fallenY).toBeLessThan(10);

		scene.scale.set([2, 3, 4]);
		await mounted.flush();

		const state = mounted.physics.rigidBodyStates.get(body.handle)!;
		expect(state.scale.x).toBeCloseTo(2, 4);
		expect(state.scale.y).toBeCloseTo(3, 4);
		expect(state.scale.z).toBeCloseTo(4, 4);

		const he = scene.cuboid()!.collider()!.halfExtents()!;
		expect(he.x).toBeCloseTo(1, 4);
		expect(he.y).toBeCloseTo(1.5, 4);
		expect(he.z).toBeCloseTo(2, 4);

		// Must NOT have teleported back to spawn y=10
		expect(body.translation().y).toBeCloseTo(fallenY, 4);
	});

	it('preserves exact rigidBody.handle and live velocity when changing options.colliders', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const rb = scene.body()!;
		const body = rb.rigidBody()!;
		const initialHandle = body.handle;

		expect(body.numColliders()).toBe(1);
		expect(body.collider(0).shapeType()).toBe(RAPIER.ShapeType.Cuboid);

		for (let i = 0; i < 10; i++) {
			mounted.physics.step(1 / 60);
		}
		const fallenVy = body.linvel().y;
		expect(fallenVy).toBeLessThan(0);

		scene.options.set({ colliders: 'ball' });
		await mounted.flush();

		expect(rb.rigidBody()!.handle).toBe(initialHandle);
		expect(body.linvel().y).toBeCloseTo(fallenVy, 5);
		expect(body.numColliders()).toBe(1);
		expect(body.collider(0).shapeType()).toBe(RAPIER.ShapeType.Ball);

		scene.options.set({ colliders: false });
		await mounted.flush();

		expect(rb.rigidBody()!.handle).toBe(initialHandle);
		expect(body.linvel().y).toBeCloseTo(fallenVy, 5);
		expect(body.numColliders()).toBe(0);
	});

	it('unlocks body when lockRotations/lockTranslations are cleared and preserves live velocity across equal [0,0,0] tuples', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;

		// Lock rotations and translations
		scene.options.set({ lockRotations: true, lockTranslations: true });
		await mounted.flush();

		body.applyImpulse({ x: 5, y: 0, z: 0 }, true);
		body.applyTorqueImpulse({ x: 0, y: 5, z: 0 }, true);
		mounted.physics.step(1 / 60);
		expect(body.linvel().x).toBeCloseTo(0, 5);
		expect(body.angvel().y).toBeCloseTo(0, 5);

		// Clear lockRotations/lockTranslations back to undefined -> body unlocks
		scene.options.set({});
		await mounted.flush();

		body.applyImpulse({ x: 5, y: 0, z: 0 }, true);
		body.applyTorqueImpulse({ x: 0, y: 5, z: 0 }, true);
		mounted.physics.step(1 / 60);
		expect(body.linvel().x).toBeGreaterThan(0);
		expect(body.angvel().y).toBeGreaterThan(0);

		const liveVx = body.linvel().x;
		const liveWy = body.angvel().y;

		// Passing a fresh equal [0, 0, 0] tuple reference does NOT clobber live velocity
		scene.options.set({ linearVelocity: [0, 0, 0], angularVelocity: [0, 0, 0] });
		await mounted.flush();
		expect(body.linvel().x).toBeCloseTo(liveVx, 5);
		expect(body.angvel().y).toBeCloseTo(liveWy, 5);

		// Updating to a new non-zero tuple DOES apply the new velocity
		scene.options.set({ linearVelocity: [1, 2, 3], angularVelocity: [0.5, 0.25, 0.1] });
		await mounted.flush();
		expect(body.linvel().x).toBeCloseTo(1, 5);
		expect(body.linvel().y).toBeCloseTo(2, 5);
		expect(body.linvel().z).toBeCloseTo(3, 5);
		expect(body.angvel().x).toBeCloseTo(0.5, 5);
		expect(body.angvel().y).toBeCloseTo(0.25, 5);
		expect(body.angvel().z).toBeCloseTo(0.1, 5);
	});

	it('reactively updates NgtrInstancedRigidBodies collider options without mutating frozen input options', async () => {
		const mounted = await mountRapierScene(InstancedReactiveOptionsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const instanced = scene.instanced()!;

		expect(instanced.rigidBodyRefs()).toHaveLength(2);
		for (const rb of instanced.rigidBodyRefs()) {
			expect(rb.rigidBody()!.collider(0).friction()).toBeCloseTo(0.3, 5);
		}

		const nextFrozen: Readonly<Partial<NgtrRigidBodyOptions>> = Object.freeze({ friction: 0.85 });
		scene.sharedOptions.set(nextFrozen);
		await mounted.flush();

		for (const rb of instanced.rigidBodyRefs()) {
			expect(rb.rigidBody()!.collider(0).friction()).toBeCloseTo(0.85, 5);
		}
		expect(nextFrozen.colliders).toBeUndefined();
	});

	it('registers rigidBodyStates/colliderStates and syncs initial pose and options when attached lazily to an Object3D parent (CR-10)', async () => {
		const mounted = await mountRapierScene(DelayedParentScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const rb = scene.body()!;
		const body = rb.rigidBody()!;
		const collider = scene.standaloneCollider()!.collider()!;

		// Initially mounted under a non-Object3D parent: not registered yet
		expect(rb.objectRef.nativeElement.parent).toBeNull();
		expect(mounted.physics.rigidBodyStates.has(body.handle)).toBe(false);
		expect(mounted.physics.colliderStates.has(collider.handle)).toBe(false);
		expect(body.numColliders()).toBe(0);

		// Lazily attach both objects under targetParent at [10, 0, 0]
		const parentGroup = scene.targetParent()!.nativeElement;
		const bodyObj = rb.objectRef.nativeElement;
		const colliderObj = scene.standaloneColliderObj()!.nativeElement;

		parentGroup.add(bodyObj);
		parentGroup.add(colliderObj);
		parentGroup.updateWorldMatrix(true, true);
		const parentNode = parentGroup as NgtInstanceNode<THREE.Group>;
		getInstanceState(bodyObj)!.setParent(parentNode);
		getInstanceState(colliderObj)!.setParent(parentNode);
		await mounted.flush();

		// Both states now register and sync initial world pose & options
		expect(mounted.physics.rigidBodyStates.has(body.handle)).toBe(true);
		expect(mounted.physics.colliderStates.has(collider.handle)).toBe(true);

		expect(body.translation().x).toBeCloseTo(11, 4);
		expect(body.translation().y).toBeCloseTo(2, 4);
		expect(body.translation().z).toBeCloseTo(3, 4);
		const expectedQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
		expect(Math.abs(body.rotation().y)).toBeCloseTo(Math.abs(expectedQuat.y), 4);
		expect(Math.abs(body.rotation().w)).toBeCloseTo(Math.abs(expectedQuat.w), 4);
		expect(body.gravityScale()).toBeCloseTo(2, 5);

		expect(body.numColliders()).toBe(1);
		expect(mounted.physics.colliderStates.has(body.collider(0).handle)).toBe(true);

		expect(collider.translation().x).toBeCloseTo(12, 4);
		expect(collider.translation().y).toBeCloseTo(3, 4);
		expect(collider.translation().z).toBeCloseTo(4, 4);
	});

	it('recreates body and all attached colliders cleanly without invalidating replacement handles on canSleep change (CR-1)', async () => {
		const mounted = await mountRapierScene(MultiColliderRecreationScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const world = mounted.physics.worldSingleton()!.proxy;

		const oldBody = scene.body()!.rigidBody()!;
		expect(oldBody.numColliders()).toBe(2);
		expect(world.colliders.len()).toBe(2);

		scene.options.set({ colliders: false, canSleep: false });
		await mounted.flush();

		const newBody = scene.body()!.rigidBody()!;
		expect(newBody).not.toBe(oldBody);
		expect(newBody.numColliders()).toBe(2);
		expect(world.colliders.len()).toBe(2);

		for (let i = 0; i < newBody.numColliders(); i++) {
			const collider = newBody.collider(i);
			expect(world.getCollider(collider.handle)).toBe(collider);
		}
	});

	it('lets lockTranslations/lockRotations take precedence over enabledTranslations/enabledRotations and applies axis masks once unlocked (CR-4)', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;

		// Translations: lockTranslations wins over enabledTranslations
		scene.options.set({ gravityScale: 0, lockTranslations: true });
		await mounted.flush();
		scene.options.set({ gravityScale: 0, lockTranslations: true, enabledTranslations: [true, false, false] });
		await mounted.flush();

		body.applyImpulse({ x: 5, y: 0, z: 0 }, true);
		mounted.physics.step(1 / 60);
		expect(body.linvel().x).toBeCloseTo(0, 5);

		// Clearing lockTranslations while keeping enabledTranslations unlocks X only
		scene.options.set({ gravityScale: 0, lockTranslations: undefined, enabledTranslations: [true, false, false] });
		await mounted.flush();

		body.applyImpulse({ x: 1, y: 1, z: 1 }, true);
		mounted.physics.step(1 / 60);
		expect(body.linvel().x).toBeGreaterThan(0);
		expect(body.linvel().y).toBeCloseTo(0, 5);
		expect(body.linvel().z).toBeCloseTo(0, 5);

		// Rotations: lockRotations wins over enabledRotations
		scene.options.set({ gravityScale: 0, lockRotations: true });
		await mounted.flush();
		scene.options.set({ gravityScale: 0, lockRotations: true, enabledRotations: [true, false, false] });
		await mounted.flush();

		body.applyTorqueImpulse({ x: 5, y: 0, z: 0 }, true);
		mounted.physics.step(1 / 60);
		expect(body.angvel().x).toBeCloseTo(0, 5);

		// Clearing lockRotations while keeping enabledRotations unlocks X only
		scene.options.set({ gravityScale: 0, lockRotations: undefined, enabledRotations: [true, false, false] });
		await mounted.flush();

		body.applyTorqueImpulse({ x: 1, y: 1, z: 1 }, true);
		mounted.physics.step(1 / 60);
		expect(body.angvel().x).toBeGreaterThan(0);
		expect(body.angvel().y).toBeCloseTo(0, 5);
		expect(body.angvel().z).toBeCloseTo(0, 5);
	});

	it('falls back to defaults without throwing when options pass explicit undefined linearVelocity and gravityScale (CR-5)', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;

		scene.options.set({ gravityScale: 2 });
		await mounted.flush();
		for (let i = 0; i < 5; i++) {
			mounted.physics.step(1 / 60);
		}
		expect(body.gravityScale()).toBeCloseTo(2, 5);

		scene.options.set({ linearVelocity: undefined, gravityScale: undefined });
		await expect(mounted.flush()).resolves.toBeUndefined();

		expect(body.gravityScale()).toBeCloseTo(1, 5);
		const linvel = body.linvel();
		expect(Number.isFinite(linvel.x)).toBe(true);
		expect(Number.isFinite(linvel.y)).toBe(true);
		expect(Number.isFinite(linvel.z)).toBe(true);
	});

	it('does not wake a sleeping dynamic body when gravityScale changes from 1 to 2 (CR-6)', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;

		expect(body.gravityScale()).toBeCloseTo(1, 5);
		body.sleep();
		expect(body.isSleeping()).toBe(true);

		scene.options.set({ gravityScale: 2 });
		await mounted.flush();

		expect(body.isSleeping()).toBe(true);
		expect(body.gravityScale()).toBeCloseTo(2, 5);
	});

	it('clears body.userData to undefined and object.userData to {} without waking a sleeping body or snapping position (CR-8)', async () => {
		const mounted = await mountRapierScene(ReactiveRigidBodyScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const rb = scene.body()!;
		const body = rb.rigidBody()!;

		scene.userData.set({ exclude: true });
		await mounted.flush();
		expect(body.userData).toEqual({ exclude: true });
		expect(rb.objectRef.nativeElement.userData).toEqual({ exclude: true });

		for (let i = 0; i < 10; i++) {
			mounted.physics.step(1 / 60);
		}
		const settledObjY = rb.objectRef.nativeElement.position.y;
		expect(settledObjY).toBeLessThan(10);

		body.sleep();
		expect(body.isSleeping()).toBe(true);

		scene.userData.set(undefined);
		await mounted.flush();

		expect(body.userData).toBeUndefined();
		expect(rb.objectRef.nativeElement.userData).toEqual({});
		expect(body.isSleeping()).toBe(true);
		expect(rb.objectRef.nativeElement.position.y).toBeCloseTo(settledObjY, 5);
	});
});
