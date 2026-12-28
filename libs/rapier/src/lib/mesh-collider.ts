import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	inject,
	input,
} from '@angular/core';
import { extend, getInstanceState, pick } from 'angular-three';
import * as THREE from 'three';
import { Object3D } from 'three';
import { NgtrAutoCollider, registerMeshColliderObject, resolveColliderOptions } from './internal';
import { NgtrAnyCollider, NgtrRigidBody } from './rigid-body';
import type { NgtrRigidBodyAutoCollider } from './types';
import { createColliderGeometryEntries } from './utils';

/**
 * Component that generates colliders based on child mesh geometries.
 * Use this when you want specific collider generation for a group of meshes
 * within a rigid body.
 *
 * This is useful when you want different parts of a complex object to have
 * different collider types than the parent rigid body's automatic colliders.
 *
 * @example
 * ```html
 * <ngt-object3D rigidBody [options]="{ colliders: false }">
 *     <ngt-object3D meshCollider="trimesh">
 *         <ngt-mesh>
 *             <ngt-torus-geometry />
 *         </ngt-mesh>
 *     </ngt-object3D>
 * </ngt-object3D>
 * ```
 */
@Component({
	selector: 'ngt-object3D[meshCollider]',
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
				[name]="objectRef.nativeElement.name + '-mesh-collider-' + $index"
			/>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtrAnyCollider, NgtrAutoCollider],
})
export class NgtrMeshCollider {
	colliders = input.required<NgtrRigidBodyAutoCollider>({ alias: 'meshCollider' });

	objectRef = inject<ElementRef<THREE.Object3D>>(ElementRef);
	private rigidBody = inject(NgtrRigidBody);
	private includeInvisible = pick(this.rigidBody.options, 'includeInvisible');

	private childColliderGeometryEntries = computed(() => {
		const colliders = this.colliders();
		if (colliders === false) return [];

		const objectInstanceState = getInstanceState(this.objectRef.nativeElement);
		if (!objectInstanceState) return [];

		// track object's children
		objectInstanceState.nonObjects();
		objectInstanceState.objects();

		return createColliderGeometryEntries(this.objectRef.nativeElement, colliders, this.includeInvisible());
	});

	protected childColliderOptions = computed(() => {
		const entries = this.childColliderGeometryEntries();
		if (!entries.length) return [];

		const colliderOptions = resolveColliderOptions(undefined, this.rigidBody.options(), { stripParentMass: true });
		return entries.map((entry) => ({
			...entry,
			colliderOptions: { ...colliderOptions },
		}));
	});

	constructor() {
		extend({ Object3D });
		registerMeshColliderObject(this.objectRef.nativeElement);
	}
}
