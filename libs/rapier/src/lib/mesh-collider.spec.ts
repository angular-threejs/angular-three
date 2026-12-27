import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { extend } from 'angular-three';
import * as THREE from 'three';
import { NgtrInstancedRigidBodies, NgtrInstancedRigidBodyOptions } from './instanced-rigid-bodies';
import { NgtrMeshCollider } from './mesh-collider';
import { NgtrPhysics } from './physics';
import { NgtrRigidBody, rigidBodyDefaultOptions } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type { NgtrRigidBodyAutoCollider, NgtrRigidBodyOptions } from './types';

extend({
	Mesh: THREE.Mesh,
	InstancedMesh: THREE.InstancedMesh,
	BoxGeometry: THREE.BoxGeometry,
	SphereGeometry: THREE.SphereGeometry,
	Group: THREE.Group,
});

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [options]="rigidBodyOptions()">
					<ngt-object3D [meshCollider]="meshColliderType()" [userData]="{ custom: true }">
						<ngt-mesh>
							<ngt-box-geometry />
						</ngt-mesh>
					</ngt-object3D>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrMeshCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class SingleMeshColliderScene {
	rigidBodyOptions = signal<Readonly<Partial<NgtrRigidBodyOptions>>>(Object.freeze({}));
	meshColliderType = signal<NgtrRigidBodyAutoCollider>('trimesh');
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody">
					<ngt-object3D [meshCollider]="'cuboid'">
						<ngt-mesh>
							<ngt-box-geometry />
						</ngt-mesh>
						<ngt-object3D [meshCollider]="'ball'">
							<ngt-mesh [position]="[3, 0, 0]">
								<ngt-sphere-geometry [args]="[0.5]" />
							</ngt-mesh>
						</ngt-object3D>
					</ngt-object3D>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrMeshCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class NestedMeshColliderScene {
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [options]="{ colliders: false }">
					<ngt-object3D [meshCollider]="false">
						<ngt-mesh>
							<ngt-box-geometry />
						</ngt-mesh>
					</ngt-object3D>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrMeshCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DisabledMeshColliderScene {
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [options]="frozenBodyOptions">
					@if (showMeshCollider()) {
						<ngt-object3D [meshCollider]="'trimesh'">
							<ngt-mesh>
								<ngt-box-geometry />
							</ngt-mesh>
						</ngt-object3D>
					}
				</ngt-object3D>

				<ngt-object3D
					[instancedRigidBodies]="instances"
					[options]="frozenOptions"
					#instanced="instancedRigidBodies"
				>
					@if (showInstancedMesh()) {
						<ngt-instanced-mesh [count]="instances.length">
							<ngt-box-geometry />
						</ngt-instanced-mesh>
					}
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrMeshCollider, NgtrInstancedRigidBodies],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class FrozenInstancedOptionsScene {
	readonly frozenBodyOptions: Readonly<Partial<NgtrRigidBodyOptions>> = Object.freeze({ friction: 0.55 });
	readonly frozenOptions: Readonly<Partial<NgtrRigidBodyOptions>> = Object.freeze({ friction: 0.65 });
	readonly instances: NgtrInstancedRigidBodyOptions[] = [
		Object.freeze({
			key: 'a',
			position: [0, 0, 0] as [number, number, number],
			options: Object.freeze({ ...rigidBodyDefaultOptions }),
		}),
		Object.freeze({
			key: 'b',
			position: [2, 0, 0] as [number, number, number],
			options: Object.freeze({ ...rigidBodyDefaultOptions }),
		}),
	];
	showMeshCollider = signal(false);
	showInstancedMesh = signal(false);
	body = viewChild(NgtrRigidBody);
	instanced = viewChild(NgtrInstancedRigidBodies);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [scale]="bodyScale()">
					<ngt-mesh [geometry]="offCenterBox" [rotation]="[0, 0, halfPi]" />
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RotatedOffCenterAutoColliderScene {
	readonly halfPi = Math.PI / 2;
	readonly offCenterBox = new THREE.BoxGeometry(1, 1, 1).translate(1, 0, 0);
	bodyScale = signal<[number, number, number]>([1, 1, 1]);
	body = viewChild(NgtrRigidBody);
}

describe(NgtrMeshCollider.name, () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	it('creates exactly 1 trimesh collider without parent auto-collider duplication even when [userData] is bound', async () => {
		const mounted = await mountRapierScene(SingleMeshColliderScene);
		destroyScene = mounted.destroy;

		const body = mounted.sceneGraphComponentRef.instance.body()!.rigidBody()!;
		expect(body.numColliders()).toBe(1);
		expect(body.collider(0).shapeType()).toBe(RAPIER.ShapeType.TriMesh);
	});

	it('isolates nested NgtrMeshCollider hierarchies so each mesh generates only its nearest collider shape', async () => {
		const mounted = await mountRapierScene(NestedMeshColliderScene);
		destroyScene = mounted.destroy;

		const body = mounted.sceneGraphComponentRef.instance.body()!.rigidBody()!;
		expect(body.numColliders()).toBe(2);

		const shapeTypes = [body.collider(0).shapeType(), body.collider(1).shapeType()].sort();
		expect(shapeTypes).toEqual([RAPIER.ShapeType.Ball, RAPIER.ShapeType.Cuboid].sort());
	});

	it('produces 0 colliders when [meshCollider]="false" instead of falling back to cuboid', async () => {
		const mounted = await mountRapierScene(DisabledMeshColliderScene);
		destroyScene = mounted.destroy;

		const body = mounted.sceneGraphComponentRef.instance.body()!.rigidBody()!;
		expect(body.numColliders()).toBe(0);
	});

	it('never mutates frozen input options or resolved directive options() before and after collider generation on NgtrRigidBody, NgtrMeshCollider, and NgtrInstancedRigidBodies', async () => {
		const mounted = await mountRapierScene(FrozenInstancedOptionsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const rigidBody = scene.body()!;
		const instanced = scene.instanced()!;

		// BEFORE collider generation
		expect(rigidBody.rigidBody()!.numColliders()).toBe(0);
		expect(instanced.rigidBodyRefs()).toHaveLength(0);

		const rigidBodyOptionsBefore = rigidBody.options();
		const rigidBodySnapshotBefore = { ...rigidBodyOptionsBefore };
		const instancedOptionsBefore = instanced.options();
		const instancedSnapshotBefore = { ...instancedOptionsBefore };

		expect(rigidBodyOptionsBefore.colliders).toBeUndefined();
		expect(instancedOptionsBefore.colliders).toBeUndefined();

		// Trigger collider generation for both NgtrMeshCollider and NgtrInstancedRigidBodies
		scene.showMeshCollider.set(true);
		scene.showInstancedMesh.set(true);
		await mounted.flush();

		// AFTER collider generation
		expect(rigidBody.rigidBody()!.numColliders()).toBe(1);
		expect(rigidBody.rigidBody()!.collider(0).shapeType()).toBe(RAPIER.ShapeType.TriMesh);
		expect(instanced.rigidBodyRefs()).toHaveLength(2);
		for (const rb of instanced.rigidBodyRefs()) {
			expect(rb.rigidBody()!.numColliders()).toBe(1);
			expect(rb.options().colliders).toBeUndefined();
		}

		// Resolved directive options() objects must never have been mutated in place
		expect(rigidBodyOptionsBefore.colliders).toBeUndefined();
		expect(rigidBody.options().colliders).toBeUndefined();
		expect(rigidBodyOptionsBefore).toEqual(rigidBodySnapshotBefore);

		expect(instancedOptionsBefore.colliders).toBeUndefined();
		expect(instanced.options().colliders).toBeUndefined();
		expect(instancedOptionsBefore).toEqual(instancedSnapshotBefore);

		// Caller's frozen inputs remain untouched
		expect(scene.frozenBodyOptions.colliders).toBeUndefined();
		expect(scene.frozenOptions.colliders).toBeUndefined();
	});

	it('places rotated off-center auto-colliders at the rotated offset and does not double-apply parent scale', async () => {
		const mounted = await mountRapierScene(RotatedOffCenterAutoColliderScene);
		destroyScene = mounted.destroy;

		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;
		expect(body.numColliders()).toBe(1);

		const collider = body.collider(0);
		const pos1 = collider.translationWrtParent()!;
		expect(pos1.x).toBeCloseTo(0, 4);
		expect(pos1.y).toBeCloseTo(1, 4);
		expect(pos1.z).toBeCloseTo(0, 4);

		const halfExtents1 = collider.halfExtents()!;
		expect(halfExtents1.x).toBeCloseTo(0.5, 4);
		expect(halfExtents1.y).toBeCloseTo(0.5, 4);
		expect(halfExtents1.z).toBeCloseTo(0.5, 4);

		// Scale parent rigidBody by [2, 2, 2]: offset & halfExtents should scale by 2x (NOT 4x!)
		scene.bodyScale.set([2, 2, 2]);
		await mounted.flush();

		const scaledCollider = body.collider(0);
		const pos2 = scaledCollider.translationWrtParent()!;
		expect(pos2.x).toBeCloseTo(0, 4);
		expect(pos2.y).toBeCloseTo(2, 4);
		expect(pos2.z).toBeCloseTo(0, 4);

		const halfExtents2 = scaledCollider.halfExtents()!;
		expect(halfExtents2.x).toBeCloseTo(1, 4);
		expect(halfExtents2.y).toBeCloseTo(1, 4);
		expect(halfExtents2.z).toBeCloseTo(1, 4);
	});
});
