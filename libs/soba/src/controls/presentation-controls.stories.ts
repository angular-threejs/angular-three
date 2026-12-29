import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { Meta } from '@storybook/angular';
import { extend, NgtArgs } from 'angular-three';
import { NgtsRoundedBoxGeometry } from 'angular-three-soba/abstractions';
import { NgtsPresentationControls, NgtsPresentationControlsOptions } from 'angular-three-soba/controls';
import {
	AmbientLight,
	DirectionalLight,
	Group,
	Mesh,
	MeshStandardMaterial,
	OctahedronGeometry,
	PointLight,
	TorusGeometry,
} from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.55" color="#cbd5e1" />
		<ngt-directional-light [position]="[5, 7, 5]" [intensity]="2.2" color="#f8fafc" />
		<ngt-point-light [position]="[-4, 2, 4]" [intensity]="12" [decay]="2" color="#38bdf8" />
		<ngt-point-light [position]="[4, -2, -3]" [intensity]="10" [decay]="2" color="#f43f5e" />

		<ngts-presentation-controls [options]="controlOptions()">
			<ngt-group>
				<!-- sculpted rounded pedestal -->
				<ngt-mesh [position.y]="-0.95">
					<ngts-rounded-box-geometry
						[options]="{ width: 2.1, height: 0.36, depth: 2.1, radius: 0.08, smoothness: 5 }"
					/>
					<ngt-mesh-standard-material color="#1e293b" [metalness]="0.7" [roughness]="0.25" />
				</ngt-mesh>

				<!-- central crystalline monolith -->
				<ngt-mesh [position.y]="0.25">
					<ngt-octahedron-geometry *args="[0.85, 0]" />
					<ngt-mesh-standard-material
						color="#38bdf8"
						emissive="#0284c7"
						[emissiveIntensity]="0.35"
						[metalness]="0.65"
						[roughness]="0.16"
					/>
				</ngt-mesh>

				<!-- twin tilted gimbal rings -->
				<ngt-mesh [position.y]="0.25" [rotation]="[Math.PI / 3, 0.25, 0]">
					<ngt-torus-geometry *args="[1.28, 0.045, 16, 64]" />
					<ngt-mesh-standard-material color="#e2e8f0" [metalness]="0.85" [roughness]="0.18" />
				</ngt-mesh>
				<ngt-mesh [position.y]="0.25" [rotation]="[-Math.PI / 3, -0.35, 0.4]">
					<ngt-torus-geometry *args="[1.48, 0.032, 16, 64]" />
					<ngt-mesh-standard-material
						color="#f43f5e"
						emissive="#be123c"
						[emissiveIntensity]="0.35"
						[metalness]="0.7"
						[roughness]="0.2"
					/>
				</ngt-mesh>
			</ngt-group>
		</ngts-presentation-controls>
	`,
	imports: [NgtArgs, NgtsPresentationControls, NgtsRoundedBoxGeometry],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultPresentationControlsStory {
	protected readonly Math = Math;

	global = input(true);
	snap = input(true);
	zoom = input(1.15);
	speed = input(1.2);
	damping = input(0.25);

	protected controlOptions = computed<Partial<NgtsPresentationControlsOptions>>(() => ({
		global: this.global(),
		snap: this.snap(),
		zoom: this.zoom(),
		speed: this.speed(),
		damping: this.damping(),
		polar: [-0.4, 0.5],
		azimuth: [-1, 1],
	}));

	constructor() {
		extend({
			AmbientLight,
			DirectionalLight,
			Group,
			Mesh,
			MeshStandardMaterial,
			OctahedronGeometry,
			PointLight,
			TorusGeometry,
		});
	}
}

export default {
	title: 'Controls/PresentationControls',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultPresentationControlsStory, {
	background: '#060a16',
	lights: false,
	controls: null,
	camera: { position: [0, 0.8, 5.2], fov: 46 },
	argsOptions: {
		global: true,
		snap: true,
		zoom: number(1.15, { range: true, min: 0.8, max: 1.5, step: 0.05 }),
		speed: number(1.2, { range: true, min: 0.25, max: 3, step: 0.1 }),
		damping: number(0.25, { range: true, min: 0.05, max: 0.8, step: 0.05 }),
	},
});
