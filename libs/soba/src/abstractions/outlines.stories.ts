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
import { NgtsOutlines, NgtsOutlinesOptions } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { AmbientLight, DirectionalLight, GridHelper, Mesh, MeshStandardMaterial, TorusKnotGeometry } from 'three';
import { color, number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" />
		<ngt-directional-light [position]="[5, 6, 5]" [intensity]="1.8" />

		<!-- Indexed geometry (TorusKnotGeometry) -->
		<ngt-mesh #torusKnot [position]="[-2.1, 0.3, 0]">
			<ngt-torus-knot-geometry *args="[0.85, 0.28, 128, 24]" />
			<ngt-mesh-standard-material color="#ff6b6b" [roughness]="0.35" [metalness]="0.15" />
			<ngts-outlines [options]="effectiveOptions()" />
		</ngt-mesh>

		<!-- Non-indexed geometry (IcosahedronGeometry is non-indexed by default) -->
		<ngt-mesh #icosahedron [position]="[2.1, 0.3, 0]" [geometry]="nonIndexedGeometry">
			<ngt-mesh-standard-material color="#ffd93d" [roughness]="0.4" [metalness]="0.1" [flatShading]="true" />
			<ngts-outlines [options]="effectiveOptions()" />
		</ngt-mesh>

		<ngt-grid-helper *args="[12, 12, '#334155', '#1e293b']" [position]="[0, -1.8, 0]" />
	`,
	imports: [NgtArgs, NgtsOutlines],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultOutlinesStory {
	options = input({} as NgtsOutlinesOptions);

	protected effectiveOptions = computed<NgtsOutlinesOptions>(() => {
		const opts = this.options();
		if (opts.screenspace && (opts.thickness ?? 0.05) < 1) {
			return { ...opts, thickness: Math.max(2, (opts.thickness ?? 0.05) * 80) };
		}
		return opts;
	});

	protected nonIndexedGeometry = new THREE.IcosahedronGeometry(1.1, 0);

	private torusKnotRef = viewChild<ElementRef<THREE.Mesh>>('torusKnot');
	private icosahedronRef = viewChild<ElementRef<THREE.Mesh>>('icosahedron');

	constructor() {
		extend({ AmbientLight, DirectionalLight, GridHelper, Mesh, MeshStandardMaterial, TorusKnotGeometry });

		inject(DestroyRef).onDestroy(() => {
			this.nonIndexedGeometry.dispose();
		});

		beforeRender(({ delta }) => {
			const torus = this.torusKnotRef()?.nativeElement;
			if (torus) {
				torus.rotation.x += delta * 0.45;
				torus.rotation.y += delta * 0.6;
			}
			const ico = this.icosahedronRef()?.nativeElement;
			if (ico) {
				ico.rotation.x -= delta * 0.35;
				ico.rotation.y += delta * 0.55;
			}
		});
	}
}

export default {
	title: 'Abstractions/Outlines',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultOutlinesStory, {
	background: '#11131a',
	lights: false,
	camera: { position: [0, 1.8, 7], fov: 50 },
	argsOptions: {
		options: {
			color: color('#00e5ff'),
			thickness: number(0.05, { min: 0.01, max: 0.2, step: 0.01 }),
			opacity: number(1, { min: 0.1, max: 1, step: 0.05 }),
			transparent: false,
			screenspace: false,
			angle: number(Math.PI, { min: 0, max: Math.PI, step: 0.1 }),
		},
	},
});

export const Screenspace = storyObject(DefaultOutlinesStory, {
	background: '#11131a',
	lights: false,
	camera: { position: [0, 1.8, 7], fov: 50 },
	argsOptions: {
		options: {
			color: color('#ff6ec7'),
			thickness: number(4, { min: 1, max: 16, step: 0.5 }),
			opacity: number(1, { min: 0.1, max: 1, step: 0.05 }),
			transparent: false,
			screenspace: true,
			angle: number(Math.PI, { min: 0, max: Math.PI, step: 0.1 }),
		},
	},
});
