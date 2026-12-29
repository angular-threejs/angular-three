import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, viewChild } from '@angular/core';
import { extend, NgtArgs } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { meshBounds } from './mesh-bounds';

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

@Component({
	template: `
		<ngt-mesh #mesh [raycast]="meshBounds" [position]="[4, 1, -2]" [scale]="[2, 2, 2]" [rotation.y]="0.5">
			<ngt-box-geometry *args="[2, 2, 2]" />
			<ngt-mesh-basic-material />
		</ngt-mesh>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class MeshBoundsScene {
	protected readonly meshBounds = meshBounds;
	meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

	constructor() {
		extend(THREE);
	}
}

describe('meshBounds', () => {
	it('returns world-space intersection point and distance on translated, scaled, and rotated mesh', () => {
		const geometry = new THREE.BoxGeometry(2, 2, 2);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.position.set(10, -3, 2);
		mesh.scale.set(2, 2, 2);
		mesh.rotation.set(0.4, Math.PI / 4, -0.2);
		mesh.updateMatrixWorld(true);

		const raycaster = new THREE.Raycaster(new THREE.Vector3(10, -3, 12), new THREE.Vector3(0, 0, -1));
		const intersects = raycaster.intersectObject(mesh, false);

		// box geometry (2x2x2) has bounding sphere radius sqrt(3); uniform scale 2 -> world radius 2 * sqrt(3)
		const expectedWorldRadius = 2 * Math.sqrt(3);
		const expectedDistance = 10 - expectedWorldRadius;

		expect(intersects).toHaveLength(1);
		expect(intersects[0].object).toBe(mesh);
		expect(intersects[0].distance).toBeCloseTo(expectedDistance, 5);
		expect(intersects[0].point.x).toBeCloseTo(10, 5);
		expect(intersects[0].point.y).toBeCloseTo(-3, 5);
		expect(intersects[0].point.z).toBeCloseTo(2 + expectedWorldRadius, 5);

		geometry.dispose();
		material.dispose();
	});

	it('computes accurate world-space distance under non-uniform scale and rotation', () => {
		const geometry = new THREE.SphereGeometry(1, 16, 16);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.position.set(3, 2, -5);
		mesh.scale.set(3, 1, 0.5);
		mesh.rotation.set(0.2, 0.7, 0.1);
		mesh.updateMatrixWorld(true);

		const origin = new THREE.Vector3(3, 2, 5);
		const direction = new THREE.Vector3(0, 0, -1);
		const raycaster = new THREE.Raycaster(origin, direction);
		const intersects = raycaster.intersectObject(mesh, false);

		expect(intersects).toHaveLength(1);
		expect(intersects[0].object).toBe(mesh);
		expect(intersects[0].distance).toBeCloseTo(origin.distanceTo(intersects[0].point), 5);
		// hit point must lie on the world ray
		expect(intersects[0].point.x).toBeCloseTo(3, 5);
		expect(intersects[0].point.y).toBeCloseTo(2, 5);
		expect(intersects[0].point.z).toBeGreaterThan(-5);
		expect(intersects[0].point.z).toBeLessThan(5);

		geometry.dispose();
		material.dispose();
	});

	it('returns no intersection when ray misses the bounding sphere', () => {
		const geometry = new THREE.BoxGeometry(2, 2, 2);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.position.set(0, 0, 0);
		mesh.updateMatrixWorld(true);

		const raycaster = new THREE.Raycaster(new THREE.Vector3(10, 10, 10), new THREE.Vector3(0, 0, -1));
		const intersects = raycaster.intersectObject(mesh, false);

		expect(intersects).toHaveLength(0);

		geometry.dispose();
		material.dispose();
	});

	it('enforces raycaster.near and raycaster.far clipping planes', () => {
		const geometry = new THREE.SphereGeometry(1, 16, 16);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.position.set(0, 0, 0);
		mesh.updateMatrixWorld(true);

		// ray from z = 5 hits sphere surface at z = 1 (world distance = 4)
		const nearClipped = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1), 4.5, 100);
		expect(nearClipped.intersectObject(mesh, false)).toHaveLength(0);

		const farClipped = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1), 0, 3.5);
		expect(farClipped.intersectObject(mesh, false)).toHaveLength(0);

		const inRange = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1), 3.5, 4.5);
		const hits = inRange.intersectObject(mesh, false);
		expect(hits).toHaveLength(1);
		expect(hits[0].distance).toBeCloseTo(4, 5);

		geometry.dispose();
		material.dispose();
	});

	it('safely skips meshes with singular zero-scale world matrix', () => {
		const geometry = new THREE.BoxGeometry(2, 2, 2);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.scale.set(0, 0, 0);
		mesh.updateMatrixWorld(true);

		const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
		const intersects: THREE.Intersection[] = [];

		expect(() => mesh.raycast(raycaster, intersects)).not.toThrow();
		expect(intersects).toHaveLength(0);

		geometry.dispose();
		material.dispose();
	});

	it('safely skips meshes with missing material or empty geometry', () => {
		const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));

		// empty geometry (no position attribute -> radius 0 or null boundingSphere)
		const emptyGeo = new THREE.BufferGeometry();
		const material = new THREE.MeshBasicMaterial();
		const emptyGeoMesh = new THREE.Mesh(emptyGeo, material);
		emptyGeoMesh.raycast = meshBounds;
		emptyGeoMesh.updateMatrixWorld(true);

		const emptyIntersects: THREE.Intersection[] = [];
		expect(() => emptyGeoMesh.raycast(raycaster, emptyIntersects)).not.toThrow();
		expect(emptyIntersects).toHaveLength(0);

		// missing material
		const boxGeo = new THREE.BoxGeometry(2, 2, 2);
		const noMatMesh = new THREE.Mesh(boxGeo, undefined as unknown as THREE.Material);
		noMatMesh.material = null as unknown as THREE.Material;
		noMatMesh.raycast = meshBounds;
		noMatMesh.updateMatrixWorld(true);

		const noMatIntersects: THREE.Intersection[] = [];
		expect(() => noMatMesh.raycast(raycaster, noMatIntersects)).not.toThrow();
		expect(noMatIntersects).toHaveLength(0);

		emptyGeo.dispose();
		boxGeo.dispose();
		material.dispose();
	});

	it('integrates with <ngt-mesh [raycast]="meshBounds" /> in NgtTestBed', () => {
		const { sceneGraphComponentRef, scene } = NgtTestBed.create(MeshBoundsScene);
		const instance = getInstance<MeshBoundsScene>(sceneGraphComponentRef);
		const mesh = instance.meshRef().nativeElement;

		expect(scene.children).toContain(mesh);
		expect(mesh.raycast).toBe(meshBounds);

		mesh.updateMatrixWorld(true);

		const raycaster = new THREE.Raycaster(new THREE.Vector3(4, 1, 10), new THREE.Vector3(0, 0, -1));
		const intersects = raycaster.intersectObject(mesh, false);

		const expectedWorldRadius = 2 * Math.sqrt(3);
		expect(intersects).toHaveLength(1);
		expect(intersects[0].object).toBe(mesh);
		expect(intersects[0].distance).toBeCloseTo(12 - expectedWorldRadius, 5);
		expect(intersects[0].point.x).toBeCloseTo(4, 5);
		expect(intersects[0].point.y).toBeCloseTo(1, 5);
		expect(intersects[0].point.z).toBeCloseTo(-2 + expectedWorldRadius, 5);
	});

	it('accurately picks meshes with small invertible uniform scale 0.0001 (det = 1e-12)', () => {
		const geometry = new THREE.SphereGeometry(10000, 16, 16);
		const material = new THREE.MeshBasicMaterial();
		const mesh = new THREE.Mesh(geometry, material);
		mesh.raycast = meshBounds;
		mesh.scale.setScalar(0.0001);
		mesh.position.set(0, 0, 0);
		mesh.updateMatrixWorld(true);

		expect(mesh.matrixWorld.determinant()).toBeCloseTo(1e-12, 15);

		const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
		const intersects = raycaster.intersectObject(mesh, false);

		// radius 10000 scaled by 0.0001 -> world radius 1 -> hit at z = 1, distance = 4
		expect(intersects).toHaveLength(1);
		expect(intersects[0].object).toBe(mesh);
		expect(intersects[0].distance).toBeCloseTo(4, 5);
		expect(intersects[0].point.x).toBeCloseTo(0, 5);
		expect(intersects[0].point.y).toBeCloseTo(0, 5);
		expect(intersects[0].point.z).toBeCloseTo(1, 5);

		geometry.dispose();
		material.dispose();
	});
});
