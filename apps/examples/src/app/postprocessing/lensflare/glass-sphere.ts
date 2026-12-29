import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, effect } from '@angular/core';
import { gltfResource } from 'angular-three-soba/loaders';
import { NgtsBVH } from 'angular-three-soba/performances';
import { NgtsFloat } from 'angular-three-soba/staging';
import * as THREE from 'three';
import type { GLTF } from 'three-stdlib';

interface SphereGLTF extends GLTF {
	nodes: {
		glass: THREE.Mesh;
		metal: THREE.Mesh;
	};
	materials: {
		glass: THREE.MeshPhysicalMaterial;
		'Material.001': THREE.MeshStandardMaterial;
	};
}

@Component({
	selector: 'app-glass-sphere',
	template: `
		@if (model(); as data) {
			<ngts-bvh>
				<ngts-float [options]="floatOptions">
					<ngt-group [dispose]="null">
						<ngt-mesh [geometry]="data.nodes.glass.geometry" [material]="glassMaterial()" [scale]="3.79" />
						<ngt-mesh
							[geometry]="data.nodes.metal.geometry"
							[material]="data.materials['Material.001']"
							[scale]="3.79"
						/>
					</ngt-group>
				</ngts-float>
			</ngts-bvh>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtsBVH, NgtsFloat],
})
export class GlassSphere {
	private readonly gltf = gltfResource<SphereGLTF>(() => './lensflare/sphere-transformed.glb');
	protected readonly model = this.gltf.value;
	protected readonly floatOptions = { rotationIntensity: 10, floatIntensity: 10 };

	// clone cached gltf material so upstream overrides do not mutate the shared cache entry
	protected readonly glassMaterial = computed(() => {
		const data = this.model();
		if (!data) return null;

		const material = data.materials.glass.clone();
		Object.assign(material, {
			iridescence: 1,
			iridescenceIOR: 1.96,
			thickness: 0.05,
			ior: 1.4,
			side: THREE.DoubleSide,
			roughness: 0.2,
			clearcoat: 1.9,
			metalness: 0.5,
		});
		return material;
	});

	constructor() {
		effect((onCleanup) => {
			const material = this.glassMaterial();
			if (!material) return;
			onCleanup(() => material.dispose());
		});
	}
}
