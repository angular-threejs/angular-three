import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { Meta } from '@storybook/angular';
import { extend, NgtArgs } from 'angular-three';
import { NgtsResize, NgtsResizeOptions } from 'angular-three-soba/staging';
import {
	AmbientLight,
	BoxGeometry,
	CylinderGeometry,
	DirectionalLight,
	GridHelper,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	SphereGeometry,
} from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" />

		<!-- wireframe reference cage matching target size -->
		<ngt-mesh>
			<ngt-box-geometry *args="[into(), into(), into()]" />
			<ngt-mesh-basic-material color="#38bdf8" wireframe transparent [opacity]="0.55" />
		</ngt-mesh>

		<!-- asymmetric off-center sculpture automatically normalized into target bounds -->
		<ngts-resize [options]="resizeOptions()">
			<ngt-mesh [position]="[1.5, 0.5, 0.25]">
				<ngt-box-geometry *args="[5.2, 1.1, 1.8]" />
				<ngt-mesh-standard-material color="#334155" [metalness]="0.55" [roughness]="0.3" />
			</ngt-mesh>
			<ngt-mesh [position]="[3.2, 2.4, -0.25]">
				<ngt-cylinder-geometry *args="[0.65, 0.9, 3.2, 24]" />
				<ngt-mesh-standard-material color="#6366f1" [metalness]="0.4" [roughness]="0.25" />
			</ngt-mesh>
			<ngt-mesh [position]="[-0.6, 2.2, 0.65]">
				<ngt-sphere-geometry *args="[0.9, 28, 28]" />
				<ngt-mesh-standard-material color="#f43f5e" [metalness]="0.35" [roughness]="0.2" />
			</ngt-mesh>
		</ngts-resize>

		<ngt-grid-helper *args="[10, 10, '#334155', '#1e293b']" [position.y]="-2" />
	`,
	imports: [NgtArgs, NgtsResize],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultResizeStory {
	into = input(2);
	center = input(true);

	protected resizeOptions = computed<Partial<NgtsResizeOptions>>(() => ({
		into: this.into(),
		center: this.center(),
	}));

	constructor() {
		extend({
			AmbientLight,
			BoxGeometry,
			CylinderGeometry,
			DirectionalLight,
			GridHelper,
			Mesh,
			MeshBasicMaterial,
			MeshStandardMaterial,
			SphereGeometry,
		});
	}
}

export default {
	title: 'Staging/Resize',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultResizeStory, {
	background: '#070b18',
	lights: false,
	camera: { position: [3.2, 2.4, 4.8], fov: 48 },
	argsOptions: {
		into: number(2, { range: true, min: 0.75, max: 3.5, step: 0.25 }),
		center: true,
	},
});
