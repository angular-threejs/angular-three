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
import { NgtsStars, NgtsStarsOptions } from 'angular-three-soba/staging';
import * as THREE from 'three';
import {
	AmbientLight,
	DirectionalLight,
	Group,
	Mesh,
	MeshStandardMaterial,
	PointLight,
	SphereGeometry,
	TorusGeometry,
} from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.25" color="#6b7db3" />
		<ngt-directional-light [position]="[-6, 4, -5]" [intensity]="2.4" color="#7dd3fc" />
		<ngt-point-light [position]="[5, 3, 5]" [intensity]="2.2" [decay]="0" color="#f5d0fe" />

		<ngts-stars [options]="options()" />

		<ngt-group #planetGroup>
			<ngt-mesh>
				<ngt-sphere-geometry *args="[1.4, 48, 48]" />
				<ngt-mesh-standard-material
					color="#312e81"
					emissive="#4f46e5"
					[emissiveIntensity]="0.45"
					[roughness]="0.35"
					[metalness]="0.25"
				/>
			</ngt-mesh>

			<ngt-mesh [rotation]="[Math.PI / 2.4, 0.25, 0]">
				<ngt-torus-geometry *args="[2.25, 0.04, 16, 96]" />
				<ngt-mesh-standard-material
					color="#38bdf8"
					emissive="#38bdf8"
					[emissiveIntensity]="1.2"
					[roughness]="0.2"
					[metalness]="0.8"
				/>
			</ngt-mesh>
		</ngt-group>
	`,
	imports: [NgtArgs, NgtsStars],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultStarsStory {
	protected readonly Math = Math;

	options = input({} as NgtsStarsOptions);

	private planetGroupRef = viewChild<ElementRef<THREE.Group>>('planetGroup');

	constructor() {
		extend({
			AmbientLight,
			DirectionalLight,
			Group,
			Mesh,
			MeshStandardMaterial,
			PointLight,
			SphereGeometry,
			TorusGeometry,
		});

		beforeRender(({ delta }) => {
			const group = this.planetGroupRef()?.nativeElement;
			if (!group) return;
			group.rotation.y += delta * 0.25;
			group.rotation.x = Math.sin(group.rotation.y * 0.5) * 0.12;
		});
	}
}

export default {
	title: 'Staging/Stars',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultStarsStory, {
	background: '#050714',
	lights: false,
	camera: { position: [0, 2, 10], fov: 60 },
	argsOptions: {
		options: {
			radius: number(100, { min: 20, max: 200, step: 5 }),
			depth: number(50, { min: 10, max: 120, step: 5 }),
			count: number(5000, { min: 500, max: 10000, step: 500 }),
			factor: number(4, { min: 1, max: 10, step: 0.5 }),
			saturation: number(0.3, { min: 0, max: 1, step: 0.05 }),
			fade: true,
			speed: number(1, { min: 0, max: 5, step: 0.25 }),
		},
	},
});
