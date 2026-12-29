import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { NgtsScreenQuad } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { AmbientLight, DirectionalLight, IcosahedronGeometry, Mesh, MeshStandardMaterial, ShaderMaterial } from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

const vertexShader = /* glsl */ `
	varying vec2 vUv;

	void main() {
		vUv = uv;
		gl_Position = vec4(position.xy, 0.0, 1.0);
	}
`;

const fragmentShader = /* glsl */ `
	uniform float uTime;
	varying vec2 vUv;

	void main() {
		vec2 p = vUv * 2.0 - 1.0;
		float waveA = sin(p.x * 2.8 + uTime * 0.7) * cos(p.y * 2.4 - uTime * 0.55);
		float waveB = sin(length(p) * 3.8 - uTime * 0.9);
		float blend = clamp(0.5 + 0.35 * waveA + 0.2 * waveB, 0.0, 1.0);

		vec3 deep = vec3(0.03, 0.05, 0.12);
		vec3 teal = vec3(0.05, 0.38, 0.48);
		vec3 violet = vec3(0.32, 0.14, 0.46);

		vec3 color = mix(deep, teal, smoothstep(0.15, 0.75, blend));
		color = mix(color, violet, smoothstep(0.45, 0.95, 0.5 + 0.5 * waveB) * 0.55);

		float vignette = smoothstep(1.45, 0.2, length(p));
		gl_FragColor = vec4(color * (0.55 + 0.45 * vignette), 1.0);
	}
`;

@Component({
	template: `
		<!-- fullscreen clip-space procedural plasma backdrop -->
		<ngts-screen-quad [options]="{ renderOrder: -1 }">
			<ngt-shader-material
				#quadMaterial
				[vertexShader]="vertexShader"
				[fragmentShader]="fragmentShader"
				[uniforms]="uniforms"
				[depthWrite]="false"
				[depthTest]="false"
			/>
		</ngts-screen-quad>

		<ngt-ambient-light [intensity]="0.6" />
		<ngt-directional-light [position]="[5, 6, 5]" [intensity]="2.4" color="#e0f2fe" />

		<!-- foreground 3D mesh rendered over the screen quad -->
		<ngt-mesh #foreground>
			<ngt-icosahedron-geometry *args="[1.2, 1]" />
			<ngt-mesh-standard-material
				color="#f8fafc"
				[metalness]="0.78"
				[roughness]="0.18"
				emissive="#0ea5e9"
				[emissiveIntensity]="0.18"
			/>
		</ngt-mesh>
	`,
	imports: [NgtArgs, NgtsScreenQuad],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultScreenQuadStory {
	speed = input(1);

	protected readonly vertexShader = vertexShader;
	protected readonly fragmentShader = fragmentShader;
	protected readonly uniforms = { uTime: { value: 0 } };

	private materialRef = viewChild<ElementRef<THREE.ShaderMaterial>>('quadMaterial');
	private foregroundRef = viewChild<ElementRef<THREE.Mesh>>('foreground');

	constructor() {
		extend({ AmbientLight, DirectionalLight, IcosahedronGeometry, Mesh, MeshStandardMaterial, ShaderMaterial });

		beforeRender(({ delta }) => {
			const mat = this.materialRef()?.nativeElement;
			if (mat) {
				mat.uniforms['uTime'].value += delta * this.speed();
			}
			const mesh = this.foregroundRef()?.nativeElement;
			if (mesh) {
				mesh.rotation.x += delta * 0.4;
				mesh.rotation.y += delta * 0.65;
			}
		});
	}
}

export default {
	title: 'Abstractions/ScreenQuad',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultScreenQuadStory, {
	background: '#050814',
	lights: false,
	camera: { position: [0, 0.5, 4.5], fov: 50 },
	argsOptions: {
		speed: number(1, { range: true, min: 0, max: 3, step: 0.1 }),
	},
});
