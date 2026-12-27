import {
	ChangeDetectionStrategy,
	Component,
	createEnvironmentInjector,
	CUSTOM_ELEMENTS_SCHEMA,
	EnvironmentInjector,
	inject,
	Injector,
	input,
	signal,
	viewChild,
} from '@angular/core';
import type { RigidBody } from '@dimforge/rapier3d-compat';
import { extend } from 'angular-three';
import * as THREE from 'three';
import { vi } from 'vitest';
import { prismaticJoint, revoluteJoint } from './joints';
import { NgtrPhysics } from './physics';
import { NgtrRigidBody } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type { NgtrRigidBodyOptions } from './types';

extend({ Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

@Component({
	selector: 'test-revolute-joint-holder',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RevoluteJointHolder {
	bodyA = input.required<RigidBody | null>();
	bodyB = input.required<RigidBody | null>();

	readonly joint = revoluteJoint(
		() => this.bodyA(),
		() => this.bodyB(),
		{
			data: {
				body1Anchor: [0, 0, 0],
				body2Anchor: [0, 1, 0],
				axis: [0, 1, 0],
				limits: [-Math.PI / 4, Math.PI / 4],
			},
		},
	);
}

@Component({
	selector: 'test-revolute-factory-holder',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RevoluteFactoryJointHolder {
	bodyA = input.required<RigidBody | null>();
	bodyB = input.required<RigidBody | null>();

	readonly dataFn = vi.fn(() => ({
		body1Anchor: [0, 0, 0] as [number, number, number],
		body2Anchor: [0, 1, 0] as [number, number, number],
		axis: [0, 1, 0] as [number, number, number],
		limits: [-Math.PI / 4, Math.PI / 4] as [number, number],
	}));

	readonly joint = revoluteJoint(
		() => this.bodyA(),
		() => this.bodyB(),
		{ data: this.dataFn },
	);
}

@Component({
	selector: 'test-prismatic-joint-holder',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PrismaticJointHolder {
	bodyA = input.required<RigidBody | null>();
	bodyB = input.required<RigidBody | null>();

	readonly joint = prismaticJoint(
		() => this.bodyA(),
		() => this.bodyB(),
		{
			data: {
				body1Anchor: [0, 0, 0],
				body2Anchor: [2, 0, 0],
				axis: [1, 0, 0],
				limits: [-1, 2],
			},
		},
	);
}

@Component({
	selector: 'test-physics-injector-probe',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PhysicsInjectorProbe {
	readonly injector = inject(Injector);
	readonly envInjector = inject(EnvironmentInjector);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" #bodyA="rigidBody" [position]="[0, 0, 0]">
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>
				<ngt-object3D rigidBody="dynamic" #bodyB="rigidBody" [position]="[0, 1, 0]">
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>

				@if (showRevolute()) {
					<test-revolute-joint-holder
						#revoluteHolder
						[bodyA]="bodyA.rigidBody()"
						[bodyB]="bodyB.rigidBody()"
					/>
				}

				@if (showFactory()) {
					<test-revolute-factory-holder
						#factoryHolder
						[bodyA]="bodyA.rigidBody()"
						[bodyB]="bodyB.rigidBody()"
					/>
				}

				@if (showPrismatic()) {
					<test-prismatic-joint-holder
						#prismaticHolder
						[bodyA]="bodyA.rigidBody()"
						[bodyB]="bodyB.rigidBody()"
					/>
				}

				<test-physics-injector-probe #probe />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [
		NgtrPhysics,
		NgtrRigidBody,
		RevoluteJointHolder,
		RevoluteFactoryJointHolder,
		PrismaticJointHolder,
		PhysicsInjectorProbe,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class JointsScene {
	showRevolute = signal(true);
	showFactory = signal(true);
	showPrismatic = signal(true);

	bodyA = viewChild<NgtrRigidBody>('bodyA');
	bodyB = viewChild<NgtrRigidBody>('bodyB');
	revoluteHolder = viewChild<RevoluteJointHolder>('revoluteHolder');
	factoryHolder = viewChild<RevoluteFactoryJointHolder>('factoryHolder');
	prismaticHolder = viewChild<PrismaticJointHolder>('prismaticHolder');
	probe = viewChild<PhysicsInjectorProbe>('probe');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" #bodyA="rigidBody" [position]="[0, 0, 0]">
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>
				<ngt-object3D rigidBody="dynamic" #bodyB="rigidBody" [position]="[0, 1, 0]" [options]="bodyBOptions()">
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>

				<test-revolute-joint-holder #revoluteHolder [bodyA]="bodyA.rigidBody()" [bodyB]="bodyB.rigidBody()" />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, RevoluteJointHolder],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class JointRecreationScene {
	bodyBOptions = signal<Partial<NgtrRigidBodyOptions>>({ canSleep: true });
	bodyA = viewChild<NgtrRigidBody>('bodyA');
	bodyB = viewChild<NgtrRigidBody>('bodyB');
	revoluteHolder = viewChild<RevoluteJointHolder>('revoluteHolder');
}

describe('Joints (H9)', () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	it('applies revoluteJoint limits on real WASM Rapier', async () => {
		const mounted = await mountRapierScene(JointsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const joint = scene.revoluteHolder()!.joint()!;
		expect(joint).toBeTruthy();
		expect(joint.limitsEnabled()).toBe(true);
		expect(joint.limitsMin()).toBeCloseTo(-Math.PI / 4, 5);
		expect(joint.limitsMax()).toBeCloseTo(Math.PI / 4, 5);
	});

	it('calls revoluteJoint data factory once per computation and applies identical limits', async () => {
		const mounted = await mountRapierScene(JointsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const holder = scene.factoryHolder()!;
		const joint = holder.joint()!;
		expect(joint).toBeTruthy();
		expect(holder.dataFn).toHaveBeenCalledOnce();
		expect(joint.limitsEnabled()).toBe(true);
		expect(joint.limitsMin()).toBeCloseTo(-Math.PI / 4, 5);
		expect(joint.limitsMax()).toBeCloseTo(Math.PI / 4, 5);
	});

	it('applies prismaticJoint limits on real WASM Rapier', async () => {
		const mounted = await mountRapierScene(JointsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const joint = scene.prismaticHolder()!.joint()!;
		expect(joint).toBeTruthy();
		expect(joint.limitsEnabled()).toBe(true);
		expect(joint.limitsMin()).toBeCloseTo(-1, 5);
		expect(joint.limitsMax()).toBeCloseTo(2, 5);
	});

	it('removes the joint from the world when destroyed', async () => {
		const mounted = await mountRapierScene(JointsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const joint = scene.revoluteHolder()!.joint()!;
		const handle = joint.handle;
		const world = mounted.physics.worldSingleton()!.proxy;
		expect(world.getImpulseJoint(handle)).toBeTruthy();

		scene.showRevolute.set(false);
		await mounted.flush();

		expect(world.getImpulseJoint(handle)).toBeFalsy();
	});

	it('does not throw or allocate a new WASM World when a joint is destroyed after NgtrPhysics is destroyed', async () => {
		const mounted = await mountRapierScene(JointsScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		const bodyA = scene.bodyA()!.rigidBody()!;
		const bodyB = scene.bodyB()!.rigidBody()!;
		const probe = scene.probe()!;
		const worldSingleton = mounted.physics.worldSingleton()!;

		// Create an independent child injector holding a joint backed by the same NgtrPhysics instance
		const detachedInjector = createEnvironmentInjector(
			[{ provide: NgtrPhysics, useValue: mounted.physics }],
			probe.envInjector,
		);
		const lateJoint = revoluteJoint(bodyA, bodyB, {
			injector: detachedInjector,
			data: {
				body1Anchor: [0, 0, 0],
				body2Anchor: [0, 1, 0],
				axis: [0, 1, 0],
				limits: [-0.5, 0.5],
			},
		});
		await mounted.flush();
		expect(lateJoint()).toBeTruthy();

		// Destroy NgtrPhysics first -> world is freed and reset
		mounted.destroy();
		destroyScene = undefined;
		expect(worldSingleton.peek()).toBeUndefined();

		// Now destroy the joint's injector after physics is already gone
		expect(() => detachedInjector.destroy()).not.toThrow();
		expect(worldSingleton.peek()).toBeUndefined();
	});

	it('cleans up the old revoluteJoint without invalidating the replacement joint when a body is recreated (CR-1)', async () => {
		const mounted = await mountRapierScene(JointRecreationScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const world = mounted.physics.worldSingleton()!.proxy;

		const oldBodyB = scene.bodyB()!.rigidBody()!;
		const oldJoint = scene.revoluteHolder()!.joint()!;
		expect(oldJoint).toBeTruthy();
		expect(world.getImpulseJoint(oldJoint.handle)).toBe(oldJoint);
		expect(world.impulseJoints.len()).toBe(1);

		// Recreate bodyB by toggling canSleep: true -> false
		scene.bodyBOptions.set({ canSleep: false });
		await mounted.flush();

		const newBodyB = scene.bodyB()!.rigidBody()!;
		const newJoint = scene.revoluteHolder()!.joint()!;
		expect(newBodyB).not.toBe(oldBodyB);
		expect(newJoint).toBeTruthy();
		expect(newJoint).not.toBe(oldJoint);
		expect(world.getImpulseJoint(newJoint.handle)).toBe(newJoint);
		expect(world.impulseJoints.len()).toBe(1);
		expect(newJoint.limitsEnabled()).toBe(true);
	});
});
