import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	inject,
	input,
	untracked,
	viewChild,
	viewChildren,
} from '@angular/core';
import { beforeRender } from 'angular-three';
import {
	beforePhysicsStep,
	NgtrBallCollider,
	NgtrCuboidCollider,
	NgtrPhysics,
	NgtrRigidBody,
} from 'angular-three-rapier';
import { NgtsMeshTransmissionMaterial } from 'angular-three-soba/materials';
import { easing } from 'maath';
import * as THREE from 'three';
import { ACCENT_PALETTE, createConnectorSpecs } from './connector-geometry';

@Component({
	selector: 'app-connector-assembly',
	template: `
		@for (spec of specs; track spec.id) {
			<ngt-object3D
				#connectorBody="rigidBody"
				rigidBody
				[options]="connectorBodyOptions"
				[position]="spec.position"
			>
				<ngt-object3D [cuboidCollider]="[0.38, 1.27, 0.38]" />
				<ngt-object3D [cuboidCollider]="[1.27, 0.38, 0.38]" />
				<ngt-object3D [cuboidCollider]="[0.38, 0.38, 1.27]" />

				@if (spec.glass) {
					<ngt-mesh castShadow receiveShadow [geometry]="geometry()">
						<ngts-mesh-transmission-material [options]="glassOptions()" />
					</ngt-mesh>
				} @else if (spec.accent) {
					<ngt-mesh castShadow receiveShadow [geometry]="geometry()">
						<ngt-mesh-standard-material
							#accentMat
							[color]="spec.color"
							[roughness]="spec.roughness"
							[metalness]="0.15"
						/>
					</ngt-mesh>
				} @else {
					<ngt-mesh castShadow receiveShadow [geometry]="geometry()">
						<ngt-mesh-standard-material
							[color]="spec.color"
							[roughness]="spec.roughness"
							[metalness]="0.1"
						/>
					</ngt-mesh>
				}
			</ngt-object3D>
		}

		<ngt-object3D #pointerBody="rigidBody" rigidBody="kinematicPosition" [options]="pointerBodyOptions">
			<ngt-object3D [ballCollider]="[1]" />
		</ngt-object3D>
	`,
	imports: [NgtrRigidBody, NgtrCuboidCollider, NgtrBallCollider, NgtsMeshTransmissionMaterial],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectorAssembly {
	geometry = input.required<THREE.BufferGeometry>();
	accentColor = input.required<string>();
	attraction = input(0.2);
	paused = input(false);
	glassThickness = input(0.2);
	glassRoughness = input(0.08);
	chromaticAberration = input(0.1);
	pointerOffset = input<[number, number]>([0, 0]);
	joltSeq = input(0);
	resetSeq = input(0);

	protected readonly specs = createConnectorSpecs(ACCENT_PALETTE[0]);
	protected readonly connectorBodyOptions = {
		colliders: false as const,
		linearDamping: 4,
		angularDamping: 1,
		friction: 0.1,
	};
	protected readonly pointerBodyOptions = { colliders: false as const };

	protected readonly glassOptions = computed(() => ({
		samples: 8,
		resolution: 512,
		clearcoat: 1,
		anisotropicBlur: 0.1,
		ior: 1.5,
		thickness: this.glassThickness(),
		roughness: this.glassRoughness(),
		chromaticAberration: this.chromaticAberration(),
		color: '#ffffff',
	}));

	private readonly physics = inject(NgtrPhysics);
	private readonly connectorBodyRefs = viewChildren('connectorBody', { read: NgtrRigidBody });
	private readonly pointerBodyRef = viewChild('pointerBody', { read: NgtrRigidBody });
	private readonly accentMatRefs = viewChildren<ElementRef<THREE.MeshStandardMaterial>>('accentMat');

	private readonly impulseVec = new THREE.Vector3();
	private readonly pointerVec = new THREE.Vector3();
	private readonly targetVec = new THREE.Vector3();
	private latestPointerX = 0;
	private latestPointerY = 0;

	constructor() {
		beforeRender(({ delta, pointer, viewport, camera }) => {
			const dt = Math.min(delta, 0.05);
			const accent = this.accentColor();

			for (const matRef of this.accentMatRefs()) {
				easing.dampC(matRef.nativeElement.color, accent, 0.2, dt);
			}

			const { width, height } = viewport.getCurrentViewport(camera);
			const [offsetX, offsetY] = this.pointerOffset();
			this.latestPointerX = (pointer.x * width) / 2 + offsetX;
			this.latestPointerY = (pointer.y * height) / 2 + offsetY;
		});

		// run kinematic pointer and central attraction per fixed physics step for framerate independence
		beforePhysicsStep((_world, stepDelta) => {
			if (this.paused() || this.physics.paused()) return;

			const dt = Math.min(stepDelta ?? 1 / 60, 1 / 30);
			this.pointerVec.lerp(this.targetVec.set(this.latestPointerX, this.latestPointerY, 0), Math.min(1, dt * 12));
			this.pointerBodyRef()?.rigidBody()?.setNextKinematicTranslation(this.pointerVec);

			const strength = this.attraction() * dt * 60;
			for (const bodyRef of this.connectorBodyRefs()) {
				const body = bodyRef.rigidBody();
				if (!body) continue;
				const pos = body.translation();
				this.impulseVec.set(pos.x, pos.y, pos.z).negate().multiplyScalar(strength);
				body.applyImpulse(this.impulseVec, true);
			}
		});

		let lastJoltSeq = 0;
		effect(() => {
			const seq = this.joltSeq();
			if (seq <= lastJoltSeq) return;
			lastJoltSeq = seq;

			if (untracked(this.paused) || untracked(this.physics.paused)) return;

			const bodies = untracked(this.connectorBodyRefs);
			for (let i = 0; i < bodies.length; i++) {
				const body = bodies[i].rigidBody();
				if (!body) continue;
				const pos = body.translation();
				this.impulseVec.set(pos.x, pos.y, pos.z);
				if (this.impulseVec.lengthSq() < 1e-4) {
					const angle = (i / Math.max(1, bodies.length)) * Math.PI * 2;
					this.impulseVec.set(Math.cos(angle), Math.sin(angle), 0.25);
				}
				this.impulseVec.normalize().multiplyScalar(3.2);
				body.applyImpulse(this.impulseVec, true);

				const spinSign = i % 2 === 0 ? 1 : -1;
				body.applyTorqueImpulse(
					{
						x: spinSign * 0.45 * Math.cos(i),
						y: spinSign * 0.45 * Math.sin(i),
						z: -spinSign * 0.3,
					},
					true,
				);
			}
		});

		let lastResetSeq = 0;
		effect(() => {
			const seq = this.resetSeq();
			if (seq <= lastResetSeq) return;
			lastResetSeq = seq;

			const bodies = untracked(this.connectorBodyRefs);
			for (let i = 0; i < bodies.length; i++) {
				const spec = this.specs[i];
				if (!spec) continue;
				const [x, y, z] = spec.position;
				const body = bodies[i].rigidBody();
				if (body) {
					body.setTranslation({ x, y, z }, true);
					body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
					body.setLinvel({ x: 0, y: 0, z: 0 }, true);
					body.setAngvel({ x: 0, y: 0, z: 0 }, true);
				}
				const obj = bodies[i].objectRef.nativeElement;
				obj.position.set(x, y, z);
				obj.quaternion.identity();
			}

			this.pointerVec.set(0, 0, 0);
			this.latestPointerX = 0;
			this.latestPointerY = 0;
			const pointerBodyRef = untracked(this.pointerBodyRef);
			const pointerBody = pointerBodyRef?.rigidBody();
			if (pointerBody) {
				// teleport physical position first so rapier does not convert reset delta into kinematic velocity
				pointerBody.setTranslation({ x: 0, y: 0, z: 0 }, true);
				pointerBody.setNextKinematicTranslation({ x: 0, y: 0, z: 0 });
			}
			pointerBodyRef?.objectRef.nativeElement.position.set(0, 0, 0);
		});
	}
}
