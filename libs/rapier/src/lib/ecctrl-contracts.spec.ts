import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	forwardRef,
	input,
	output,
	Signal,
	signal,
	viewChild,
} from '@angular/core';
import { extend, NgtVector3 } from 'angular-three';
import * as THREE from 'three';
import { NgtrCapsuleCollider } from './colliders';
import { NgtrMeshCollider } from './mesh-collider';
import { NgtrPhysics } from './physics';
import { beforePhysicsStep } from './physics-hooks';
import { NgtrRigidBody, rigidBodyDefaultOptions } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type {
	NgtrCollisionEnterPayload,
	NgtrCollisionExitPayload,
	NgtrContactForcePayload,
	NgtrIntersectionEnterPayload,
	NgtrIntersectionExitPayload,
	NgtrRigidBodyOptions,
} from './types';

extend({ Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

/**
 * Local structural double matching `ecctrl`'s `createProjectedRigidBodyAdapter`
 * without importing `angular-three-ecctrl`. Exposes ONLY the exact contract fields.
 */
function createProjectedRigidBodyAdapter(
	host: ProjectedBodyHost,
	options: Signal<NgtrRigidBodyOptions>,
): NgtrRigidBody {
	return {
		rigidBody: host.rigidBody,
		get objectRef() {
			return host.objectRef;
		},
		options,
		wake: host.wake,
		sleep: host.sleep,
		collisionEnter: host.collisionEnter,
		collisionExit: host.collisionExit,
		intersectionEnter: host.intersectionEnter,
		intersectionExit: host.intersectionExit,
		contactForce: host.contactForce,
	} as unknown as NgtrRigidBody;
}

@Component({
	selector: 'test-projected-body-host',
	template: `
		<ngt-object3D
			rigidBody
			#rigidBody="rigidBody"
			[scale]="scale()"
			[options]="bodyOptions()"
			(wake)="wake.emit()"
			(sleep)="sleep.emit()"
			(collisionEnter)="collisionEnter.emit($event)"
			(collisionExit)="collisionExit.emit($event)"
			(intersectionEnter)="intersectionEnter.emit($event)"
			(intersectionExit)="intersectionExit.emit($event)"
			(contactForce)="contactForce.emit($event)"
		>
			<ng-content />
		</ngt-object3D>
	`,
	imports: [NgtrRigidBody],
	providers: [
		{
			provide: NgtrRigidBody,
			useFactory: (host: ProjectedBodyHost) => host.projectedRigidBody,
			deps: [forwardRef(() => ProjectedBodyHost)],
		},
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProjectedBodyHost {
	scale = input<NgtVector3>([1, 1, 1]);
	rigidBodyOptions = input<Partial<NgtrRigidBodyOptions>>({});
	bodyReady = input(true);

	wake = output<void>();
	sleep = output<void>();
	collisionEnter = output<NgtrCollisionEnterPayload>();
	collisionExit = output<NgtrCollisionExitPayload>();
	intersectionEnter = output<NgtrIntersectionEnterPayload>();
	intersectionExit = output<NgtrIntersectionExitPayload>();
	contactForce = output<NgtrContactForcePayload>();

	private readonly rigidBodyDirective = viewChild<NgtrRigidBody>('rigidBody');
	readonly rigidBody = computed(() => (this.bodyReady() ? (this.rigidBodyDirective()?.rigidBody() ?? null) : null));

	get objectRef(): ElementRef<THREE.Object3D> {
		const ref = this.rigidBodyDirective()?.objectRef;
		if (!ref) throw new Error('Projected host rigidBody is not ready.');
		return ref;
	}

	protected readonly bodyOptions = computed<NgtrRigidBodyOptions>(() => {
		const overrides = this.rigidBodyOptions();
		return {
			...rigidBodyDefaultOptions,
			...overrides,
			canSleep: overrides.canSleep ?? rigidBodyDefaultOptions.canSleep,
			linearVelocity: overrides.linearVelocity ?? rigidBodyDefaultOptions.linearVelocity,
			angularVelocity: overrides.angularVelocity ?? rigidBodyDefaultOptions.angularVelocity,
			gravityScale: overrides.gravityScale ?? 1,
			dominanceGroup: overrides.dominanceGroup ?? rigidBodyDefaultOptions.dominanceGroup,
			ccd: overrides.ccd ?? rigidBodyDefaultOptions.ccd,
			softCcdPrediction: overrides.softCcdPrediction ?? rigidBodyDefaultOptions.softCcdPrediction,
			contactSkin: overrides.contactSkin ?? rigidBodyDefaultOptions.contactSkin,
			colliders: overrides.colliders ?? false,
		};
	});

	readonly projectedRigidBody = createProjectedRigidBodyAdapter(this, this.bodyOptions);
}

@Component({
	selector: 'test-before-step-probe',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class BeforeStepProbe {
	readonly observations: Array<{ worldTimestep: number; innerDelta: number | undefined }> = [];

	constructor() {
		beforePhysicsStep((world, delta) => {
			this.observations.push({ worldTimestep: world.timestep, innerDelta: delta });
		});
	}
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true, timeStep: 1 / 60 }">
			<ng-template>
				<test-before-step-probe #probe />
				<ngt-object3D rigidBody #body="rigidBody" [position]="[0, 10, 0]" [options]="bodyOptions()">
					<ngt-object3D
						[capsuleCollider]="[0.35, 0.3]"
						#capsule="capsuleCollider"
						[options]="{ friction: -0.5, contactSkin: 0 }"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCapsuleCollider, BeforeStepProbe],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class EcctrlCapsuleContractScene {
	bodyOptions = signal<Partial<NgtrRigidBodyOptions>>({
		colliders: false,
		friction: 0.8,
		contactSkin: 0.05,
	});
	probe = viewChild(BeforeStepProbe);
	body = viewChild(NgtrRigidBody);
	capsule = viewChild(NgtrCapsuleCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<test-projected-body-host
					#host
					[bodyReady]="bodyReady()"
					[scale]="hostScale()"
					[rigidBodyOptions]="hostOptions()"
				>
					<ngt-object3D [capsuleCollider]="[0.5, 0.25]" #projectedCapsule="capsuleCollider" />
					<ngt-object3D [meshCollider]="'cuboid'">
						<ngt-mesh>
							<ngt-box-geometry />
						</ngt-mesh>
					</ngt-object3D>
				</test-projected-body-host>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, ProjectedBodyHost, NgtrCapsuleCollider, NgtrMeshCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ProjectedAdapterContractScene {
	bodyReady = signal(false);
	hostScale = signal<[number, number, number]>([1, 1, 1]);
	hostOptions = signal<Partial<NgtrRigidBodyOptions>>({
		colliders: false,
		friction: 0.73,
		restitution: 0.4,
	});

	host = viewChild<ProjectedBodyHost>('host');
	projectedCapsule = viewChild<NgtrCapsuleCollider>('projectedCapsule');
	projectedMesh = viewChild(NgtrMeshCollider);
}

describe('ecctrl real-WASM contracts', () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	it('sets world.timestep === innerDelta before beforePhysicsStep fires and advances simulation via paused manual step()', async () => {
		const mounted = await mountRapierScene(EcctrlCapsuleContractScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const probe = scene.probe()!;
		const body = scene.body()!.rigidBody()!;

		const startY = body.translation().y;
		mounted.physics.step(1 / 60);
		mounted.physics.step(1 / 60);

		expect(probe.observations).toHaveLength(2);
		for (const obs of probe.observations) {
			expect(obs.innerDelta).toBeCloseTo(1 / 60, 6);
			expect(obs.worldTimestep).toBeCloseTo(obs.innerDelta!, 6);
		}
		expect(body.translation().y).toBeLessThan(startY);
	});

	it('lets explicit capsule friction/contactSkin override parent and preserves live velocity and setEnabled(false) on parent option updates', async () => {
		const mounted = await mountRapierScene(EcctrlCapsuleContractScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;
		const body = scene.body()!.rigidBody()!;
		const capsule = scene.capsule()!.collider()!;

		expect(capsule.friction()).toBeCloseTo(-0.5, 5);
		expect(capsule.contactSkin()).toBeCloseTo(0, 5);

		// Build live velocity via simulation steps
		for (let i = 0; i < 6; i++) {
			mounted.physics.step(1 / 60);
		}
		const liveVy = body.linvel().y;
		expect(liveVy).toBeLessThan(0);

		// Imperatively disable the body, then update parent bodyOptions
		body.setEnabled(false);
		expect(body.isEnabled()).toBe(false);

		scene.bodyOptions.set({
			colliders: false,
			friction: 0.9,
			contactSkin: 0.1,
			linearDamping: 0.25,
		});
		await mounted.flush();

		expect(body.linvel().y).toBeCloseTo(liveVy, 5);
		expect(body.isEnabled()).toBe(false);
		expect(capsule.friction()).toBeCloseTo(-0.5, 5);
		expect(capsule.contactSkin()).toBeCloseTo(0, 5);
	});

	it('waits for projected rigidBody() before attaching, reacts to parent scale and options, and populates meshCollider childColliderOptions', async () => {
		const mounted = await mountRapierScene(ProjectedAdapterContractScene);
		destroyScene = mounted.destroy;
		const scene = mounted.sceneGraphComponentRef.instance;

		// While rigidBody() is null, projected collider must wait and not attach detached
		expect(scene.host()!.rigidBody()).toBeNull();
		expect(scene.projectedCapsule()!.collider()).toBeNull();

		// Now expose rigidBody()
		scene.bodyReady.set(true);
		await mounted.flush();

		const body = scene.host()!.rigidBody()!;
		expect(body).toBeTruthy();

		const capsule = scene.projectedCapsule()!.collider()!;
		expect(capsule).toBeTruthy();
		expect(capsule.parent()?.handle).toBe(body.handle);
		expect(capsule.friction()).toBeCloseTo(0.73, 5);
		expect(capsule.restitution()).toBeCloseTo(0.4, 5);

		// Verify ecctrl-vehicle.spec.ts:216 contract on NgtrMeshCollider.childColliderOptions()
		const meshCollider = scene.projectedMesh()!;
		const childColliderOptions = (
			meshCollider as unknown as {
				childColliderOptions: () => Array<{ colliderOptions: { friction?: number; restitution?: number } }>;
			}
		).childColliderOptions();
		expect(childColliderOptions).toHaveLength(1);
		expect(childColliderOptions[0].colliderOptions).toMatchObject({ friction: 0.73, restitution: 0.4 });

		// React to parent scale (via WeakMap) and parent options updates
		scene.hostScale.set([2, 3, 2]);
		scene.hostOptions.set({ colliders: false, friction: 0.35, restitution: 0.85 });
		await mounted.flush();

		const scaledCapsule = scene.projectedCapsule()!.collider()!;
		expect(scaledCapsule.parent()?.handle).toBe(body.handle);
		expect(scaledCapsule.halfHeight()).toBeCloseTo(0.5 * 3, 4);
		expect(scaledCapsule.radius()).toBeCloseTo(0.25 * 2, 4);
		expect(scaledCapsule.friction()).toBeCloseTo(0.35, 5);
		expect(scaledCapsule.restitution()).toBeCloseTo(0.85, 5);
	});
});
