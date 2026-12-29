import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { extend } from 'angular-three';
import { NgtsRoundedBox, NgtsRoundedBoxGeometry } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { Mesh, MeshStandardMaterial, SpotLight } from 'three';
import { number, storyDecorators, storyObject, turnable } from '../setup-canvas';

@Component({
	template: `
		@if (solid()) {
			<ngt-spot-light [position]="35" [intensity]="2 * Math.PI" [decay]="0" />
		}

		<ngts-rounded-box
			[options]="{ width: width(), height: height(), depth: depth(), radius: radius(), smoothness: smoothness() }"
		>
			<ngt-mesh-phong-material color="#f3f3f3" [wireframe]="!solid()" />
		</ngts-rounded-box>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtsRoundedBox],
})
class DefaultRoundedBoxStory {
	width = input(25);
	height = input(25);
	depth = input(25);
	radius = input(1);
	smoothness = input(5);
	solid = input(false);

	roundedBox = viewChild.required(NgtsRoundedBox);

	constructor() {
		turnable(() => this.roundedBox().meshRef());
	}

	protected readonly Math = Math;
}

export default {
	title: 'Abstractions/RoundedBox',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultRoundedBoxStory, {
	camera: { position: [-30, 30, 30] },
	argsOptions: {
		width: number(25, { range: true, min: 1, max: 100, step: 1 }),
		height: number(25, { range: true, min: 1, max: 100, step: 1 }),
		depth: number(25, { range: true, min: 1, max: 100, step: 1 }),
		radius: number(1, { range: true, min: 0, max: 10, step: 0.1 }),
		smoothness: number(5, { range: true, min: 0, max: 10, step: 0.1 }),
		solid: false,
	},
});

export const Solid = storyObject(DefaultRoundedBoxStory, {
	camera: { position: [-30, 30, 30] },
	argsOptions: {
		width: number(25, { range: true, min: 1, max: 100, step: 1 }),
		height: number(25, { range: true, min: 1, max: 100, step: 1 }),
		depth: number(25, { range: true, min: 1, max: 100, step: 1 }),
		radius: number(8, { range: true, min: 0, max: 10, step: 0.1 }),
		smoothness: number(5, { range: true, min: 0, max: 10, step: 0.1 }),
		solid: true,
	},
});

@Component({
	template: `
		<ngt-spot-light [position]="35" [intensity]="2 * Math.PI" [decay]="0" />

		<ngt-mesh #mesh>
			<ngts-rounded-box-geometry
				[options]="{
					width: width(),
					height: height(),
					depth: depth(),
					radius: radius(),
					smoothness: smoothness(),
				}"
			/>
			<ngt-mesh-standard-material
				color="#38bdf8"
				[roughness]="0.25"
				[metalness]="0.45"
				[wireframe]="wireframe()"
			/>
		</ngt-mesh>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtsRoundedBoxGeometry],
})
class GeometryOnlyRoundedBoxStory {
	protected readonly Math = Math;

	width = input(24);
	height = input(18);
	depth = input(14);
	radius = input(3);
	smoothness = input(5);
	wireframe = input(false);

	private meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

	constructor() {
		extend({ Mesh, MeshStandardMaterial, SpotLight });
		turnable(() => this.meshRef());
	}
}

export const GeometryOnly = storyObject(GeometryOnlyRoundedBoxStory, {
	camera: { position: [-30, 26, 30] },
	argsOptions: {
		width: number(24, { range: true, min: 4, max: 60, step: 1 }),
		height: number(18, { range: true, min: 4, max: 60, step: 1 }),
		depth: number(14, { range: true, min: 4, max: 60, step: 1 }),
		radius: number(3, { range: true, min: 0, max: 10, step: 0.25 }),
		smoothness: number(5, { range: true, min: 1, max: 10, step: 1 }),
		wireframe: false,
	},
});
