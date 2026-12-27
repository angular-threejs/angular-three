import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { extend } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { BoxGeometry, Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsMeshDiscardMaterial, NgtsMeshDiscardMaterialOptions } from './mesh-discard-material';

vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/materials/MeshDiscardMaterial.cjs.js'),
);

@Component({
	template: `
		<ngt-mesh #mesh>
			<ngt-box-geometry />
			<ngts-mesh-discard-material [attach]="attach()" [options]="options()" />
		</ngt-mesh>
	`,
	imports: [NgtsMeshDiscardMaterial],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class SceneGraph {
	attach = signal('material');
	options = signal<NgtsMeshDiscardMaterialOptions>({});
	mesh = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
	discardMaterial = viewChild.required(NgtsMeshDiscardMaterial);

	constructor() {
		extend({ Mesh, BoxGeometry });
	}
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe(NgtsMeshDiscardMaterial.name, () => {
	it('attaches MeshDiscardMaterial (ShaderMaterial with discard fragment shader) to parent mesh', () => {
		const { sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const mesh = instance.mesh().nativeElement;
		const discardComponent = instance.discardMaterial();

		expect(discardComponent.material).toBeInstanceOf(THREE.ShaderMaterial);
		expect(discardComponent.material.fragmentShader).toContain('discard;');
		expect(mesh.material).toBe(discardComponent.material);
	});

	it('respects custom [attach] and forwards shader [options]', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		const discardComponent = instance.discardMaterial();

		instance.options.set({ transparent: true, side: THREE.DoubleSide });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(discardComponent.material.transparent).toBe(true);
		expect(discardComponent.material.side).toBe(THREE.DoubleSide);

		@Component({
			template: `
				<ngt-mesh #mesh>
					<ngt-box-geometry />
					<ngts-mesh-discard-material attach="customDepthMaterial" [options]="{ side: side }" />
				</ngt-mesh>
			`,
			imports: [NgtsMeshDiscardMaterial],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class CustomAttachSceneGraph {
			side = THREE.BackSide;
			mesh = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
			discardMaterial = viewChild.required(NgtsMeshDiscardMaterial);

			constructor() {
				extend({ Mesh, BoxGeometry });
			}
		}

		TestBed.resetTestingModule();
		const custom = NgtTestBed.create(CustomAttachSceneGraph);
		const customInstance = getInstance<CustomAttachSceneGraph>(custom.sceneGraphComponentRef);
		const customMesh = customInstance.mesh().nativeElement;
		const customMat = customInstance.discardMaterial().material;

		expect(customMesh.customDepthMaterial).toBe(customMat);
		expect(customMat.side).toBe(THREE.BackSide);
		expect(customMesh.material).not.toBe(customMat);
	});

	it('disposes the underlying material on destroy', () => {
		const { destroy, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const material = getInstance<SceneGraph>(sceneGraphComponentRef).discardMaterial().material;
		const disposeSpy = vi.spyOn(material, 'dispose');

		destroy();

		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});
});
