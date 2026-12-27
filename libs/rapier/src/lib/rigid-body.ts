import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	Directive,
	effect,
	ElementRef,
	inject,
	input,
	model,
	output,
	signal,
	untracked,
	viewChildren,
} from '@angular/core';
import {
	ActiveCollisionTypes,
	ActiveEvents,
	CoefficientCombineRule,
	Collider,
	ColliderDesc,
	InteractionGroups,
	RigidBody,
	RigidBodyDesc,
	World,
} from '@dimforge/rapier3d-compat';
import {
	applyProps,
	extend,
	getEmitter,
	getInstanceState,
	hasListener,
	is,
	NgtEuler,
	NgtQuaternion,
	NgtThreeElements,
	NgtVector3,
	pick,
} from 'angular-three';
import * as THREE from 'three';
import { Object3D } from 'three';
import { COLLISION_GROUPS_HANDLER } from './interaction-groups';
import {
	bool3Equals,
	conjugateQuaternionByReflection,
	decomposeBasisAndScale,
	deleteRigidBodyInteractionGroups,
	deleteRigidBodyScale,
	eulerInputEquals,
	getRigidBodyInteractionGroupsSignal,
	getRigidBodyScaleSignal,
	getScaleFreeWorldQuaternion,
	getSignedWorldScale,
	NGTR_AUTO_COLLIDER,
	NgtrAutoCollider,
	num3Equals,
	publishRigidBodyInteractionGroups,
	publishRigidBodyScale,
	quatInputEquals,
	resolveColliderOptions,
	Scale3,
	scale3Equals,
	scaleColliderArgs,
	vec3InputEquals,
} from './internal';
import { NgtrPhysics } from './physics';
import { _matrix4, _position, _rotation, _scale } from './shared';
import type {
	NgtrColliderOptions,
	NgtrColliderShape,
	NgtrColliderState,
	NgtrCollisionEnterPayload,
	NgtrCollisionExitPayload,
	NgtrContactForcePayload,
	NgtrIntersectionEnterPayload,
	NgtrIntersectionExitPayload,
	NgtrRigidBodyOptions,
	NgtrRigidBodyState,
	NgtrRigidBodyType,
} from './types';
import { createColliderGeometryEntries } from './utils';

type WorldSingleton = NonNullable<ReturnType<NgtrPhysics['worldSingleton']>>;

function peekWorld(worldSingleton: { proxy: World; peek?: () => World | undefined }): World | undefined {
	return typeof worldSingleton.peek === 'function' ? worldSingleton.peek() : worldSingleton.proxy;
}

const DEFAULT_INTERACTION_GROUPS = 0xffffffff;

/**
 * Base directive for creating colliders in the physics simulation.
 * This directive can be used to create any type of collider by specifying the shape.
 *
 * For convenience, use the specific collider directives like `NgtrCuboidCollider`,
 * `NgtrBallCollider`, etc., which provide type-safe arguments.
 *
 * @example
 * ```html
 * <ngt-object3D [collider]="'cuboid'" [args]="[1, 1, 1]" [position]="[0, 5, 0]" />
 * ```
 */
@Directive({
	selector: 'ngt-object3D[collider]',
	providers: [
		{
			provide: COLLISION_GROUPS_HANDLER,
			useFactory: (anyCollider: NgtrAnyCollider) => {
				return () => (groups: InteractionGroups) => {
					anyCollider.setInteractionGroups(groups);
				};
			},
			deps: [NgtrAnyCollider],
		},
	],
})
export class NgtrAnyCollider {
	position = input<NgtVector3 | undefined>(undefined);
	rotation = input<NgtEuler>();
	scale = input<NgtVector3 | undefined>(undefined);
	quaternion = input<NgtQuaternion>();
	userData = input<NgtThreeElements['ngt-object3D']['userData']>();
	name = input<NgtThreeElements['ngt-object3D']['name']>();
	readonly rawOptions = input<Partial<NgtrColliderOptions>, Partial<NgtrColliderOptions> | undefined>(
		{},
		{ alias: 'options', transform: (v) => v ?? {} },
	);

	// TODO: change this to input required when Angular allows setting hostDirective input
	shape = model<NgtrColliderShape | undefined>(undefined, { alias: 'collider' });
	// NOTE: this will be typed by individual collider
	args = model<unknown[]>([]);

	collisionEnter = output<NgtrCollisionEnterPayload>();
	collisionExit = output<NgtrCollisionExitPayload>();
	intersectionEnter = output<NgtrIntersectionEnterPayload>();
	intersectionExit = output<NgtrIntersectionExitPayload>();
	contactForce = output<NgtrContactForcePayload>();

	private readonly isAutoCollider = inject(NGTR_AUTO_COLLIDER, { self: true, optional: true }) ?? false;
	private rigidBody = inject(NgtrRigidBody, { optional: true });
	private physics = inject(NgtrPhysics);
	private objectRef = inject<ElementRef<THREE.Object3D>>(ElementRef);
	private destroyRef = inject(DestroyRef);

	readonly options = computed<NgtrColliderOptions>(() =>
		resolveColliderOptions(this.rawOptions(), this.rigidBody?.options(), { stripParentMass: this.isAutoCollider }),
	);

	private readonly selfInteractionGroups = signal<InteractionGroups | undefined>(undefined);
	private readonly appliedScaleVersion = signal(0);
	private readonly appliedOrientationVersion = signal(0);
	private readonly colliderState = signal<NgtrColliderState | null>(null);

	private effectivePosition = computed(() => this.position(), { equal: vec3InputEquals });
	private effectiveRotation = computed(() => this.rotation(), { equal: eulerInputEquals });
	private effectiveQuaternion = computed(() => this.quaternion(), { equal: quatInputEquals });
	private effectiveScale = computed(() => this.scale(), { equal: vec3InputEquals });

	private readonly effectiveCollisionGroups = computed(() => {
		const selfGroups = this.selfInteractionGroups();
		if (selfGroups !== undefined) return selfGroups;

		const localGroups = this.rawOptions().collisionGroups;
		if (localGroups !== undefined) return localGroups;

		const parentBody = this.rigidBody?.rigidBody();
		const parentGroups = parentBody ? getRigidBodyInteractionGroupsSignal(parentBody)() : undefined;
		if (parentGroups !== undefined) return parentGroups;

		return this.rigidBody?.options()?.collisionGroups;
	});

	private sensor = pick(this.options, 'sensor');
	private solverGroups = pick(this.options, 'solverGroups');
	private friction = pick(this.options, 'friction');
	private frictionCombineRule = pick(this.options, 'frictionCombineRule');
	private restitution = pick(this.options, 'restitution');
	private restitutionCombineRule = pick(this.options, 'restitutionCombineRule');
	private activeCollisionTypes = pick(this.options, 'activeCollisionTypes');
	private contactSkin = pick(this.options, 'contactSkin');
	private mass = pick(this.options, 'mass');
	private massProperties = pick(this.options, 'massProperties');
	private density = pick(this.options, 'density');

	private readonly effectiveWorldScale = computed<Scale3>(
		() => {
			this.appliedScaleVersion();
			this.appliedOrientationVersion();
			const parentBody = this.rigidBody?.rigidBody();
			if (parentBody) {
				getRigidBodyScaleSignal(parentBody)();
			}
			const instanceState = getInstanceState(this.objectRef.nativeElement);
			instanceState?.parent();
			const el = this.objectRef.nativeElement;
			el.updateWorldMatrix(true, false);
			decomposeBasisAndScale(el.matrixWorld, _position, _rotation, _scale);
			return [_scale.x, _scale.y, _scale.z];
		},
		{ equal: scale3Equals },
	);

	private scaledArgs = computed(() => {
		const shape = this.shape();
		const args = this.args();
		if (!shape || !args.length) return [];
		return scaleColliderArgs(shape, args, this.effectiveWorldScale());
	});

	private createdCollider: { collider: Collider; worldSingleton: WorldSingleton } | null = null;

	collider = computed(() => {
		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) {
			this.retireCurrentCollider();
			return null;
		}

		const shape = this.shape();
		if (!shape) {
			this.retireCurrentCollider();
			return null;
		}

		const parentBody = this.rigidBody ? this.rigidBody.rigidBody() : undefined;
		if (this.rigidBody && !parentBody) {
			this.retireCurrentCollider();
			return null;
		}

		const args = this.scaledArgs();
		if (!args.length) {
			this.retireCurrentCollider();
			return null;
		}

		// @ts-expect-error - we know the type of the data
		const desc = ColliderDesc[shape](...args);
		if (!desc) {
			this.retireCurrentCollider();
			return null;
		}

		this.retireCurrentCollider();
		const created = worldSingleton.proxy.createCollider(desc, parentBody ?? undefined);
		this.createdCollider = { collider: created, worldSingleton };
		return created;
	});

	constructor() {
		extend({ Object3D });

		this.destroyRef.onDestroy(() => {
			this.retireCurrentCollider();
		});

		let hadAppliedScale = false;
		effect(() => {
			const scale = this.effectiveScale();
			if (scale !== undefined) {
				applyProps(this.objectRef.nativeElement, { scale });
				hadAppliedScale = true;
			} else if (hadAppliedScale) {
				applyProps(this.objectRef.nativeElement, { scale: [1, 1, 1] });
				hadAppliedScale = false;
			}
			this.appliedScaleVersion.update((v) => v + 1);
		});

		let hadAppliedOrientation = false;
		effect(() => {
			const quaternion = this.effectiveQuaternion();
			const rotation = this.effectiveRotation();
			if (quaternion !== undefined) {
				applyProps(this.objectRef.nativeElement, { quaternion });
				hadAppliedOrientation = true;
			} else if (rotation !== undefined) {
				applyProps(this.objectRef.nativeElement, { rotation });
				hadAppliedOrientation = true;
			} else if (hadAppliedOrientation) {
				applyProps(this.objectRef.nativeElement, { rotation: [0, 0, 0] });
				hadAppliedOrientation = false;
			}
			this.appliedOrientationVersion.update((v) => v + 1);
		});

		let hadAppliedUserData = false;
		effect(() => {
			const userData = this.userData();
			if (userData !== undefined) {
				applyProps(this.objectRef.nativeElement, { userData });
				hadAppliedUserData = true;
			} else if (hadAppliedUserData) {
				applyProps(this.objectRef.nativeElement, { userData: {} });
				hadAppliedUserData = false;
			}
		});

		effect(() => {
			const name = this.name();
			applyProps(this.objectRef.nativeElement, { name: name || `${untracked(this.shape)}-${Date.now()}` });
		});

		effect((onCleanup) => {
			const cleanup = this.createColliderStateEffect();
			onCleanup(() => cleanup?.());
		});

		effect((onCleanup) => {
			const cleanup = this.createColliderEventsEffect();
			onCleanup(() => cleanup?.());
		});

		let hadAppliedPosition = false;
		let hasLastPosition = false;
		let lastPosition: NgtVector3 | undefined;
		const rbPos = new THREE.Vector3();
		const rbQuat = new THREE.Quaternion();
		const rbPoseMatrix = new THREE.Matrix4();
		const unitScale = new THREE.Vector3(1, 1, 1);

		effect(() => {
			const position = this.effectivePosition();
			this.appliedOrientationVersion();
			this.appliedScaleVersion();
			const parentBody = this.rigidBody?.rigidBody();
			if (parentBody) {
				getRigidBodyScaleSignal(parentBody)();
			}

			const posChanged = !hasLastPosition || lastPosition !== position;
			if (posChanged) {
				if (position !== undefined) {
					applyProps(this.objectRef.nativeElement, { position });
					hadAppliedPosition = true;
				} else if (hadAppliedPosition) {
					applyProps(this.objectRef.nativeElement, { position: [0, 0, 0] });
					hadAppliedPosition = false;
				}
				lastPosition = position;
				hasLastPosition = true;
			}

			const state = this.colliderState();
			if (!state) return;

			state.object.updateWorldMatrix(true, false);

			if (state.collider.parent() && state.worldParent) {
				state.worldParent.updateWorldMatrix(true, false);
				state.worldParent.getWorldPosition(rbPos);
				getScaleFreeWorldQuaternion(state.worldParent, rbQuat);
				rbPoseMatrix.compose(rbPos, rbQuat, unitScale).invert();
				_matrix4.copy(state.object.matrixWorld).premultiply(rbPoseMatrix);
				decomposeBasisAndScale(_matrix4, _position, _rotation, _scale);
				state.collider.setTranslationWrtParent(_position);
				state.collider.setRotationWrtParent(_rotation);
			} else {
				decomposeBasisAndScale(state.object.matrixWorld, _position, _rotation, _scale);
				state.collider.setTranslation(_position);
				state.collider.setRotation(_rotation);
			}
		});

		this.syncColliderOption(this.sensor, false, (collider, value) => collider.setSensor(value));
		this.syncColliderOption(this.effectiveCollisionGroups, DEFAULT_INTERACTION_GROUPS, (collider, value) =>
			collider.setCollisionGroups(value),
		);
		this.syncColliderOption(this.solverGroups, DEFAULT_INTERACTION_GROUPS, (collider, value) =>
			collider.setSolverGroups(value),
		);
		this.syncColliderOption(this.friction, 0.5, (collider, value) => collider.setFriction(value));
		this.syncColliderOption(this.frictionCombineRule, CoefficientCombineRule.Average, (collider, value) =>
			collider.setFrictionCombineRule(value),
		);
		this.syncColliderOption(this.restitution, 0.0, (collider, value) => collider.setRestitution(value));
		this.syncColliderOption(this.restitutionCombineRule, CoefficientCombineRule.Average, (collider, value) =>
			collider.setRestitutionCombineRule(value),
		);
		this.syncColliderOption(this.activeCollisionTypes, ActiveCollisionTypes.DEFAULT, (collider, value) =>
			collider.setActiveCollisionTypes(value),
		);
		this.syncColliderOption(this.contactSkin, 0, (collider, value) => collider.setContactSkin(value));

		let lastMassHandle: number | undefined;
		let hadMassProperty = false;
		effect(() => {
			const collider = this.collider();
			const [mass, massProperties, density] = [this.mass(), this.massProperties(), this.density()];
			if (!collider) {
				lastMassHandle = undefined;
				hadMassProperty = false;
				return;
			}
			if (lastMassHandle !== collider.handle) {
				lastMassHandle = collider.handle;
				hadMassProperty = false;
			}

			if (density !== undefined) {
				if (mass !== undefined || massProperties !== undefined) {
					throw new Error('[NGT Rapier] Cannot set mass and massProperties along with density');
				}
				collider.setDensity(density);
				hadMassProperty = true;
				return;
			}

			if (mass !== undefined) {
				if (massProperties !== undefined) {
					throw new Error('[NGT Rapier] Cannot set massProperties along with mass');
				}
				collider.setMass(mass);
				hadMassProperty = true;
				return;
			}

			if (massProperties !== undefined) {
				collider.setMassProperties(
					massProperties.mass,
					massProperties.centerOfMass,
					massProperties.principalAngularInertia,
					massProperties.angularInertiaLocalFrame,
				);
				hadMassProperty = true;
				return;
			}

			if (hadMassProperty) {
				collider.setDensity(1.0);
				hadMassProperty = false;
			}
		});
	}

	get worldScale() {
		return this.objectRef.nativeElement.getWorldScale(new THREE.Vector3());
	}

	setShape(shape: NgtrColliderShape) {
		this.shape.set(shape);
	}

	setArgs(args: unknown[]) {
		this.args.set(args);
	}

	/** @internal */
	setInteractionGroups(groups: InteractionGroups | undefined) {
		this.selfInteractionGroups.set(groups);
	}

	private retireCurrentCollider() {
		const entry = this.createdCollider;
		this.createdCollider = null;
		if (!entry) return;
		const world = peekWorld(entry.worldSingleton);
		if (world && world.getCollider(entry.collider.handle) === entry.collider) {
			world.removeCollider(entry.collider, true);
		}
	}

	private syncColliderOption<T>(
		source: () => T | undefined,
		defaultValue: T,
		apply: (collider: Collider, value: T) => void,
	) {
		let lastHandle: number | undefined;
		let wasSet = false;
		effect(() => {
			const collider = this.collider();
			const value = source();
			if (!collider) {
				lastHandle = undefined;
				wasSet = false;
				return;
			}
			if (lastHandle !== collider.handle) {
				lastHandle = collider.handle;
				wasSet = false;
			}
			if (value !== undefined) {
				apply(collider, value);
				wasSet = true;
			} else if (wasSet) {
				apply(collider, defaultValue);
				wasSet = false;
			}
		});
	}

	private createColliderStateEffect() {
		const collider = this.collider();
		if (!collider) {
			this.colliderState.set(null);
			return;
		}

		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) {
			this.colliderState.set(null);
			return;
		}

		const instanceState = getInstanceState(this.objectRef.nativeElement);
		if (!instanceState) {
			this.colliderState.set(null);
			return;
		}

		const parent = instanceState.parent();
		if (!parent || !is.three<THREE.Object3D>(parent, 'isObject3D')) {
			this.colliderState.set(null);
			return;
		}

		const state = this.createColliderState(
			collider,
			this.objectRef.nativeElement,
			this.rigidBody?.objectRef?.nativeElement,
		);
		this.physics.colliderStates.set(collider.handle, state);
		this.colliderState.set(state);

		return () => {
			this.physics.colliderStates.delete(collider.handle);
			if (untracked(this.colliderState) === state) {
				this.colliderState.set(null);
			}
		};
	}

	private createColliderEventsEffect() {
		const collider = this.collider();
		if (!collider) return;

		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) return;

		const collisionEnter = getEmitter(this.collisionEnter);
		const collisionExit = getEmitter(this.collisionExit);
		const intersectionEnter = getEmitter(this.intersectionEnter);
		const intersectionExit = getEmitter(this.intersectionExit);
		const contactForce = getEmitter(this.contactForce);

		const hasCollisionEvent = hasListener(
			this.collisionEnter,
			this.collisionExit,
			this.intersectionEnter,
			this.intersectionExit,
			this.rigidBody?.collisionEnter,
			this.rigidBody?.collisionExit,
			this.rigidBody?.intersectionEnter,
			this.rigidBody?.intersectionExit,
		);
		const hasContactForceEvent = hasListener(this.contactForce, this.rigidBody?.contactForce);

		if (hasCollisionEvent && hasContactForceEvent) {
			collider.setActiveEvents(ActiveEvents.COLLISION_EVENTS | ActiveEvents.CONTACT_FORCE_EVENTS);
		} else if (hasCollisionEvent) {
			collider.setActiveEvents(ActiveEvents.COLLISION_EVENTS);
		} else if (hasContactForceEvent) {
			collider.setActiveEvents(ActiveEvents.CONTACT_FORCE_EVENTS);
		}

		this.physics.colliderEvents.set(collider.handle, {
			onCollisionEnter: collisionEnter,
			onCollisionExit: collisionExit,
			onIntersectionEnter: intersectionEnter,
			onIntersectionExit: intersectionExit,
			onContactForce: contactForce,
		});
		return () => {
			this.physics.colliderEvents.delete(collider.handle);
		};
	}

	private createColliderState(
		collider: Collider,
		object: THREE.Object3D,
		rigidBodyObject?: THREE.Object3D | null,
	): NgtrColliderState {
		return { collider, worldParent: rigidBodyObject || undefined, object };
	}
}

/** Maps rigid body type strings to Rapier body type enum values */
const RIGID_BODY_TYPE_MAP: Record<NgtrRigidBodyType, number> = {
	fixed: 1,
	dynamic: 0,
	kinematicPosition: 2,
	kinematicVelocity: 3,
};

/**
 * Default options for rigid bodies.
 * These values are used when specific options are not provided.
 */
export const rigidBodyDefaultOptions: NgtrRigidBodyOptions = {
	canSleep: true,
	linearVelocity: [0, 0, 0],
	angularVelocity: [0, 0, 0],
	gravityScale: 1,
	dominanceGroup: 0,
	ccd: false,
	softCcdPrediction: 0,
	contactSkin: 0,
};

function mergeRigidBodyOptions(value?: Partial<NgtrRigidBodyOptions> | null): NgtrRigidBodyOptions {
	if (!value) return { ...rigidBodyDefaultOptions };
	return {
		...rigidBodyDefaultOptions,
		...value,
		canSleep: value.canSleep ?? rigidBodyDefaultOptions.canSleep,
		linearVelocity: value.linearVelocity ?? rigidBodyDefaultOptions.linearVelocity,
		angularVelocity: value.angularVelocity ?? rigidBodyDefaultOptions.angularVelocity,
		gravityScale: value.gravityScale ?? rigidBodyDefaultOptions.gravityScale,
		dominanceGroup: value.dominanceGroup ?? rigidBodyDefaultOptions.dominanceGroup,
		ccd: value.ccd ?? rigidBodyDefaultOptions.ccd,
		softCcdPrediction: value.softCcdPrediction ?? rigidBodyDefaultOptions.softCcdPrediction,
		contactSkin: value.contactSkin ?? rigidBodyDefaultOptions.contactSkin,
	};
}

/**
 * Component that creates a rigid body in the physics simulation.
 * Rigid bodies can be dynamic (simulated), fixed (static), or kinematic (user-controlled).
 *
 * Child meshes automatically generate colliders based on their geometry.
 * The collider type can be controlled via the `colliders` option.
 *
 * @example
 * ```html
 * <!-- Dynamic rigid body with automatic colliders -->
 * <ngt-object3D rigidBody [position]="[0, 5, 0]">
 *   <ngt-mesh>
 *     <ngt-box-geometry />
 *     <ngt-mesh-standard-material />
 *   </ngt-mesh>
 * </ngt-object3D>
 *
 * <!-- Fixed (static) rigid body -->
 * <ngt-object3D rigidBody="fixed" [position]="[0, -1, 0]">
 *   <ngt-mesh>
 *     <ngt-plane-geometry [args]="[100, 100]" />
 *   </ngt-mesh>
 * </ngt-object3D>
 *
 * <!-- Kinematic rigid body -->
 * <ngt-object3D rigidBody="kinematicPosition" #kinematicBody="rigidBody">
 *   <ngt-mesh>
 *     <ngt-sphere-geometry />
 *   </ngt-mesh>
 * </ngt-object3D>
 * ```
 */
@Component({
	selector: 'ngt-object3D[rigidBody]',
	exportAs: 'rigidBody',
	template: `
		<ng-content />
		@for (childColliderOption of childColliderOptions(); track $index) {
			<ngt-object3D
				ngtrAutoCollider
				[collider]="childColliderOption.shape"
				[args]="childColliderOption.args"
				[position]="childColliderOption.position"
				[rotation]="childColliderOption.rotation"
				[scale]="childColliderOption.scale"
				[name]="objectRef.nativeElement.name + '-collider-' + $index"
			/>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtrAnyCollider, NgtrAutoCollider],
	providers: [
		{
			provide: COLLISION_GROUPS_HANDLER,
			useFactory: (rigidBody: NgtrRigidBody) => {
				return () => (interactionGroups: InteractionGroups) => {
					rigidBody.setInteractionGroups(interactionGroups);
				};
			},
			deps: [NgtrRigidBody],
		},
	],
})
export class NgtrRigidBody {
	type = input.required({
		alias: 'rigidBody',
		transform: (value: NgtrRigidBodyType | '' | undefined) => {
			if (value === '' || value === undefined) return 'dynamic' as NgtrRigidBodyType;
			return value;
		},
	});
	position = input<NgtVector3 | undefined>(undefined);
	rotation = input<NgtEuler>();
	scale = input<NgtVector3 | undefined>(undefined);
	quaternion = input<NgtQuaternion>();
	userData = input<NgtThreeElements['ngt-object3D']['userData']>();
	options = input(rigidBodyDefaultOptions, { transform: mergeRigidBodyOptions });

	anyColliders = viewChildren(NgtrAnyCollider);

	wake = output<void>();
	sleep = output<void>();
	collisionEnter = output<NgtrCollisionEnterPayload>();
	collisionExit = output<NgtrCollisionExitPayload>();
	intersectionEnter = output<NgtrIntersectionEnterPayload>();
	intersectionExit = output<NgtrIntersectionExitPayload>();
	contactForce = output<NgtrContactForcePayload>();

	private effectivePosition = computed<NgtVector3 | undefined>(
		() => this.position() ?? (this.options().position as NgtVector3 | undefined),
		{ equal: vec3InputEquals },
	);
	private effectiveQuaternion = computed(() => this.quaternion(), { equal: quatInputEquals });
	private effectiveRotation = computed<NgtEuler | undefined>(
		() => this.rotation() ?? (this.options().rotation as NgtEuler | undefined),
		{ equal: eulerInputEquals },
	);
	private effectiveScale = computed(() => this.scale(), { equal: vec3InputEquals });
	private effectiveUserData = computed(() => this.userData() ?? this.options().userData);

	private canSleep = pick(this.options, 'canSleep');
	private colliders = pick(this.options, 'colliders');
	private includeInvisible = pick(this.options, 'includeInvisible');
	private transformState = pick(this.options, 'transformState');
	private gravityScale = pick(this.options, 'gravityScale');
	private dominanceGroup = pick(this.options, 'dominanceGroup');
	private ccd = pick(this.options, 'ccd');
	private softCcdPrediction = pick(this.options, 'softCcdPrediction');
	private additionalSolverIterations = pick(this.options, 'additionalSolverIterations');
	private linearDamping = pick(this.options, 'linearDamping');
	private angularDamping = pick(this.options, 'angularDamping');
	private lockRotations = pick(this.options, 'lockRotations');
	private lockTranslations = pick(this.options, 'lockTranslations');
	private enabledRotations = computed(() => this.options().enabledRotations, { equal: bool3Equals });
	private enabledTranslations = computed(() => this.options().enabledTranslations, { equal: bool3Equals });
	private effectiveEnabledRotations = computed<[boolean, boolean, boolean]>(
		() => (this.lockRotations() ? [false, false, false] : (this.enabledRotations() ?? [true, true, true])),
		{ equal: bool3Equals },
	);
	private effectiveEnabledTranslations = computed<[boolean, boolean, boolean]>(
		() => (this.lockTranslations() ? [false, false, false] : (this.enabledTranslations() ?? [true, true, true])),
		{ equal: bool3Equals },
	);
	private angularVelocity = computed(() => this.options().angularVelocity, { equal: num3Equals });
	private linearVelocity = computed(() => this.options().linearVelocity, { equal: num3Equals });

	objectRef = inject<ElementRef<THREE.Object3D>>(ElementRef);
	private physics = inject(NgtrPhysics);
	private destroyRef = inject(DestroyRef);

	private readonly rigidBodyState = signal<NgtrRigidBodyState | null>(null);
	private readonly interactionGroupsValue = signal<InteractionGroups | undefined>(undefined);
	private createdRigidBody: { body: RigidBody; worldSingleton: WorldSingleton } | null = null;

	private bodyType = computed(() => RIGID_BODY_TYPE_MAP[this.type()]);
	private bodyDesc = computed(() => new RigidBodyDesc(untracked(this.bodyType)).setCanSleep(this.canSleep()));
	rigidBody = computed(() => {
		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) {
			this.retireCurrentRigidBody();
			return null;
		}

		const desc = this.bodyDesc();
		this.retireCurrentRigidBody();
		const body = worldSingleton.proxy.createRigidBody(desc);
		this.createdRigidBody = { body, worldSingleton };
		return body;
	});

	private childColliderGeometryEntries = computed(() => {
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

		// track object's parent and children
		const [parent] = [
			objectInstanceState.parent(),
			objectInstanceState.nonObjects(),
			objectInstanceState.objects(),
		];
		if (!parent || !is.three<THREE.Object3D>(parent, 'isObject3D')) return [];

		return createColliderGeometryEntries(
			this.objectRef.nativeElement,
			effectiveColliders,
			this.includeInvisible(),
			true,
		);
	});

	protected childColliderOptions = computed(() => {
		const entries = this.childColliderGeometryEntries();
		if (!entries.length) return [];

		const colliderOptions = resolveColliderOptions(undefined, this.options(), { stripParentMass: true });
		return entries.map((entry) => ({
			...entry,
			colliderOptions: { ...colliderOptions },
		}));
	});

	constructor() {
		extend({ Object3D });

		this.destroyRef.onDestroy(() => {
			this.retireCurrentRigidBody();
		});

		effect((onCleanup) => {
			const cleanup = this.createRigidBodyStateEffect();
			onCleanup(() => cleanup?.());
		});

		effect((onCleanup) => {
			const cleanup = this.createRigidBodyEventsEffect();
			onCleanup(() => cleanup?.());
		});

		effect(() => {
			const body = this.rigidBody();
			const groups = this.interactionGroupsValue();
			if (!body) return;
			publishRigidBodyInteractionGroups(body, groups);
		});

		// Position channel
		let lastPosHandle: number | undefined;
		let hadAppliedPosition = false;
		let hasLastPosition = false;
		let lastPosition: NgtVector3 | undefined;
		effect(() => {
			const state = this.rigidBodyState();
			const position = this.effectivePosition();

			const isInitial = state !== null && lastPosHandle !== state.rigidBody.handle;
			const posChanged = !hasLastPosition || lastPosition !== position;

			if (posChanged) {
				if (position !== undefined) {
					applyProps(this.objectRef.nativeElement, { position });
					hadAppliedPosition = true;
				} else if (hadAppliedPosition) {
					applyProps(this.objectRef.nativeElement, { position: [0, 0, 0] });
					hadAppliedPosition = false;
				}
				lastPosition = position;
				hasLastPosition = true;
			}

			if (!state) return;

			if (isInitial || posChanged) {
				this.objectRef.nativeElement.updateWorldMatrix(true, false);
				_matrix4.copy(this.objectRef.nativeElement.matrixWorld).decompose(_position, _rotation, _scale);
				state.rigidBody.setTranslation(_position, !isInitial);
				lastPosHandle = state.rigidBody.handle;
			}
		});

		// Orientation channel
		let lastOrientHandle: number | undefined;
		let hadAppliedOrientation = false;
		let hasLastOrientation = false;
		let lastQuaternion: NgtQuaternion | undefined;
		let lastRotation: NgtEuler | undefined;
		effect(() => {
			const state = this.rigidBodyState();
			const quaternion = this.effectiveQuaternion();
			const rotation = this.effectiveRotation();

			const isInitial = state !== null && lastOrientHandle !== state.rigidBody.handle;
			const orientChanged =
				quaternion !== undefined
					? !hasLastOrientation || lastQuaternion !== quaternion
					: !hasLastOrientation || lastQuaternion !== undefined || lastRotation !== rotation;

			if (orientChanged) {
				if (quaternion !== undefined) {
					applyProps(this.objectRef.nativeElement, { quaternion });
					hadAppliedOrientation = true;
				} else if (rotation !== undefined) {
					applyProps(this.objectRef.nativeElement, { rotation });
					hadAppliedOrientation = true;
				} else if (hadAppliedOrientation) {
					applyProps(this.objectRef.nativeElement, { rotation: [0, 0, 0] });
					hadAppliedOrientation = false;
				}
				lastQuaternion = quaternion;
				lastRotation = rotation;
				hasLastOrientation = true;
			}

			if (!state) return;

			if (isInitial || orientChanged) {
				const el = this.objectRef.nativeElement;
				el.updateWorldMatrix(true, false);
				if (el.parent) {
					const parentQuat = getScaleFreeWorldQuaternion(el.parent, new THREE.Quaternion());
					getSignedWorldScale(el.parent, parentQuat, _scale);
					_rotation.copy(el.quaternion);
					conjugateQuaternionByReflection(_rotation, _scale).premultiply(parentQuat);
				} else {
					_rotation.copy(el.quaternion);
				}
				state.rigidBody.setRotation(_rotation, !isInitial);
				lastOrientHandle = state.rigidBody.handle;
			}
		});

		// Scale channel
		let hadAppliedScale = false;
		let hasLastScale = false;
		let lastScale: NgtVector3 | undefined;
		effect(() => {
			const body = this.rigidBody();
			const state = this.rigidBodyState();
			const scale = this.effectiveScale();

			const scaleChanged = !hasLastScale || lastScale !== scale;
			if (scaleChanged) {
				if (scale !== undefined) {
					applyProps(this.objectRef.nativeElement, { scale });
					hadAppliedScale = true;
				} else if (hadAppliedScale) {
					applyProps(this.objectRef.nativeElement, { scale: [1, 1, 1] });
					hadAppliedScale = false;
				}
				lastScale = scale;
				hasLastScale = true;
			}

			const el = this.objectRef.nativeElement;
			el.updateWorldMatrix(true, false);
			getScaleFreeWorldQuaternion(el, _rotation);
			const worldScale = getSignedWorldScale(el, _rotation, _scale);

			if (state) {
				state.scale.copy(worldScale);
				if (el.parent) {
					state.invertedWorldMatrix.copy(el.parent.matrixWorld).invert();
				}
			}

			if (body) {
				publishRigidBodyScale(body, [worldScale.x, worldScale.y, worldScale.z]);
			}
		});

		// UserData channel
		let hadAppliedUserData = false;
		effect(() => {
			const body = this.rigidBody();
			const userData = this.effectiveUserData();
			if (userData !== undefined) {
				applyProps(this.objectRef.nativeElement, { userData });
				if (body) {
					body.userData = userData;
				}
				hadAppliedUserData = true;
			} else if (hadAppliedUserData) {
				applyProps(this.objectRef.nativeElement, { userData: {} });
				if (body) {
					body.userData = undefined;
				}
				hadAppliedUserData = false;
			}
		});

		// Linear velocity channel
		let lastLinvelHandle: number | undefined;
		effect(() => {
			const body = this.rigidBody();
			const linearVelocity = this.linearVelocity();
			if (!body) {
				lastLinvelHandle = undefined;
				return;
			}
			const isInitial = lastLinvelHandle !== body.handle;
			lastLinvelHandle = body.handle;
			if (isInitial && linearVelocity[0] === 0 && linearVelocity[1] === 0 && linearVelocity[2] === 0) {
				return;
			}
			body.setLinvel({ x: linearVelocity[0], y: linearVelocity[1], z: linearVelocity[2] }, true);
		});

		// Angular velocity channel
		let lastAngvelHandle: number | undefined;
		effect(() => {
			const body = this.rigidBody();
			const angularVelocity = this.angularVelocity();
			if (!body) {
				lastAngvelHandle = undefined;
				return;
			}
			const isInitial = lastAngvelHandle !== body.handle;
			lastAngvelHandle = body.handle;
			if (isInitial && angularVelocity[0] === 0 && angularVelocity[1] === 0 && angularVelocity[2] === 0) {
				return;
			}
			body.setAngvel({ x: angularVelocity[0], y: angularVelocity[1], z: angularVelocity[2] }, true);
		});

		// Gravity scale
		effect(() => {
			const body = this.rigidBody();
			const gravityScale = this.gravityScale();
			if (!body) return;
			body.setGravityScale(gravityScale, false);
		});

		// Additional solver iterations
		this.syncOptionalRigidBodyOption(this.additionalSolverIterations, 0, (body, value) =>
			body.setAdditionalSolverIterations(value),
		);

		// Linear damping
		this.syncOptionalRigidBodyOption(this.linearDamping, 0, (body, value) => body.setLinearDamping(value));

		// Angular damping
		this.syncOptionalRigidBodyOption(this.angularDamping, 0, (body, value) => body.setAngularDamping(value));

		// Dominance group
		effect(() => {
			const body = this.rigidBody();
			const dominanceGroup = this.dominanceGroup();
			if (!body) return;
			body.setDominanceGroup(dominanceGroup);
		});

		// Enabled rotations (atomically combines lockRotations and enabledRotations)
		let lastEnabledRotHandle: number | undefined;
		effect(() => {
			const body = this.rigidBody();
			const [x, y, z] = this.effectiveEnabledRotations();
			if (!body) {
				lastEnabledRotHandle = undefined;
				return;
			}
			const isInitial = lastEnabledRotHandle !== body.handle;
			lastEnabledRotHandle = body.handle;
			if (isInitial && x && y && z) return;
			body.setEnabledRotations(x, y, z, !isInitial);
		});

		// Enabled translations (atomically combines lockTranslations and enabledTranslations)
		let lastEnabledTransHandle: number | undefined;
		effect(() => {
			const body = this.rigidBody();
			const [x, y, z] = this.effectiveEnabledTranslations();
			if (!body) {
				lastEnabledTransHandle = undefined;
				return;
			}
			const isInitial = lastEnabledTransHandle !== body.handle;
			lastEnabledTransHandle = body.handle;
			if (isInitial && x && y && z) return;
			body.setEnabledTranslations(x, y, z, !isInitial);
		});

		// CCD
		effect(() => {
			const body = this.rigidBody();
			const ccd = this.ccd();
			if (!body) return;
			body.enableCcd(ccd);
		});

		// Soft CCD prediction
		effect(() => {
			const body = this.rigidBody();
			const softCcdPrediction = this.softCcdPrediction();
			if (!body) return;
			body.setSoftCcdPrediction(softCcdPrediction);
		});

		// Body type
		let lastBodyTypeHandle: number | undefined;
		effect(() => {
			const body = this.rigidBody();
			const bodyType = this.bodyType();
			if (!body) {
				lastBodyTypeHandle = undefined;
				return;
			}
			const isInitial = lastBodyTypeHandle !== body.handle;
			lastBodyTypeHandle = body.handle;
			if (bodyType !== body.bodyType()) {
				body.setBodyType(bodyType, !isInitial);
			}
		});
	}

	/** @internal */
	setInteractionGroups(groups: InteractionGroups | undefined) {
		this.interactionGroupsValue.set(groups);
	}

	private retireCurrentRigidBody() {
		const entry = this.createdRigidBody;
		this.createdRigidBody = null;
		if (!entry) return;
		deleteRigidBodyScale(entry.body);
		deleteRigidBodyInteractionGroups(entry.body);
		const world = peekWorld(entry.worldSingleton);
		if (world && world.getRigidBody(entry.body.handle) === entry.body) {
			world.removeRigidBody(entry.body);
		}
	}

	private syncOptionalRigidBodyOption<T>(
		source: () => T | undefined,
		defaultValue: T,
		apply: (body: RigidBody, value: T) => void,
	) {
		let lastHandle: number | undefined;
		let wasSet = false;
		effect(() => {
			const body = this.rigidBody();
			const value = source();
			if (!body) {
				lastHandle = undefined;
				wasSet = false;
				return;
			}
			if (lastHandle !== body.handle) {
				lastHandle = body.handle;
				wasSet = false;
			}
			if (value !== undefined) {
				apply(body, value);
				wasSet = true;
			} else if (wasSet) {
				apply(body, defaultValue);
				wasSet = false;
			}
		});
	}

	private createRigidBodyStateEffect() {
		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) {
			this.rigidBodyState.set(null);
			return;
		}

		const body = this.rigidBody();
		if (!body) {
			this.rigidBodyState.set(null);
			return;
		}

		const transformState = untracked(this.transformState);

		const instanceState = getInstanceState(this.objectRef.nativeElement);
		if (!instanceState) {
			this.rigidBodyState.set(null);
			return;
		}

		const parent = instanceState.parent();
		if (!parent || !is.three<THREE.Object3D>(parent, 'isObject3D')) {
			this.rigidBodyState.set(null);
			return;
		}

		const state = this.createRigidBodyState(body, this.objectRef.nativeElement);
		const finalState = transformState ? transformState(state) : state;
		this.physics.rigidBodyStates.set(body.handle, finalState);
		this.rigidBodyState.set(finalState);

		return () => {
			this.physics.rigidBodyStates.delete(body.handle);
			if (untracked(this.rigidBodyState) === finalState) {
				this.rigidBodyState.set(null);
			}
		};
	}

	private createRigidBodyEventsEffect() {
		const worldSingleton = this.physics.worldSingleton();
		if (!worldSingleton) return;

		const body = this.rigidBody();
		if (!body) return;

		const wake = getEmitter(this.wake);
		const sleep = getEmitter(this.sleep);
		const collisionEnter = getEmitter(this.collisionEnter);
		const collisionExit = getEmitter(this.collisionExit);
		const intersectionEnter = getEmitter(this.intersectionEnter);
		const intersectionExit = getEmitter(this.intersectionExit);
		const contactForce = getEmitter(this.contactForce);

		this.physics.rigidBodyEvents.set(body.handle, {
			onWake: wake,
			onSleep: sleep,
			onCollisionEnter: collisionEnter,
			onCollisionExit: collisionExit,
			onIntersectionEnter: intersectionEnter,
			onIntersectionExit: intersectionExit,
			onContactForce: contactForce,
		});

		return () => {
			this.physics.rigidBodyEvents.delete(body.handle);
		};
	}

	private createRigidBodyState(
		rigidBody: RigidBody,
		object: Object3D,
		setMatrix?: (matrix: THREE.Matrix4) => void,
		getMatrix?: (matrix: THREE.Matrix4) => THREE.Matrix4,
		worldScale?: THREE.Vector3,
		meshType: NgtrRigidBodyState['meshType'] = 'mesh',
	) {
		object.updateWorldMatrix(true, false);
		const invertedWorldMatrix = object.parent!.matrixWorld.clone().invert();
		const scale =
			worldScale || getSignedWorldScale(object, getScaleFreeWorldQuaternion(object, _rotation), _scale).clone();
		return {
			object,
			rigidBody,
			invertedWorldMatrix,
			setMatrix: setMatrix
				? setMatrix
				: (matrix: THREE.Matrix4) => {
						object.matrix.copy(matrix);
					},
			getMatrix: getMatrix ? getMatrix : (matrix: THREE.Matrix4) => matrix.copy(object.matrix),
			scale,
			isSleeping: false,
			meshType,
		};
	}
}
