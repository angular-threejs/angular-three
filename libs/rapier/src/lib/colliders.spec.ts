import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import RAPIER from '@dimforge/rapier3d-compat';
import { extend } from 'angular-three';
import * as THREE from 'three';
import {
	NgtrBallCollider,
	NgtrCapsuleCollider,
	NgtrConeCollider,
	NgtrConvexHullCollider,
	NgtrConvexMeshCollider,
	NgtrCuboidCollider,
	NgtrCylinderCollider,
	NgtrHeightfieldCollider,
	NgtrPolylineCollider,
	NgtrRoundConeCollider,
	NgtrRoundConvexHullCollider,
	NgtrRoundConvexMeshCollider,
	NgtrRoundCuboidCollider,
	NgtrRoundCylinderCollider,
	NgtrTrimeshCollider,
} from './colliders';
import { interactionGroups, NgtrInteractionGroups } from './interaction-groups';
import { scaleColliderArgs } from './internal';
import { NgtrPhysics } from './physics';
import { NgtrAnyCollider, NgtrRigidBody } from './rigid-body';
import { mountRapierScene } from './test-utils';
import type { NgtrColliderOptions, NgtrColliderShape, NgtrRigidBodyOptions } from './types';

extend({ Group: THREE.Group, Mesh: THREE.Mesh, BoxGeometry: THREE.BoxGeometry });

// unit tetrahedron vertices & ccw triangle indices for vertex-based shapes
const TETRA_VERTICES = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
const TETRA_INDICES = new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]);
const POLYLINE_INDICES = new Uint32Array([0, 1, 1, 2, 2, 3]);

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [cuboidCollider]="[1, 1, 1]" #cuboid="cuboidCollider" [options]="options()" />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class StandaloneCuboidScene {
	options = signal<Partial<NgtrColliderOptions>>({});
	cuboid = viewChild(NgtrCuboidCollider);
	anyCollider = viewChild(NgtrAnyCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody [options]="bodyOptions()">
					<ngt-object3D [ballCollider]="[0.5]" [options]="colliderOptions()" />
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrBallCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ManualChildInheritanceScene {
	bodyOptions = signal<Partial<NgtrRigidBodyOptions>>({
		colliders: false,
		friction: 0.8,
		restitution: 0.4,
		contactSkin: 0.05,
		sensor: true,
	});
	colliderOptions = signal<Partial<NgtrColliderOptions>>({});
	ball = viewChild(NgtrBallCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody #body="rigidBody" [options]="bodyOptions()">
					<ngt-mesh [position.x]="-2"><ngt-box-geometry /></ngt-mesh>
					<ngt-mesh><ngt-box-geometry /></ngt-mesh>
					<ngt-mesh [position.x]="2"><ngt-box-geometry /></ngt-mesh>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ThreeMeshAutoColliderScene {
	bodyOptions = signal<Partial<NgtrRigidBodyOptions>>({ mass: 5 });
	body = viewChild(NgtrRigidBody);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" [options]="{ colliders: false }">
					<ngt-object3D [roundConvexHullCollider]="[vertices, 0.05]" #roundHull="roundConvexHullCollider" />
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrRoundConvexHullCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RoundConvexHullScene {
	readonly vertices = TETRA_VERTICES;
	roundHull = viewChild(NgtrRoundConvexHullCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" [options]="{ colliders: false }">
					<ngt-object3D
						[trimeshCollider]="[vertices, indices]"
						[scale]="scale()"
						#trimesh="trimeshCollider"
					/>
					<ngt-object3D
						[convexHullCollider]="[vertices]"
						[scale]="scale()"
						#convexHull="convexHullCollider"
					/>
					<ngt-object3D
						[polylineCollider]="[vertices, polyIndices]"
						[scale]="scale()"
						#polyline="polylineCollider"
					/>
					<ngt-object3D
						[convexMeshCollider]="[vertices, indices]"
						[scale]="scale()"
						#convexMesh="convexMeshCollider"
					/>
					<ngt-object3D
						[roundConvexHullCollider]="[vertices, 0.05]"
						[scale]="scale()"
						#roundConvexHull="roundConvexHullCollider"
					/>
					<ngt-object3D
						[roundConvexMeshCollider]="[vertices, indices, 0.05]"
						[scale]="scale()"
						#roundConvexMesh="roundConvexMeshCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [
		NgtrPhysics,
		NgtrRigidBody,
		NgtrTrimeshCollider,
		NgtrConvexHullCollider,
		NgtrPolylineCollider,
		NgtrConvexMeshCollider,
		NgtrRoundConvexHullCollider,
		NgtrRoundConvexMeshCollider,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class AllVertexShapesScene {
	readonly vertices = TETRA_VERTICES;
	readonly indices = TETRA_INDICES;
	readonly polyIndices = POLYLINE_INDICES;
	scale = signal<[number, number, number]>([2, 3, 4]);

	trimesh = viewChild(NgtrTrimeshCollider);
	convexHull = viewChild(NgtrConvexHullCollider);
	polyline = viewChild(NgtrPolylineCollider);
	convexMesh = viewChild(NgtrConvexMeshCollider);
	roundConvexHull = viewChild(NgtrRoundConvexHullCollider);
	roundConvexMesh = viewChild(NgtrRoundConvexMeshCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" [options]="{ colliders: false }">
					<ngt-object3D [capsuleCollider]="[0.5, 0.25]" [scale]="scale()" #capsule="capsuleCollider" />
					<ngt-object3D [cylinderCollider]="[0.5, 0.25]" [scale]="scale()" #cylinder="cylinderCollider" />
					<ngt-object3D
						[roundCylinderCollider]="[0.5, 0.25, 0.05]"
						[scale]="scale()"
						#roundCylinder="roundCylinderCollider"
					/>
					<ngt-object3D [coneCollider]="[0.5, 0.25]" [scale]="scale()" #cone="coneCollider" />
					<ngt-object3D
						[roundConeCollider]="[0.5, 0.25, 0.05]"
						[scale]="scale()"
						#roundCone="roundConeCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [
		NgtrPhysics,
		NgtrRigidBody,
		NgtrCapsuleCollider,
		NgtrCylinderCollider,
		NgtrRoundCylinderCollider,
		NgtrConeCollider,
		NgtrRoundConeCollider,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class YAxisShapesScene {
	scale = signal<[number, number, number]>([1, 2, 1]);
	capsule = viewChild(NgtrCapsuleCollider);
	cylinder = viewChild(NgtrCylinderCollider);
	roundCylinder = viewChild(NgtrRoundCylinderCollider);
	cone = viewChild(NgtrConeCollider);
	roundCone = viewChild(NgtrRoundConeCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [ballCollider]="[1]" [scale]="[0.1, 1, 1]" #ball="ballCollider" />
				<ngt-object3D
					[roundCuboidCollider]="[1, 2, 3, 0.1]"
					[scale]="[2, 3, 4]"
					#roundCuboid="roundCuboidCollider"
				/>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrBallCollider, NgtrRoundCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class BallAndRoundCuboidScene {
	ball = viewChild(NgtrBallCollider);
	roundCuboid = viewChild(NgtrRoundCuboidCollider);
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D
					[heightfieldCollider]="[1, 1, numberHeights, frozenScale]"
					[scale]="[2, 3, 4]"
					#hfNumber="heightfieldCollider"
				/>
				<ngt-object3D
					[heightfieldCollider]="[1, 1, float32Heights, frozenScale]"
					[scale]="[2, 3, 4]"
					#hfFloat32="heightfieldCollider"
				/>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrHeightfieldCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class HeightfieldScene {
	readonly numberHeights = [0, 0.5, 0.5, 1];
	readonly float32Heights = new Float32Array([0, 0.5, 0.5, 1]);
	readonly frozenScale = Object.freeze({ x: 1, y: 1, z: 1 });
	hfNumber = viewChild<NgtrHeightfieldCollider>('hfNumber');
	hfFloat32 = viewChild<NgtrHeightfieldCollider>('hfFloat32');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-group [scale]="2">
					<ngt-object3D
						[cuboidCollider]="[0.5, 0.5, 0.5]"
						[position]="[1, 0, 0]"
						#standalone="cuboidCollider"
					/>
				</ngt-group>

				<ngt-object3D rigidBody="fixed" [scale]="bodyScale()" [options]="{ colliders: false }">
					<ngt-object3D
						[cuboidCollider]="[0.5, 0.5, 0.5]"
						[position]="[1, 0, 0]"
						#attached="cuboidCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ScaledPoseScene {
	bodyScale = signal<[number, number, number]>([2, 2, 2]);
	standalone = viewChild<NgtrCuboidCollider>('standalone');
	attached = viewChild<NgtrCuboidCollider>('attached');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody [interactionGroups]="bodyGroups">
					<ngt-mesh>
						<ngt-box-geometry />
					</ngt-mesh>
					<ngt-object3D [cuboidCollider]="manualArgs()" [scale]="manualScale()" #manual="cuboidCollider" />
					<ngt-object3D
						[cuboidCollider]="selfArgs()"
						[options]="{ collisionGroups: localOptionGroups }"
						[interactionGroups]="selfGroups"
						#selfOverride="cuboidCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider, NgtrInteractionGroups],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class InteractionGroupsScene {
	readonly localOptionGroups = interactionGroups([5], [6]);
	readonly bodyGroups: [number | number[], (number | number[])?] = [[0], [1]];
	readonly selfGroups: [number | number[], (number | number[])?] = [[2], [3]];
	manualArgs = signal<[number, number, number]>([0.5, 0.5, 0.5]);
	manualScale = signal<[number, number, number]>([1, 1, 1]);
	selfArgs = signal<[number, number, number]>([0.5, 0.5, 0.5]);

	body = viewChild(NgtrRigidBody);
	manual = viewChild<NgtrCuboidCollider>('manual');
	selfOverride = viewChild<NgtrCuboidCollider>('selfOverride');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" [scale]="[2, 3, 1]" [options]="{ colliders: false }">
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[rotation]="[0, 0, halfPi]"
						#initialRotated="cuboidCollider"
					/>
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[rotation]="reactiveRotation()"
						#reactiveRotated="cuboidCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class RotatedScaledCuboidScene {
	readonly halfPi = Math.PI / 2;
	reactiveRotation = signal<[number, number, number]>([0, 0, 0]);
	initialRotated = viewChild<NgtrCuboidCollider>('initialRotated');
	reactiveRotated = viewChild<NgtrCuboidCollider>('reactiveRotated');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D rigidBody="fixed" [scale]="[1, -1, 1]" [options]="{ colliders: false }">
					<ngt-object3D
						[cuboidCollider]="[0.5, 0.5, 0.5]"
						[position]="[0, 1, 0]"
						#initialMirrored="cuboidCollider"
					/>
					<ngt-object3D
						[cuboidCollider]="[1, 0.25, 0.25]"
						[rotation]="[0, 0, thirtyDeg]"
						#rotatedMirrored="cuboidCollider"
					/>
				</ngt-object3D>
				<ngt-object3D rigidBody="fixed" [scale]="reactiveScale()" [options]="{ colliders: false }">
					<ngt-object3D
						[cuboidCollider]="[0.5, 0.5, 0.5]"
						[position]="[0, 1, 0]"
						#reactiveMirrored="cuboidCollider"
					/>
				</ngt-object3D>
				<ngt-group [position.x]="10" [scale.y]="-1">
					<ngt-object3D
						rigidBody
						[options]="{ colliders: false, gravityScale: 0 }"
						#mirroredParentBody="rigidBody"
					>
						<ngt-object3D
							[cuboidCollider]="[0.5, 0.5, 0.5]"
							[position]="[0, 1, 0]"
							#mirroredParentChild="cuboidCollider"
						/>
					</ngt-object3D>
				</ngt-group>
				<ngt-object3D
					rigidBody
					[position]="[20, 0, 0]"
					[options]="{ colliders: false }"
					#unitRotBody="rigidBody"
				>
					<ngt-object3D
						[cuboidCollider]="[1, 1, 1]"
						[rotation]="unitRotation()"
						#unitRotCollider="cuboidCollider"
					/>
				</ngt-object3D>
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrRigidBody, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class MirroredScaleColliderScene {
	readonly thirtyDeg = Math.PI / 6;
	reactiveScale = signal<[number, number, number]>([1, 1, 1]);
	unitRotation = signal<[number, number, number]>([0, 0, 0]);
	initialMirrored = viewChild<NgtrCuboidCollider>('initialMirrored');
	rotatedMirrored = viewChild<NgtrCuboidCollider>('rotatedMirrored');
	reactiveMirrored = viewChild<NgtrCuboidCollider>('reactiveMirrored');
	mirroredParentBody = viewChild<NgtrRigidBody>('mirroredParentBody');
	mirroredParentChild = viewChild<NgtrCuboidCollider>('mirroredParentChild');
	unitRotBody = viewChild<NgtrRigidBody>('unitRotBody');
	unitRotCollider = viewChild<NgtrCuboidCollider>('unitRotCollider');
}

@Component({
	template: `
		<ngtr-physics [options]="{ paused: true }">
			<ng-template>
				<ngt-object3D [cuboidCollider]="[1, 1, 1]" [userData]="userData()" #cuboid="cuboidCollider" />
			</ng-template>
		</ngtr-physics>
	`,
	imports: [NgtrPhysics, NgtrCuboidCollider],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ColliderUserDataScene {
	userData = signal<Record<string, unknown> | undefined>({ exclude: true });
	cuboid = viewChild<NgtrCuboidCollider>('cuboid');
}

describe('Colliders (H2 defaults/inheritance, H4 args/scaling/poses, [interactionGroups])', () => {
	let destroyScene: (() => void) | undefined;

	afterEach(() => {
		destroyScene?.();
		destroyScene = undefined;
	});

	describe('H2 defaults and reactive inheritance', () => {
		it('gives standalone NgtrCuboidCollider contactSkin: 0 without rigid-body-only defaults', async () => {
			const mounted = await mountRapierScene(StandaloneCuboidScene);
			destroyScene = mounted.destroy;

			const anyCollider = mounted.sceneGraphComponentRef.instance.anyCollider()!;
			const opts = anyCollider.options() as unknown as Record<string, unknown>;

			expect(opts['contactSkin']).toBe(0);
			expect('canSleep' in opts).toBe(false);
			expect('ccd' in opts).toBe(false);
			expect('gravityScale' in opts).toBe(false);
			expect('linearVelocity' in opts).toBe(false);
			expect('angularVelocity' in opts).toBe(false);
		});

		it('reactively inherits friction, restitution, contactSkin, and sensor from parent NgtrRigidBody', async () => {
			const mounted = await mountRapierScene(ManualChildInheritanceScene);
			destroyScene = mounted.destroy;

			const scene = mounted.sceneGraphComponentRef.instance;
			const collider = scene.ball()!.collider()!;

			expect(collider.friction()).toBeCloseTo(0.8, 5);
			expect(collider.restitution()).toBeCloseTo(0.4, 5);
			expect(collider.contactSkin()).toBeCloseTo(0.05, 5);
			expect(collider.isSensor()).toBe(true);

			scene.bodyOptions.set({
				colliders: false,
				friction: 0.2,
				restitution: 0.9,
				contactSkin: 0.12,
				sensor: false,
			});
			await mounted.flush();

			expect(collider.friction()).toBeCloseTo(0.2, 5);
			expect(collider.restitution()).toBeCloseTo(0.9, 5);
			expect(collider.contactSkin()).toBeCloseTo(0.12, 5);
			expect(collider.isSensor()).toBe(false);
		});

		it('allows explicit child overrides including falsy, zero, and negative values', async () => {
			const mounted = await mountRapierScene(ManualChildInheritanceScene);
			destroyScene = mounted.destroy;

			const scene = mounted.sceneGraphComponentRef.instance;
			scene.colliderOptions.set({ friction: -0.5, contactSkin: 0, sensor: false });
			await mounted.flush();

			const collider = scene.ball()!.collider()!;
			expect(collider.friction()).toBeCloseTo(-0.5, 5);
			expect(collider.contactSkin()).toBeCloseTo(0, 5);
			expect(collider.isSensor()).toBe(false);
		});

		it('handles mutually-exclusive mass family inheritance for explicit child colliders', async () => {
			const mounted = await mountRapierScene(ManualChildInheritanceScene);
			destroyScene = mounted.destroy;

			const scene = mounted.sceneGraphComponentRef.instance;
			// parent mass inherited by explicit child (spring.ts pattern)
			scene.bodyOptions.set({ colliders: false, mass: 5 });
			scene.colliderOptions.set({});
			await mounted.flush();

			const collider = scene.ball()!.collider()!;
			expect(collider.mass()).toBeCloseTo(5, 4);

			// child explicit mass suppresses parent density without throwing
			scene.bodyOptions.set({ colliders: false, density: 2 });
			scene.colliderOptions.set({ mass: 1 });
			await mounted.flush();

			expect(collider.mass()).toBeCloseTo(1, 4);
		});

		it('throws when conflicting mass keys (density + mass) are set at the same level', async () => {
			const mounted = await mountRapierScene(StandaloneCuboidScene);
			destroyScene = mounted.destroy;

			mounted.sceneGraphComponentRef.instance.options.set({ density: 2, mass: 1 });
			await expect(mounted.flush()).rejects.toThrow(
				'[NGT Rapier] Cannot set mass and massProperties along with density',
			);
		});

		it('strips parent mass on auto-colliders while still inheriting density and massProperties', async () => {
			const mounted = await mountRapierScene(ThreeMeshAutoColliderScene);
			destroyScene = mounted.destroy;

			const scene = mounted.sceneGraphComponentRef.instance;
			const body = scene.body()!.rigidBody()!;
			expect(body.numColliders()).toBe(3);

			// total mass must not be 3 * 5 = 15 (mass is stripped on auto-colliders)
			expect(body.mass()).not.toBeCloseTo(15, 2);
			for (const ac of scene.body()!.anyColliders()) {
				expect(ac.options().mass).toBeUndefined();
			}

			// density is inherited by auto-colliders
			scene.bodyOptions.set({ density: 2 });
			await mounted.flush();
			for (let i = 0; i < body.numColliders(); i++) {
				expect(body.collider(i).density()).toBeCloseTo(2, 4);
			}

			// massProperties IS inherited by auto-colliders
			scene.bodyOptions.set({
				massProperties: {
					mass: 4,
					centerOfMass: { x: 0, y: 0, z: 0 },
					principalAngularInertia: { x: 1, y: 1, z: 1 },
					angularInertiaLocalFrame: { x: 0, y: 0, z: 0, w: 1 },
				},
			});
			await mounted.flush();
			expect(body.collider(0).mass()).toBeCloseTo(4, 4);
		});

		it('restores Rapier defaults when options are cleared from defined to undefined', async () => {
			const mounted = await mountRapierScene(StandaloneCuboidScene);
			destroyScene = mounted.destroy;

			const scene = mounted.sceneGraphComponentRef.instance;
			scene.options.set({ sensor: true, friction: 0.9 });
			await mounted.flush();

			const collider = scene.cuboid()!.collider()!;
			expect(collider.isSensor()).toBe(true);
			expect(collider.friction()).toBeCloseTo(0.9, 5);

			scene.options.set({});
			await mounted.flush();

			expect(collider.isSensor()).toBe(false);
			expect(collider.friction()).toBeCloseTo(0.5, 5);
		});
	});

	describe('H4 args, scaling, and poses (real WASM)', () => {
		it('creates a real RoundConvexPolyhedron collider from 2-arg NgtrRoundConvexHullCollider', async () => {
			const mounted = await mountRapierScene(RoundConvexHullScene);
			destroyScene = mounted.destroy;

			const collider = mounted.sceneGraphComponentRef.instance.roundHull()!.collider()!;
			expect(collider).toBeTruthy();
			expect(collider.shapeType()).toBe(RAPIER.ShapeType.RoundConvexPolyhedron);
			expect(collider.roundRadius()).toBeCloseTo(0.05, 5);
		});

		it('scales all 6 vertex shapes into Float32Array without NaN and flips winding under negative scale', async () => {
			const vertexShapes: Array<{ shape: NgtrColliderShape; args: unknown[]; triangleIndexed: boolean }> = [
				{ shape: 'trimesh', args: [TETRA_VERTICES, TETRA_INDICES], triangleIndexed: true },
				{ shape: 'convexHull', args: [TETRA_VERTICES], triangleIndexed: false },
				{ shape: 'polyline', args: [TETRA_VERTICES, POLYLINE_INDICES], triangleIndexed: false },
				{ shape: 'convexMesh', args: [TETRA_VERTICES, TETRA_INDICES], triangleIndexed: true },
				{ shape: 'roundConvexHull', args: [TETRA_VERTICES, 0.05], triangleIndexed: false },
				{ shape: 'roundConvexMesh', args: [TETRA_VERTICES, TETRA_INDICES, 0.05], triangleIndexed: true },
			];

			for (const { shape, args, triangleIndexed } of vertexShapes) {
				const scaledPos = scaleColliderArgs(shape, args, [2, 3, 4]);
				const posVerts = scaledPos[0] as Float32Array;
				expect(posVerts).toBeInstanceOf(Float32Array);
				expect(Array.from(posVerts).every((v) => !Number.isNaN(v))).toBe(true);
				// vertex 1: (1,0,0) -> (2,0,0); vertex 2: (0,1,0) -> (0,3,0); vertex 3: (0,0,1) -> (0,0,4)
				expect(posVerts[3]).toBeCloseTo(2, 5);
				expect(posVerts[7]).toBeCloseTo(3, 5);
				expect(posVerts[11]).toBeCloseTo(4, 5);

				const scaledNeg = scaleColliderArgs(shape, args, [-1, 1, 1]);
				const negVerts = scaledNeg[0] as Float32Array;
				expect(negVerts).toBeInstanceOf(Float32Array);
				expect(negVerts[3]).toBeCloseTo(-1, 5);

				if (triangleIndexed) {
					const negIndices = scaledNeg[1] as Uint32Array;
					expect(negIndices).toBeInstanceOf(Uint32Array);
					// first triangle (0, 2, 1) flipped to (0, 1, 2)
					expect(Array.from(negIndices.slice(0, 3))).toEqual([0, 1, 2]);
				}
			}

			// verify all 6 create real Rapier colliders under non-uniform [2, 3, 4] and negative [-1, 1, 1] scale
			const mounted = await mountRapierScene(AllVertexShapesScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			expect(scene.trimesh()!.collider()).toBeTruthy();
			expect(scene.convexHull()!.collider()).toBeTruthy();
			expect(scene.polyline()!.collider()).toBeTruthy();
			expect(scene.convexMesh()!.collider()).toBeTruthy();
			expect(scene.roundConvexHull()!.collider()).toBeTruthy();
			expect(scene.roundConvexMesh()!.collider()).toBeTruthy();
			expect(scene.roundConvexHull()!.collider()!.roundRadius()).toBeCloseTo(0.05 * 2, 5);
			expect(scene.roundConvexMesh()!.collider()!.roundRadius()).toBeCloseTo(0.05 * 2, 5);

			// negative scale [-1, 1, 1] must succeed without throwing for triangle-indexed shapes
			scene.scale.set([-1, 1, 1]);
			await mounted.flush();

			expect(scene.trimesh()!.collider()).toBeTruthy();
			expect(scene.convexMesh()!.collider()).toBeTruthy();
			expect(scene.roundConvexMesh()!.collider()).toBeTruthy();
			expect(scene.trimesh()!.collider()!.indices()!.slice(0, 3)).toEqual(new Uint32Array([0, 1, 2]));
		});

		it('scales Y-axis shapes (capsule, cylinder, roundCylinder, cone, roundCone) by |sy| for halfHeight and max(|sx|, |sz|) for radius', async () => {
			const mounted = await mountRapierScene(YAxisShapesScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			// under [1, 2, 1]: halfHeight doubles (0.5 -> 1.0), radius stays 0.25
			for (const c of [
				scene.capsule()!.collider()!,
				scene.cylinder()!.collider()!,
				scene.roundCylinder()!.collider()!,
				scene.cone()!.collider()!,
				scene.roundCone()!.collider()!,
			]) {
				expect(c.halfHeight()).toBeCloseTo(1.0, 5);
				expect(c.radius()).toBeCloseTo(0.25, 5);
			}

			// under [3, 1, 1]: halfHeight stays 0.5, radius triples (0.25 -> 0.75)
			scene.scale.set([3, 1, 1]);
			await mounted.flush();

			for (const c of [
				scene.capsule()!.collider()!,
				scene.cylinder()!.collider()!,
				scene.roundCylinder()!.collider()!,
				scene.cone()!.collider()!,
				scene.roundCone()!.collider()!,
			]) {
				expect(c.halfHeight()).toBeCloseTo(0.5, 5);
				expect(c.radius()).toBeCloseTo(0.75, 5);
			}
		});

		it('scales ball by max(|sx|,|sy|,|sz|) and roundCuboid halfExtents + min borderRadius', async () => {
			const mounted = await mountRapierScene(BallAndRoundCuboidScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			const ball = scene.ball()!.collider()!;
			expect(ball.radius()).toBeCloseTo(1, 5);

			const roundCuboid = scene.roundCuboid()!.collider()!;
			const he = roundCuboid.halfExtents()!;
			expect(he.x).toBeCloseTo(2, 5);
			expect(he.y).toBeCloseTo(6, 5);
			expect(he.z).toBeCloseTo(12, 5);
			expect(roundCuboid.roundRadius()).toBeCloseTo(0.2, 5);
		});

		it('accepts both number[] and Float32Array heights for heightfield and never mutates caller scale', async () => {
			const mounted = await mountRapierScene(HeightfieldScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			expect(scene.hfNumber()!.collider()).toBeTruthy();
			expect(scene.hfFloat32()!.collider()).toBeTruthy();
			expect(scene.hfNumber()!.collider()!.shapeType()).toBe(RAPIER.ShapeType.HeightField);
			expect(scene.hfFloat32()!.collider()!.shapeType()).toBe(RAPIER.ShapeType.HeightField);
			expect(scene.frozenScale).toEqual({ x: 1, y: 1, z: 1 });
		});

		it('computes scaled translations once (not doubled) for standalone and attached colliders and rebuilds on parent scale change', async () => {
			const mounted = await mountRapierScene(ScaledPoseScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			// standalone at local [1, 0, 0] inside <ngt-group [scale]="[2, 2, 2]"> -> world x === 2 (not 4)
			const standalone = scene.standalone()!.collider()!;
			expect(standalone.translation().x).toBeCloseTo(2, 4);
			expect(standalone.halfExtents()!.x).toBeCloseTo(1, 4);

			// attached at local [1, 0, 0] under rigidBody [scale]="[2, 2, 2]" -> wrt parent x === 2 (not 4)
			const attached = scene.attached()!.collider()!;
			expect(attached.translationWrtParent()!.x).toBeCloseTo(2, 4);
			expect(attached.halfExtents()!.x).toBeCloseTo(1, 4);

			// updating parent rigidBody [scale] rebuilds scaled args & offset
			scene.bodyScale.set([3, 3, 3]);
			await mounted.flush();

			const rebuiltAttached = scene.attached()!.collider()!;
			expect(rebuiltAttached.translationWrtParent()!.x).toBeCloseTo(3, 4);
			expect(rebuiltAttached.halfExtents()!.x).toBeCloseTo(1.5, 4);
		});

		it('scales cuboid halfExtents along rotated world axes on initial mount and reactive rotation change (CR-3)', async () => {
			const mounted = await mountRapierScene(RotatedScaledCuboidScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			// initial mount rotated Math.PI / 2 around Z inside [2, 3, 1] scaled body -> halfExtents (3, 2, 1)
			const initialHe = scene.initialRotated()!.collider()!.halfExtents()!;
			expect(initialHe.x).toBeCloseTo(3, 4);
			expect(initialHe.y).toBeCloseTo(2, 4);
			expect(initialHe.z).toBeCloseTo(1, 4);

			// unrotated initially -> halfExtents (2, 3, 1)
			const beforeRotateHe = scene.reactiveRotated()!.collider()!.halfExtents()!;
			expect(beforeRotateHe.x).toBeCloseTo(2, 4);
			expect(beforeRotateHe.y).toBeCloseTo(3, 4);
			expect(beforeRotateHe.z).toBeCloseTo(1, 4);

			// reactive rotation to Math.PI / 2 around Z -> halfExtents (3, 2, 1)
			scene.reactiveRotation.set([0, 0, Math.PI / 2]);
			await mounted.flush();

			const afterRotateHe = scene.reactiveRotated()!.collider()!.halfExtents()!;
			expect(afterRotateHe.x).toBeCloseTo(3, 4);
			expect(afterRotateHe.y).toBeCloseTo(2, 4);
			expect(afterRotateHe.z).toBeCloseTo(1, 4);
		});

		it('mirrors child collider world translation under negative body scale on initial mount and reactive scale change (CR-7)', async () => {
			const mounted = await mountRapierScene(MirroredScaleColliderScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;
			const world = mounted.physics.worldSingleton()!.proxy;
			const worldPos = new THREE.Vector3();

			// propagate parent body transforms into Rapier collider world translations
			world.propagateModifiedBodyPositionsToColliders();

			const initialCollider = scene.initialMirrored()!.collider()!;
			const initialObj = mounted.physics.colliderStates.get(initialCollider.handle)!.object;
			initialObj.updateWorldMatrix(true, false);
			initialObj.getWorldPosition(worldPos);
			expect(worldPos.y).toBeCloseTo(-1, 4);
			expect(initialCollider.translationWrtParent()!.y).toBeCloseTo(-1, 4);
			expect(initialCollider.translation().y).toBeCloseTo(-1, 4);

			const reactiveBefore = scene.reactiveMirrored()!.collider()!;
			expect(reactiveBefore.translationWrtParent()!.y).toBeCloseTo(1, 4);
			expect(reactiveBefore.translation().y).toBeCloseTo(1, 4);

			scene.reactiveScale.set([1, -1, 1]);
			await mounted.flush();
			mounted.physics.step(1 / 60);

			const reactiveAfter = scene.reactiveMirrored()!.collider()!;
			const reactiveObj = mounted.physics.colliderStates.get(reactiveAfter.handle)!.object;
			reactiveObj.updateWorldMatrix(true, false);
			reactiveObj.getWorldPosition(worldPos);
			expect(worldPos.y).toBeCloseTo(-1, 4);
			expect(reactiveAfter.translationWrtParent()!.y).toBeCloseTo(-1, 4);
			expect(reactiveAfter.translation().y).toBeCloseTo(-1, 4);

			// rigid body beneath a mirrored <ngt-group [scale]="[1, -1, 1]"> must stay aligned both stationary and when rotating +90 deg around Z
			const mirroredParentBody = scene.mirroredParentBody()!.rigidBody()!;
			const mirroredParentCollider = scene.mirroredParentChild()!.collider()!;
			const mirroredParentObj = mounted.physics.colliderStates.get(mirroredParentCollider.handle)!.object;
			mirroredParentObj.updateWorldMatrix(true, false);
			mirroredParentObj.getWorldPosition(worldPos);
			expect(worldPos.y).toBeCloseTo(-1, 4);
			expect(mirroredParentCollider.translation().y).toBeCloseTo(-1, 4);

			const rotZ90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
			mirroredParentBody.setRotation({ x: rotZ90.x, y: rotZ90.y, z: rotZ90.z, w: rotZ90.w }, true);
			mounted.physics.step(1 / 60);
			mirroredParentObj.updateWorldMatrix(true, false);
			mirroredParentObj.getWorldPosition(worldPos);
			const physPos = mirroredParentCollider.translation();
			expect(physPos.x).toBeCloseTo(11, 3);
			expect(physPos.y).toBeCloseTo(0, 3);
			expect(worldPos.x).toBeCloseTo(physPos.x, 3);
			expect(worldPos.y).toBeCloseTo(physPos.y, 3);

			// 30-deg Z-rotated cuboid beneath a [1, -1, 1] body must point its physical X axis along visual -30 deg
			const rotatedMirrored = scene.rotatedMirrored()!.collider()!;
			const physRot = rotatedMirrored.rotation();
			const physX = new THREE.Vector3(1, 0, 0).applyQuaternion(
				new THREE.Quaternion(physRot.x, physRot.y, physRot.z, physRot.w),
			);
			expect(physX.x).toBeCloseTo(Math.cos(-Math.PI / 6), 4);
			expect(physX.y).toBeCloseTo(Math.sin(-Math.PI / 6), 4);
			expect(physX.z).toBeCloseTo(0, 4);
		});

		it('preserves collider handle and sleeping parent on ordinary rotation under unit scale', async () => {
			const mounted = await mountRapierScene(MirroredScaleColliderScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			const parentBody = scene.unitRotBody()!.rigidBody()!;
			const initialHandle = scene.unitRotCollider()!.collider()!.handle;
			parentBody.sleep();
			expect(parentBody.isSleeping()).toBe(true);

			// 0.6 rad rotation produces 0.9999999999999999 column length in Three.js; must not trigger collider recreation
			scene.unitRotation.set([0, 0, 0.6]);
			await mounted.flush();

			expect(scene.unitRotCollider()!.collider()!.handle).toBe(initialHandle);
			expect(parentBody.isSleeping()).toBe(true);
		});

		it('resets Three.js object.userData to {} when NgtrAnyCollider [userData] is cleared to undefined (CR-8)', async () => {
			const mounted = await mountRapierScene(ColliderUserDataScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			const collider = scene.cuboid()!.collider()!;
			const colliderObj = mounted.physics.colliderStates.get(collider.handle)!.object;
			expect(colliderObj.userData).toEqual({ exclude: true });

			scene.userData.set(undefined);
			await mounted.flush();

			expect(colliderObj.userData).toEqual({});
		});
	});

	describe('[interactionGroups]', () => {
		it('propagates body [interactionGroups] to auto and manual colliders and survives collider rebuilds', async () => {
			const mounted = await mountRapierScene(InteractionGroupsScene);
			destroyScene = mounted.destroy;
			const scene = mounted.sceneGraphComponentRef.instance;

			const expectedBodyGroups = interactionGroups([0], [1]);
			const expectedSelfGroups = interactionGroups([2], [3]);

			const autoCollider = scene.body()!.anyColliders()[0].collider()!;
			const manualCollider = scene.manual()!.collider()!;
			const selfCollider = scene.selfOverride()!.collider()!;

			expect(autoCollider.collisionGroups()).toBe(expectedBodyGroups);
			expect(manualCollider.collisionGroups()).toBe(expectedBodyGroups);
			// self [interactionGroups] overrides local options.collisionGroups
			expect(selfCollider.collisionGroups()).toBe(expectedSelfGroups);

			// trigger rebuild of manual collider via [scale] and [cuboidCollider] args
			const oldManualHandle = manualCollider.handle;
			scene.manualScale.set([2, 2, 2]);
			scene.manualArgs.set([1, 1, 1]);
			await mounted.flush();

			const rebuiltManual = scene.manual()!.collider()!;
			expect(rebuiltManual.handle).not.toBe(oldManualHandle);
			expect(rebuiltManual.collisionGroups()).toBe(expectedBodyGroups);

			// trigger rebuild of self-override collider via args
			const oldSelfHandle = selfCollider.handle;
			scene.selfArgs.set([0.75, 0.75, 0.75]);
			await mounted.flush();

			const rebuiltSelf = scene.selfOverride()!.collider()!;
			expect(rebuiltSelf.handle).not.toBe(oldSelfHandle);
			expect(rebuiltSelf.collisionGroups()).toBe(expectedSelfGroups);
		});
	});
});
