import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, viewChild } from '@angular/core';
import { extend } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsScreenQuad } from './screen-quad';

describe(NgtsScreenQuad.name, () => {
	it('creates a 3-vertex fullscreen clip-space triangle with frustumCulled=false, projects material, and disposes geometry on destroy', () => {
		@Component({
			template: `
				<ngts-screen-quad [options]="{ name: 'fs-quad', renderOrder: 7 }">
					<ngt-shader-material [vertexShader]="vertexShader" [fragmentShader]="fragmentShader" />
				</ngts-screen-quad>
			`,
			imports: [NgtsScreenQuad],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ScreenQuadScene {
			vertexShader = `
				void main() {
					gl_Position = vec4(position.xy, 0.0, 1.0);
				}
			`;
			fragmentShader = `
				void main() {
					gl_FragColor = vec4(1.0);
				}
			`;
			quad = viewChild.required(NgtsScreenQuad);

			constructor() {
				extend({ ShaderMaterial: THREE.ShaderMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ScreenQuadScene);
		fixture.detectChanges();

		const mesh = sceneGraphComponentRef.instance.quad().meshRef().nativeElement;
		expect(mesh).toBeInstanceOf(THREE.Mesh);
		expect(mesh.name).toBe('fs-quad');
		expect(mesh.renderOrder).toBe(7);
		expect(mesh.frustumCulled).toBe(false);
		expect(mesh.material).toBeInstanceOf(THREE.ShaderMaterial);

		const pos = mesh.geometry.getAttribute('position');
		const uv = mesh.geometry.getAttribute('uv');
		expect(pos.count).toBe(3);
		expect(Array.from(pos.array)).toEqual([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
		expect(uv.count).toBe(3);
		expect(Array.from(uv.array)).toEqual([0, 0, 2, 0, 0, 2]);

		const disposeSpy = vi.spyOn(mesh.geometry, 'dispose');

		destroy();

		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});
});
