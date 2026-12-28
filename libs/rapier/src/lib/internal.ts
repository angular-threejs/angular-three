import { Directive, InjectionToken, signal, WritableSignal } from '@angular/core';
import type { InteractionGroups, RigidBody } from '@dimforge/rapier3d-compat';
import type { NgtEuler, NgtQuaternion, NgtVector3 } from 'angular-three';
import * as THREE from 'three';
import type { NgtrColliderOptions, NgtrColliderShape, NgtrRigidBodyOptions } from './types';

export const NGTR_RAPIER_TYPE = 'ngtrRapierType' as const;

const MESH_COLLIDER_OBJECTS = new WeakSet<THREE.Object3D>();

export function registerMeshColliderObject(object: THREE.Object3D): void {
	MESH_COLLIDER_OBJECTS.add(object);
	object.userData ??= {};
	object.userData[NGTR_RAPIER_TYPE] = 'MeshCollider';
}

export function isMeshColliderObject(object: THREE.Object3D): boolean {
	return MESH_COLLIDER_OBJECTS.has(object) || object.userData?.[NGTR_RAPIER_TYPE] === 'MeshCollider';
}

export const NGTR_AUTO_COLLIDER = new InjectionToken<boolean>('NGTR_AUTO_COLLIDER');

@Directive({
	selector: '[ngtrAutoCollider]',
	providers: [{ provide: NGTR_AUTO_COLLIDER, useValue: true }],
})
export class NgtrAutoCollider {}

export type Scale3 = readonly [number, number, number];

export function num3Equals(
	a: readonly [number, number, number] | undefined,
	b: readonly [number, number, number] | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function scale3Equals(
	a: readonly [number, number, number] | undefined,
	b: readonly [number, number, number] | undefined,
	eps = 1e-6,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps;
}

const _scaleFreePos = new THREE.Vector3();
const _unitScale = new THREE.Vector3(1, 1, 1);
const _unscaledMatrixInv = new THREE.Matrix4();
const _scaledLocalMatrix = new THREE.Matrix4();
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _basisW = new THREE.Vector3();
const _basisMat = new THREE.Matrix4();

export function getScaleFreeWorldQuaternion(object: THREE.Object3D, target: THREE.Quaternion): THREE.Quaternion {
	target.copy(object.quaternion);
	let parent = object.parent;
	while (parent) {
		target.premultiply(parent.quaternion);
		parent = parent.parent;
	}
	return target.normalize();
}

export function getSignedWorldScale(
	object: THREE.Object3D,
	worldQuat: THREE.Quaternion,
	target: THREE.Vector3,
): THREE.Vector3 {
	object.getWorldPosition(_scaleFreePos);
	_unscaledMatrixInv.compose(_scaleFreePos, worldQuat, _unitScale).invert();
	_scaledLocalMatrix.multiplyMatrices(_unscaledMatrixInv, object.matrixWorld);
	const e = _scaledLocalMatrix.elements;
	const sx = Math.hypot(e[0], e[1], e[2]) * (e[0] < 0 ? -1 : 1);
	const sy = Math.hypot(e[4], e[5], e[6]) * (e[5] < 0 ? -1 : 1);
	const sz = Math.hypot(e[8], e[9], e[10]) * (e[10] < 0 ? -1 : 1);
	return target.set(sx, sy, sz);
}

export function conjugateQuaternionByReflection(
	quat: THREE.Quaternion,
	scale: THREE.Vector3,
): THREE.Quaternion {
	const fx = scale.x < 0 ? -1 : 1;
	const fy = scale.y < 0 ? -1 : 1;
	const fz = scale.z < 0 ? -1 : 1;
	if (fx === 1 && fy === 1 && fz === 1) return quat;
	return quat.set(quat.x * (fy * fz), quat.y * (fx * fz), quat.z * (fx * fy), quat.w);
}

export function decomposeBasisAndScale(
	matrix: THREE.Matrix4,
	posOut: THREE.Vector3,
	quatOut: THREE.Quaternion,
	scaleOut: THREE.Vector3,
): void {
	posOut.setFromMatrixPosition(matrix);
	_basisX.setFromMatrixColumn(matrix, 0);
	_basisY.setFromMatrixColumn(matrix, 1);
	_basisZ.setFromMatrixColumn(matrix, 2);

	const sx = _basisX.length();
	const sy = _basisY.length();
	const sz = _basisZ.length();

	if (sx < 1e-12 || sy < 1e-12 || sz < 1e-12) {
		quatOut.identity();
		scaleOut.set(sx, sy, sz);
		return;
	}

	_basisX.divideScalar(sx);
	_basisY.addScaledVector(_basisX, -_basisY.dot(_basisX));
	const orthoY = _basisY.length();
	if (orthoY < 1e-12) {
		quatOut.identity();
		scaleOut.set(sx, sy, sz);
		return;
	}
	_basisY.divideScalar(orthoY);

	_basisW.crossVectors(_basisX, _basisY);
	const signZ = _basisZ.dot(_basisW) < 0 ? -1 : 1;

	_basisMat.makeBasis(_basisX, _basisY, _basisW);
	quatOut.setFromRotationMatrix(_basisMat);
	scaleOut.set(sx, sy, sz * signZ);
}

export function bool3Equals(
	a: readonly [boolean, boolean, boolean] | undefined,
	b: readonly [boolean, boolean, boolean] | undefined,
): boolean {
	if (a === b) return true;
	if (!a || !b) return false;
	return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function extractVec3(v: NgtVector3): [number, number, number] {
	if (typeof v === 'number') return [v, v, v];
	if (Array.isArray(v)) return [v[0], v[1], v[2] ?? 0];
	return [v.x, v.y, v.z];
}

export function vec3InputEquals(a: NgtVector3 | undefined, b: NgtVector3 | undefined): boolean {
	if (a === b) return true;
	if (a === undefined || b === undefined) return false;
	const [ax, ay, az] = extractVec3(a);
	const [bx, by, bz] = extractVec3(b);
	return ax === bx && ay === by && az === bz;
}

function extractEuler(v: NgtEuler): [number, number, number, THREE.EulerOrder] {
	if (typeof v === 'number') return [v, v, v, 'XYZ'];
	if (Array.isArray(v)) return [v[0], v[1], v[2], v[3] ?? 'XYZ'];
	return [v.x, v.y, v.z, v.order];
}

export function eulerInputEquals(a: NgtEuler | undefined, b: NgtEuler | undefined): boolean {
	if (a === b) return true;
	if (a === undefined || b === undefined) return false;
	const [ax, ay, az, aOrder] = extractEuler(a);
	const [bx, by, bz, bOrder] = extractEuler(b);
	return ax === bx && ay === by && az === bz && aOrder === bOrder;
}

function extractQuat(v: NgtQuaternion): [number, number, number, number] {
	if (Array.isArray(v)) return [v[0], v[1], v[2], v[3]];
	return [v.x, v.y, v.z, v.w];
}

export function quatInputEquals(a: NgtQuaternion | undefined, b: NgtQuaternion | undefined): boolean {
	if (a === b) return true;
	if (a === undefined || b === undefined) return false;
	const [ax, ay, az, aw] = extractQuat(a);
	const [bx, by, bz, bw] = extractQuat(b);
	return ax === bx && ay === by && az === bz && aw === bw;
}

const RIGID_BODY_SCALES = new WeakMap<RigidBody, WritableSignal<Scale3>>();

export function getRigidBodyScaleSignal(body: RigidBody): WritableSignal<Scale3> {
	let scaleSignal = RIGID_BODY_SCALES.get(body);
	if (!scaleSignal) {
		scaleSignal = signal<Scale3>([1, 1, 1]);
		RIGID_BODY_SCALES.set(body, scaleSignal);
	}
	return scaleSignal;
}

export function publishRigidBodyScale(body: RigidBody, scale: Scale3): void {
	const scaleSignal = getRigidBodyScaleSignal(body);
	if (!scale3Equals(scaleSignal(), scale)) {
		scaleSignal.set([scale[0], scale[1], scale[2]]);
	}
}

export function deleteRigidBodyScale(body: RigidBody): void {
	RIGID_BODY_SCALES.delete(body);
}

const RIGID_BODY_INTERACTION_GROUPS = new WeakMap<RigidBody, WritableSignal<InteractionGroups | undefined>>();

export function getRigidBodyInteractionGroupsSignal(body: RigidBody): WritableSignal<InteractionGroups | undefined> {
	let groupsSignal = RIGID_BODY_INTERACTION_GROUPS.get(body);
	if (!groupsSignal) {
		groupsSignal = signal<InteractionGroups | undefined>(undefined);
		RIGID_BODY_INTERACTION_GROUPS.set(body, groupsSignal);
	}
	return groupsSignal;
}

export function publishRigidBodyInteractionGroups(body: RigidBody, groups: InteractionGroups | undefined): void {
	const groupsSignal = getRigidBodyInteractionGroupsSignal(body);
	if (groupsSignal() !== groups) {
		groupsSignal.set(groups);
	}
}

export function deleteRigidBodyInteractionGroups(body: RigidBody): void {
	RIGID_BODY_INTERACTION_GROUPS.delete(body);
}

export const colliderDefaultOptions: NgtrColliderOptions = {
	contactSkin: 0,
};

const INHERITABLE_SCALAR_KEYS = [
	'sensor',
	'collisionGroups',
	'solverGroups',
	'friction',
	'frictionCombineRule',
	'restitution',
	'restitutionCombineRule',
	'activeCollisionTypes',
] as const;

function assignInheritedOption<K extends (typeof INHERITABLE_SCALAR_KEYS)[number]>(
	target: NgtrColliderOptions,
	key: K,
	local: Partial<NgtrColliderOptions> | undefined,
	parent: Partial<NgtrRigidBodyOptions> | undefined,
): void {
	const value = local?.[key] !== undefined ? local[key] : parent?.[key];
	if (value !== undefined) {
		target[key] = value;
	}
}

export function resolveColliderOptions(
	local: Partial<NgtrColliderOptions> | undefined,
	parent: Partial<NgtrRigidBodyOptions> | undefined,
	config?: { stripParentMass?: boolean },
): NgtrColliderOptions {
	const resolved: NgtrColliderOptions = {
		contactSkin: local?.contactSkin ?? parent?.contactSkin ?? colliderDefaultOptions.contactSkin,
	};

	if (local?.name !== undefined) {
		resolved.name = local.name;
	}
	if (local?.principalAngularInertia !== undefined) {
		resolved.principalAngularInertia = local.principalAngularInertia;
	}

	for (const key of INHERITABLE_SCALAR_KEYS) {
		assignInheritedOption(resolved, key, local, parent);
	}

	const hasLocalMass =
		local?.density !== undefined || local?.mass !== undefined || local?.massProperties !== undefined;

	if (hasLocalMass) {
		if (local?.density !== undefined) resolved.density = local.density;
		if (local?.mass !== undefined) resolved.mass = local.mass;
		if (local?.massProperties !== undefined) resolved.massProperties = local.massProperties;
	} else if (parent) {
		if (parent.density !== undefined) resolved.density = parent.density;
		if (!config?.stripParentMass && parent.mass !== undefined) resolved.mass = parent.mass;
		if (parent.massProperties !== undefined) resolved.massProperties = parent.massProperties;
	}

	return resolved;
}

export function scaleVertices(vertices: ArrayLike<number>, scale: Scale3): Float32Array {
	const [sx, sy, sz] = scale;
	const result = new Float32Array(vertices.length);
	for (let i = 0; i + 2 < vertices.length; i += 3) {
		result[i] = vertices[i] * sx;
		result[i + 1] = vertices[i + 1] * sy;
		result[i + 2] = vertices[i + 2] * sz;
	}
	return result;
}

function cloneIndices(indices: ArrayLike<number>, flipTriangles: boolean): Uint32Array {
	const result = Uint32Array.from(indices);
	if (flipTriangles) {
		for (let i = 0; i + 2 < result.length; i += 3) {
			const tmp = result[i + 1];
			result[i + 1] = result[i + 2];
			result[i + 2] = tmp;
		}
	}
	return result;
}

export function scaleColliderArgs(shape: NgtrColliderShape, args: readonly unknown[], scale: Scale3): unknown[] {
	const [sx, sy, sz] = scale;
	const ax = Math.abs(sx);
	const ay = Math.abs(sy);
	const az = Math.abs(sz);
	const detNeg = sx * sy * sz < 0;

	switch (shape) {
		case 'cuboid': {
			const [hx, hy, hz] = args as [number, number, number];
			return [hx * ax, hy * ay, hz * az];
		}
		case 'roundCuboid': {
			const [hx, hy, hz, br] = args as [number, number, number, number];
			return [hx * ax, hy * ay, hz * az, br * Math.min(ax, ay, az)];
		}
		case 'ball': {
			const [r] = args as [number];
			return [r * Math.max(ax, ay, az)];
		}
		case 'capsule':
		case 'cylinder':
		case 'cone': {
			const [hy, r] = args as [number, number];
			return [hy * ay, r * Math.max(ax, az)];
		}
		case 'roundCylinder':
		case 'roundCone': {
			const [hy, r, br] = args as [number, number, number];
			return [hy * ay, r * Math.max(ax, az), br * Math.min(ay, Math.max(ax, az))];
		}
		case 'heightfield': {
			const [width, height, heights, s] = args as [
				number,
				number,
				Float32Array | number[],
				{ x: number; y: number; z: number },
			];
			return [
				width,
				height,
				heights instanceof Float32Array ? new Float32Array(heights) : Float32Array.from(heights),
				{ x: s.x * ax, y: s.y * ay, z: s.z * az },
			];
		}
		case 'convexHull': {
			const [vertices] = args as [ArrayLike<number>];
			return [scaleVertices(vertices, scale)];
		}
		case 'roundConvexHull': {
			const [vertices, br] = args as [ArrayLike<number>, number];
			return [scaleVertices(vertices, scale), br * Math.min(ax, ay, az)];
		}
		case 'trimesh':
		case 'convexMesh': {
			const [vertices, indices] = args as [ArrayLike<number>, ArrayLike<number>];
			return [scaleVertices(vertices, scale), cloneIndices(indices, detNeg)];
		}
		case 'roundConvexMesh': {
			const [vertices, indices, br] = args as [ArrayLike<number>, ArrayLike<number>, number];
			return [scaleVertices(vertices, scale), cloneIndices(indices, detNeg), br * Math.min(ax, ay, az)];
		}
		case 'polyline': {
			const [vertices, indices] = args as [ArrayLike<number>, ArrayLike<number> | undefined];
			const scaledVertices = scaleVertices(vertices, scale);
			return args.length > 1 && indices !== undefined
				? [scaledVertices, cloneIndices(indices, false)]
				: [scaledVertices];
		}
		default: {
			const _exhaustive: never = shape;
			return _exhaustive;
		}
	}
}
