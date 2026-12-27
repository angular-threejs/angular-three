import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { NgtsTrail, NgtsTrailOptions } from 'angular-three-soba/staging';
import * as THREE from 'three';
import { GridHelper, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { color, number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngts-trail [options]="options()">
			<ngt-mesh #sphere>
				<ngt-sphere-geometry *args="[0.28, 32, 32]" />
				<ngt-mesh-standard-material
					[color]="sphereColor()"
					[emissive]="sphereColor()"
					[emissiveIntensity]="1.6"
					[roughness]="0.2"
				/>
			</ngt-mesh>
		</ngts-trail>

		<ngt-grid-helper *args="[12, 12, '#334155', '#1e293b']" [position]="[0, -2.5, 0]" />
	`,
	imports: [NgtArgs, NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultTrailStory {
	options = input({} as NgtsTrailOptions);

	protected sphereColor = computed(() => this.options().color ?? '#ff6ec7');

	private sphereRef = viewChild<ElementRef<THREE.Mesh>>('sphere');

	constructor() {
		extend({ GridHelper, Mesh, MeshStandardMaterial, SphereGeometry });

		beforeRender(({ clock }) => {
			const mesh = this.sphereRef()?.nativeElement;
			if (!mesh) return;
			const t = clock.elapsedTime * 1.4;
			mesh.position.set(Math.sin(t) * 2.8, Math.sin(t * 2) * 1.4, Math.cos(t) * 1.6);
		});
	}
}

@Component({
	template: `
		<ngts-trail [options]="trailOptions()">
			<ngt-mesh #orbiter>
				<ngt-sphere-geometry *args="[0.22, 24, 24]" />
				<ngt-mesh-standard-material color="#ffffff" emissive="#38bdf8" [emissiveIntensity]="1.4" />
			</ngt-mesh>
		</ngts-trail>

		<ngt-grid-helper *args="[14, 14, '#334155', '#1e293b']" [position]="[0, -2.8, 0]" />
	`,
	imports: [NgtArgs, NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class InstancedTrailStory {
	options = input({} as NgtsTrailOptions);

	private orbiterRef = viewChild<ElementRef<THREE.Mesh>>('orbiter');
	private cubeGeometry = new THREE.BoxGeometry(0.32, 0.32, 0.32);
	private cubeMaterial = new THREE.MeshNormalMaterial();

	protected trailOptions = computed<NgtsTrailOptions>(() => ({
		...this.options(),
		geometry: this.cubeGeometry,
		material: this.cubeMaterial,
	}));

	constructor() {
		extend({ GridHelper, Mesh, MeshStandardMaterial, SphereGeometry });

		inject(DestroyRef).onDestroy(() => {
			this.cubeGeometry.dispose();
			this.cubeMaterial.dispose();
		});

		beforeRender(({ clock }) => {
			const mesh = this.orbiterRef()?.nativeElement;
			if (!mesh) return;
			const t = clock.elapsedTime * 1.3;
			mesh.position.set(
				Math.sin(t) * 2.2 + Math.sin(t * 2) * 1.1,
				Math.cos(t * 3) * 1.4,
				Math.cos(t) * 2.2 - Math.cos(t * 2) * 1.1,
			);
		});
	}
}

export default {
	title: 'Staging/Trail',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultTrailStory, {
	background: '#090d16',
	camera: { position: [0, 2, 8], fov: 55 },
	argsOptions: {
		options: {
			width: number(1.5, { min: 0.1, max: 5, step: 0.1 }),
			length: number(8, { min: 1, max: 20, step: 0.5 }),
			decay: number(1, { min: 0.1, max: 5, step: 0.1 }),
			stride: number(0),
			interval: number(1, { min: 1, max: 10, step: 1 }),
			color: color('#ff6ec7'),
		},
	},
	argTypes: {
		'options.stride': { control: { type: 'number', min: 0, max: 1, step: 0.05 } },
	},
});

export const Instanced = storyObject(InstancedTrailStory, {
	background: '#090d16',
	camera: { position: [0, 2.5, 9], fov: 55 },
	argsOptions: {
		options: {
			width: number(0.8, { min: 0.1, max: 3, step: 0.1 }),
			length: number(6, { min: 1, max: 16, step: 0.5 }),
			decay: number(1, { min: 0.1, max: 4, step: 0.1 }),
			instanceCount: number(24, { min: 4, max: 60, step: 2 }),
		},
	},
});
