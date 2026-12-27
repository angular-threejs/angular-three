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
import { NgtsShaderMaterialElement, shaderMaterial } from 'angular-three-soba/shaders';
import * as THREE from 'three';
import { DoubleSide, Mesh, PlaneGeometry } from 'three';
import { color, number, storyDecorators, storyObject } from '../setup-canvas';

const vertexShader = /* glsl */ `
	uniform float uTime;
	uniform float uSpeed;

	varying vec2 vUv;
	varying float vElevation;

	void main() {
		vUv = uv;
		vec3 pos = position;

		float t = uTime * uSpeed;
		float waveA = sin(pos.x * 1.8 + t) * 0.35;
		float waveB = cos(pos.y * 2.1 - t * 0.85) * 0.3;
		float ripple = sin(length(pos.xy) * 2.6 - t * 1.4) * 0.18;

		float elevation = waveA + waveB + ripple;
		pos.z += elevation;
		vElevation = elevation;

		gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
	}
`;

const fragmentShader = /* glsl */ `
	uniform vec3 uColorA;
	uniform vec3 uColorB;

	varying vec2 vUv;
	varying float vElevation;

	void main() {
		float mixFactor = clamp(vUv.x * 0.55 + vUv.y * 0.45 + vElevation * 0.45, 0.0, 1.0);
		vec3 baseColor = mix(uColorA, uColorB, mixFactor);

		float crestHighlight = smoothstep(0.25, 0.8, vElevation) * 0.28;
		vec3 finalColor = baseColor + vec3(crestHighlight);

		gl_FragColor = vec4(finalColor, 1.0);
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}
`;

const WaveGradientMaterial = shaderMaterial(
	{
		uTime: 0,
		uColorA: new THREE.Color('#ff5f6d'),
		uColorB: new THREE.Color('#ffc371'),
		uSpeed: 1.5,
	},
	vertexShader,
	fragmentShader,
);

declare global {
	interface HTMLElementTagNameMap {
		'ngt-wave-gradient-material': NgtsShaderMaterialElement<typeof WaveGradientMaterial>;
	}
}

@Component({
	template: `
		<ngt-mesh [rotation]="[-Math.PI / 3, 0, 0]">
			<ngt-plane-geometry *args="[6, 6, 96, 96]" />
			<ngt-wave-gradient-material
				#waveMaterial
				[uColorA]="colorA()"
				[uColorB]="colorB()"
				[uSpeed]="speed()"
				[side]="DoubleSide"
			/>
		</ngt-mesh>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultShaderMaterialStory {
	protected readonly Math = Math;
	protected readonly DoubleSide = DoubleSide;

	speed = input(1.5);
	colorA = input('#ff5f6d');
	colorB = input('#ffc371');

	private materialRef = viewChild<ElementRef<InstanceType<typeof WaveGradientMaterial>>>('waveMaterial');

	constructor() {
		extend({ Mesh, PlaneGeometry, WaveGradientMaterial });

		beforeRender(({ clock }) => {
			const mat = this.materialRef()?.nativeElement;
			if (!mat) return;
			mat.uTime = clock.elapsedTime;
		});
	}
}

export default {
	title: 'Shaders/ShaderMaterial',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultShaderMaterialStory, {
	background: '#0b1020',
	lights: false,
	camera: { position: [0, 3.2, 5.8], fov: 50 },
	argsOptions: {
		speed: number(1.5, { min: 0, max: 5, step: 0.25 }),
		colorA: color('#ff5f6d'),
		colorB: color('#ffc371'),
	},
});
