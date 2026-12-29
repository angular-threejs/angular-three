import * as THREE from 'three';

const _inverseMatrix = new THREE.Matrix4();
const _ray = new THREE.Ray();
const _sphere = new THREE.Sphere();
const _hitPoint = new THREE.Vector3();

/**
 * Lightweight raycast method that tests against a mesh's bounding sphere instead of
 * individual geometry triangles, converting the hit point back to world space and
 * respecting `raycaster.near` and `raycaster.far`.
 *
 * @example
 * ```html
 * <ngt-mesh [raycast]="meshBounds">
 *     <ngt-box-geometry />
 *     <ngt-mesh-standard-material />
 * </ngt-mesh>
 * ```
 */
export function meshBounds(this: THREE.Mesh, raycaster: THREE.Raycaster, intersects: THREE.Intersection[]): void {
	if (!this.material || !this.geometry) return;
	const det = this.matrixWorld.determinant();
	if (!Number.isFinite(det) || det === 0) return;

	if (this.geometry.boundingSphere === null) this.geometry.computeBoundingSphere();

	const boundingSphere = this.geometry.boundingSphere;
	if (!boundingSphere || !Number.isFinite(boundingSphere.radius) || boundingSphere.radius <= 0) return;

	_inverseMatrix.copy(this.matrixWorld).invert();
	_ray.copy(raycaster.ray).applyMatrix4(_inverseMatrix);
	_sphere.copy(boundingSphere);

	if (_ray.intersectSphere(_sphere, _hitPoint) === null) return;

	// transform local intersection back to world space for accurate distance and clipping
	_hitPoint.applyMatrix4(this.matrixWorld);

	const distance = raycaster.ray.origin.distanceTo(_hitPoint);
	if (distance < raycaster.near || distance > raycaster.far) return;

	intersects.push({
		distance,
		point: _hitPoint.clone(),
		object: this,
	});
}
