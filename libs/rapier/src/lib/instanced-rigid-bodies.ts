import { NgTemplateOutlet } from '@angular/common';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	contentChild,
	CUSTOM_ELEMENTS_SCHEMA,
	Directive,
	effect,
	ElementRef,
	inject,
	input,
	TemplateRef,
	viewChild,
	viewChildren,
} from '@angular/core';
import {
	applyProps,
	extend,
	getInstanceState,
	is,
	NgtEuler,
	NgtQuaternion,
	NgtThreeElements,
	NgtVector3,
	pick,
} from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Object3D } from 'three';
import { NgtrAutoCollider } from './internal';
import { NgtrPhysics } from './physics';
import { NgtrAnyCollider, NgtrRigidBody, rigidBodyDefaultOptions } from './rigid-body';
import { NgtrRigidBodyOptions, NgtrRigidBodyState, NgtrRigidBodyType } from './types';
import { createColliderGeometryEntries } from './utils';

/**
 * Configuration options for individual rigid body instances.
 * Used with NgtrInstancedRigidBodies to define per-instance properties.
 */
export interface NgtrInstancedRigidBodyOptions {
	/** Unique identifier for this instance (required for change tracking) */
	key: string | number;
	/** Type of rigid body for this instance */
	type?: NgtrRigidBodyType;
	/** Initial position of this instance */
	position?: NgtVector3;
	/** Initial rotation of this instance (Euler angles) */
	rotation?: NgtEuler;
	/** Scale of this instance */
	scale?: NgtVector3;
	/** Initial rotation of this instance (quaternion) */
	quaternion?: NgtQuaternion;
	/** Custom user data attached to this instance */
	userData?: NgtThreeElements['ngt-object3D']['userData'];
	/** Physics options specific to this instance */
	options?: Partial<NgtrRigidBodyOptions>;
}

export interface NgtrInstancedCollidersContext {
	$implicit: NgtrInstancedRigidBodyOptions;
	index: number;
}

/**
 * Directive for providing custom per-instance colliders inside `NgtrInstancedRigidBodies`.
 *
 * @example
 * ```html
 * <ngt-object3D [instancedRigidBodies]="instances" [options]="{ colliders: false }">
 *     <ngt-instanced-mesh *args="[undefined, undefined, instances.length]">
 *         <ngt-sphere-geometry *args="[0.5]" />
 *         <ngt-mesh-standard-material color="orange" />
 *     </ngt-instanced-mesh>
 *     <ng-template instancedColliders let-instance let-index="index">
 *         <ngt-object3D [ballCollider]="[0.5]" />
 *     </ng-template>
 * </ngt-object3D>
 * ```
 */
@Directive({ selector: 'ng-template[instancedColliders]' })
export class NgtrInstancedColliders {
	static ngTemplateContextGuard(_dir: NgtrInstancedColliders, _ctx: unknown): _ctx is NgtrInstancedCollidersContext {
		return true;
	}
}

/**
 * Component for creating multiple rigid bodies from a single InstancedMesh.
 * This is highly efficient for scenes with many identical physics objects.
 *
 * Each instance gets its own rigid body but shares the same geometry for rendering.
 * The component automatically syncs instance matrices with physics simulation.
 *
 * @example
 * ```html
 * <ngt-object3D [instancedRigidBodies]="instances">
 *     <ngt-instanced-mesh *args="[undefined, undefined, instances.length]" castShadow receiveShadow>
 *         <ngt-sphere-geometry *args="[0.5]" />
 *         <ngt-mesh-standard-material color="orange" />
 *     </ngt-instanced-mesh>
 * </ngt-object3D>
 * ```
 *
 * ```typescript
 * instances = Array.from({ length: 100 }, (_, i) => ({
 *     key: i,
 *     position: [Math.random() * 10, Math.random() * 10, 0] as [number, number, number],
 * }));
 * ```
 */
@Component({
	selector: 'ngt-object3D[instancedRigidBodies]',
	exportAs: 'instancedRigidBodies',
	template: `
		<ngt-object3D #instanceWrapper>
			<ng-content />
		</ngt-object3D>

		@for (instance of instancesOptions(); track instance.trackKey) {
			<ngt-object3D
				[rigidBody]="instance.type"
				[options]="instance.options"
				[position]="instance.position"
				[rotation]="instance.rotation"
				[scale]="instance.scale"
				[quaternion]="instance.quaternion"
				[userData]="instance.userData"
				[name]="instance.raw.key + '-instanced-rigid-body-' + $index"
			>
				@if (colliderTemplate(); as tpl) {
					<ng-container
						[ngTemplateOutlet]="tpl"
						ngTemplateOutletInjector="outlet"
						[ngTemplateOutletContext]="{ $implicit: instance.raw, index: $index }"
					/>
				}

				@if (instance.options.colliders !== false) {
					@for (childColliderOption of childColliderOptions(); track $index) {
						<ngt-object3D
							ngtrAutoCollider
							[collider]="childColliderOption.shape"
							[args]="childColliderOption.args"
							[position]="childColliderOption.position"
							[rotation]="childColliderOption.rotation"
							[scale]="childColliderOption.scale"
							[name]="objectRef.nativeElement.name + '-instanced-collider-' + $index"
						/>
					}
				}
			</ngt-object3D>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgTemplateOutlet, NgtrRigidBody, NgtrAnyCollider, NgtrAutoCollider],
})
export class NgtrInstancedRigidBodies {
	position = input<NgtVector3>([0, 0, 0]);
	rotation = input<NgtEuler>();
	scale = input<NgtVector3>([1, 1, 1]);
	quaternion = input<NgtQuaternion>();
	userData = input<NgtThreeElements['ngt-object3D']['userData']>();
	instances = input.required({
		alias: 'instancedRigidBodies',
		transform: (value: Array<NgtrInstancedRigidBodyOptions> | '') => {
			if (value === '') return [];
			return value;
		},
	});
	options = input(rigidBodyDefaultOptions, { transform: mergeInputs(rigidBodyDefaultOptions) });

	private object3DParameters = computed(() => {
		const [position, rotation, scale, quaternion, userData] = [
			this.position(),
			this.rotation(),
			this.scale(),
			this.quaternion(),
			this.userData(),
		];

		const parameters = { position, scale, userData };

		if (quaternion) {
			Object.assign(parameters, { quaternion });
		} else if (rotation) {
			Object.assign(parameters, { rotation });
		} else {
			Object.assign(parameters, { rotation: [0, 0, 0] });
		}

		return parameters;
	});

	private instanceWrapperRef = viewChild.required<ElementRef<THREE.Object3D>>('instanceWrapper');
	protected colliderTemplate = contentChild(NgtrInstancedColliders, { read: TemplateRef });
	rigidBodyRefs = viewChildren(NgtrRigidBody);

	private physics = inject(NgtrPhysics);
	objectRef = inject<ElementRef<THREE.Object3D>>(ElementRef);

	private colliders = pick(this.options, 'colliders');
	private includeInvisible = pick(this.options, 'includeInvisible');

	private instancedMesh = computed(() => {
		const instanceWrapper = this.instanceWrapperRef().nativeElement;
		if (!instanceWrapper) return null;

		const instanceState = getInstanceState(instanceWrapper);
		if (!instanceState) return null;

		// track object's children
		instanceState.objects();
		const firstChild = instanceWrapper.children[0];
		if (!firstChild || !(firstChild as THREE.InstancedMesh).isInstancedMesh) return null;

		return firstChild as THREE.InstancedMesh;
	});

	protected instancesOptions = computed(() => {
		const [instances, options, instancedMesh] = [this.instances(), this.options(), this.instancedMesh()];
		if (!instancedMesh) return [];
		return instances.map((instance, index) => {
			const mergedOptions: Partial<NgtrRigidBodyOptions> = {
				...options,
				...(instance.options || {}),
				transformState: (state) => {
					return {
						...state,
						getMatrix: (matrix) => {
							instancedMesh.getMatrixAt(index, matrix);
							return matrix;
						},
						setMatrix: (matrix) => {
							instancedMesh.setMatrixAt(index, matrix);
							instancedMesh.instanceMatrix.needsUpdate = true;
						},
						meshType: 'instancedMesh',
					} as NgtrRigidBodyState;
				},
			};

			return {
				...instance,
				raw: instance,
				trackKey: `${typeof instance.key}:${instance.key}-${index}-${instancedMesh.uuid}`,
				options: mergedOptions,
			};
		});
	});

	protected childColliderOptions = computed(() => {
		const colliders = this.colliders();
		// if self colliders is false explicitly, disable auto colliders for this object entirely.
		if (colliders === false) return [];

		const physicsColliders = this.physics.colliders();
		// if physics colliders is false explicitly AND colliders is not set, disable auto colliders for this object entirely.
		if (physicsColliders === false && colliders === undefined) return [];

		const effectiveColliders = colliders ?? physicsColliders;
		if (effectiveColliders === false) return [];

		const objectInstanceState = getInstanceState(this.objectRef.nativeElement);
		if (!objectInstanceState) return [];

		// track object's parent, non-object children, and instanced mesh mounting
		const [parent] = [objectInstanceState.parent(), objectInstanceState.nonObjects(), this.instancedMesh()];
		if (!parent || !is.three<THREE.Object3D>(parent, 'isObject3D')) return [];

		const includeInvisible = this.includeInvisible();
		if (!includeInvisible && !this.objectRef.nativeElement.visible) return [];

		const instanceWrapper = this.instanceWrapperRef().nativeElement;
		if (!instanceWrapper) return [];

		return createColliderGeometryEntries(instanceWrapper, effectiveColliders, includeInvisible);
	});

	constructor() {
		extend({ Object3D });

		effect(() => {
			const object3DParameters = this.object3DParameters();
			applyProps(this.objectRef.nativeElement, object3DParameters);
		});

		effect(() => {
			const instancedMesh = this.instancedMesh();
			if (!instancedMesh) return;
			instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
		});
	}
}
