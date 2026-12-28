import { computed, effect, inject, Injector } from '@angular/core';
import { beforeRender, injectStore, pick } from 'angular-three';
import { NgtrPhysics } from 'angular-three-rapier';
import { assertInjector } from 'ngxtension/assert-injector';
import * as THREE from 'three';
import { VertexNormalsHelper } from 'three-stdlib';
import { NgtrAttactorOptions } from './attractor';

const _v3 = new THREE.Vector3();

/**
 * Creates debug visualization for an attractor.
 * Shows a sphere at the attractor position with normals indicating the range.
 * Blue indicates attraction, red indicates repulsion.
 *
 * This is automatically called by NgtrAttractor when physics debug mode is enabled.
 *
 * @param object - The Object3D representing the attractor position
 * @param options - Getter function for attractor options
 * @param injector - Optional injector for dependency injection context
 *
 * @internal
 */
export function attractorDebug(object: THREE.Object3D, options: () => NgtrAttactorOptions, injector?: Injector) {
	return assertInjector(attractorDebug, injector, () => {
		const physics = inject(NgtrPhysics);
		const store = injectStore();

		const strength = pick(options, 'strength');
		const range = pick(options, 'range');
		const color = computed(() => (strength() > 0 ? 0x0000ff : 0xff0000));

		let mesh: THREE.Mesh | undefined;
		let normalsHelper: VertexNormalsHelper | undefined;

		effect((onCleanup) => {
			if (!physics['debug']()) return;

			const currentMesh = new THREE.Mesh(
				new THREE.SphereGeometry(0.2, 6, 6),
				new THREE.MeshBasicMaterial({ color: color(), wireframe: true }),
			);

			const currentNormalsHelper = new VertexNormalsHelper(currentMesh, range(), color());
			currentNormalsHelper.frustumCulled = false;

			mesh = currentMesh;
			normalsHelper = currentNormalsHelper;

			store.snapshot.scene.add(currentMesh);
			store.snapshot.scene.add(currentNormalsHelper);

			onCleanup(() => {
				if (mesh === currentMesh) mesh = undefined;
				if (normalsHelper === currentNormalsHelper) normalsHelper = undefined;

				store.snapshot.scene.remove(currentMesh);
				store.snapshot.scene.remove(currentNormalsHelper);

				currentMesh.geometry.dispose();
				if (Array.isArray(currentMesh.material)) {
					currentMesh.material.forEach((m) => m.dispose());
				} else {
					currentMesh.material.dispose();
				}

				if (typeof (currentNormalsHelper as { dispose?: () => void }).dispose === 'function') {
					currentNormalsHelper.dispose();
				} else {
					currentNormalsHelper.geometry.dispose();
					(currentNormalsHelper.material as THREE.Material).dispose();
				}
			});
		});

		beforeRender(() => {
			if (!physics['debug']() || !mesh || !normalsHelper) return;

			const worldPosition = object.getWorldPosition(_v3);
			mesh.position.copy(worldPosition);
			normalsHelper.update();
		});
	});
}
