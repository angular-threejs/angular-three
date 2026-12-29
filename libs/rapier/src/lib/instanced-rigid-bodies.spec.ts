import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';
import { extend, NgtArgs } from 'angular-three';
import * as THREE from 'three';
import { NgtrBallCollider } from './colliders';
import {
	NgtrInstancedColliders,
	NgtrInstancedRigidBodies,
	NgtrInstancedRigidBodyOptions,
} from './instanced-rigid-bodies';
import { NgtrPhysics } from './physics';
import { mountRapierScene } from './test-utils';

extend({ InstancedMesh: THREE.InstancedMesh, Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [instancedRigidBodies]="instances" [options]="{ colliders: false }">
					<ngt-instanced-mesh *args="[undefined, undefined, instances.length]">
						<ngt-box-geometry />
					</ngt-instanced-mesh>
					<ng-template instancedColliders let-instance let-index="index">
						<ngt-object3D [ballCollider]="[0.5]" [name]="'custom-' + instance.key + '-' + index" />
					</ng-template>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrInstancedRigidBodies, NgtrInstancedColliders, NgtrBallCollider, NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomInstancedCollidersScene {
	instances: NgtrInstancedRigidBodyOptions[] = [
		{ key: 'alpha', position: [0, 0, 0] },
		{ key: 2, position: [3, 0, 0] },
		{ key: 'gamma', position: [6, 0, 0] },
	];

	instanced = viewChild(NgtrInstancedRigidBodies);
	ballColliders = viewChildren(NgtrBallCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [instancedRigidBodies]="instances" [options]="{ colliders: 'cuboid' }">
					<ngt-instanced-mesh *args="[undefined, undefined, instances.length]">
						<ngt-box-geometry />
					</ngt-instanced-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrInstancedRigidBodies, NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PerInstanceOptionsScene {
	instances: NgtrInstancedRigidBodyOptions[] = [
		{ key: 'with-auto', position: [0, 0, 0], options: { friction: 0.9 } },
		{ key: 'no-auto', position: [5, 0, 0], options: { colliders: false } },
	];

	instanced = viewChild(NgtrInstancedRigidBodies);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [instancedRigidBodies]="instances" [options]="{ colliders: 'cuboid' }">
					<ngt-instanced-mesh *args="[undefined, undefined, instances.length]">
						<ngt-box-geometry />
					</ngt-instanced-mesh>
					<ng-template instancedColliders>
						<ngt-object3D [ballCollider]="[0.25]">
							<ngt-mesh>
								<ngt-box-geometry />
							</ngt-mesh>
						</ngt-object3D>
					</ng-template>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrInstancedRigidBodies, NgtrInstancedColliders, NgtrBallCollider, NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class InstanceWrapperTraversalScene {
	instances: NgtrInstancedRigidBodyOptions[] = [
		{ key: 'row-0', position: [0, 0, 0] },
		{ key: 'row-1', position: [3, 0, 0] },
		{ key: 'row-2', position: [6, 0, 0] },
	];

	instanced = viewChild(NgtrInstancedRigidBodies);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D
					[instancedRigidBodies]="instances"
					[visible]="false"
					[options]="{ colliders: 'cuboid', includeInvisible: includeInvisible() }"
				>
					<ngt-instanced-mesh *args="[undefined, undefined, instances.length]">
						<ngt-box-geometry />
					</ngt-instanced-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrInstancedRigidBodies, NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class InvisibleHostScene {
	includeInvisible = signal(false);
	instances: NgtrInstancedRigidBodyOptions[] = [
		{ key: 'hidden-0', position: [0, 0, 0] },
		{ key: 'hidden-1', position: [3, 0, 0] },
	];

	instanced = viewChild(NgtrInstancedRigidBodies);
}

describe(NgtrInstancedRigidBodies.name, () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	it('attaches per-instance custom colliders via instancedColliders with raw user keys in template context', async () => {
		const mounted = await mountRapierScene(CustomInstancedCollidersScene);
		destroyScene = mounted.destroy;
		await mounted.flush();

		const instanced = mounted.sceneGraphComponentRef.instance.instanced()!;
		const rigidBodies = instanced.rigidBodyRefs().map((ref) => ref.rigidBody());
		expect(rigidBodies).toHaveLength(3);

		const bodyHandles = rigidBodies.map((body) => {
			expect(body).toBeTruthy();
			return body!.handle;
		});
		expect(new Set(bodyHandles).size).toBe(3);

		const ballColliders = mounted.sceneGraphComponentRef.instance.ballColliders();
		expect(ballColliders).toHaveLength(3);

		const expectedNames = ['custom-alpha-0', 'custom-2-1', 'custom-gamma-2'];
		const parentHandles: number[] = [];

		ballColliders.forEach((ballCollider, index) => {
			const collider = ballCollider.collider();
			expect(collider).toBeTruthy();

			const parentHandle = collider!.parent()?.handle;
			expect(parentHandle).toBe(bodyHandles[index]);
			parentHandles.push(parentHandle!);

			expect(rigidBodies[index]!.numColliders()).toBe(1);
			expect(rigidBodies[index]!.collider(0).handle).toBe(collider!.handle);

			const colliderState = mounted.physics.colliderStates.get(collider!.handle);
			expect(colliderState?.object.name).toBe(expectedNames[index]);
		});

		expect(new Set(parentHandles).size).toBe(3);
	});

	it('supports Partial<NgtrRigidBodyOptions> and per-instance colliders: false suppression', async () => {
		const mounted = await mountRapierScene(PerInstanceOptionsScene);
		destroyScene = mounted.destroy;
		await mounted.flush();

		const instanced = mounted.sceneGraphComponentRef.instance.instanced()!;
		const rigidBodies = instanced.rigidBodyRefs().map((ref) => ref.rigidBody());
		expect(rigidBodies).toHaveLength(2);

		const withAuto = rigidBodies[0]!;
		const noAuto = rigidBodies[1]!;
		expect(withAuto).toBeTruthy();
		expect(noAuto).toBeTruthy();

		expect(withAuto.numColliders()).toBe(1);
		expect(withAuto.collider(0).friction()).toBeCloseTo(0.9, 5);
		expect(noAuto.numColliders()).toBe(0);
	});

	it('traverses only #instanceWrapper for childColliderOptions to avoid N^2 auto-colliders across rows', async () => {
		const mounted = await mountRapierScene(InstanceWrapperTraversalScene);
		destroyScene = mounted.destroy;
		await mounted.flush();

		const instanced = mounted.sceneGraphComponentRef.instance.instanced()!;
		const rigidBodies = instanced.rigidBodyRefs().map((ref) => ref.rigidBody());
		expect(rigidBodies).toHaveLength(3);

		// only the single InstancedMesh inside #instanceWrapper should produce an auto-collider entry
		const childColliderOptions = (
			instanced as unknown as { childColliderOptions: () => Array<{ shape: string }> }
		).childColliderOptions();
		expect(childColliderOptions).toHaveLength(1);
		expect(childColliderOptions[0].shape).toBe('cuboid');

		for (const body of rigidBodies) {
			expect(body).toBeTruthy();
			expect(body!.numColliders()).toBeLessThan(4);
		}
	});

	it('respects host visibility with includeInvisible: false and true when generating auto-colliders', async () => {
		const mounted = await mountRapierScene(InvisibleHostScene);
		destroyScene = mounted.destroy;
		await mounted.flush();

		const scene = mounted.sceneGraphComponentRef.instance;
		const instanced = scene.instanced()!;
		expect(instanced.rigidBodyRefs()).toHaveLength(2);
		for (const ref of instanced.rigidBodyRefs()) {
			expect(ref.rigidBody()!.numColliders()).toBe(0);
		}

		scene.includeInvisible.set(true);
		await mounted.flush();

		for (const ref of instanced.rigidBodyRefs()) {
			expect(ref.rigidBody()!.numColliders()).toBe(1);
		}
	});
});
