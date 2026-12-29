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
import { NgtsScreenSizer, NgtsScreenSpace } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import {
	AmbientLight,
	BoxGeometry,
	DirectionalLight,
	GridHelper,
	Group,
	Mesh,
	MeshStandardMaterial,
	OctahedronGeometry,
	TorusGeometry,
	TorusKnotGeometry,
} from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" />

		<!-- world-space reference sculpture -->
		<ngt-mesh #hero [position.y]="0.35">
			<ngt-torus-knot-geometry *args="[0.95, 0.28, 128, 24]" />
			<ngt-mesh-standard-material color="#334155" [metalness]="0.7" [roughness]="0.25" />
		</ngt-mesh>
		<ngt-grid-helper *args="[12, 12, '#334155', '#1e293b']" [position.y]="-1.4" />

		<!-- camera-locked badge at fixed depth in front of the camera -->
		<ngts-screen-space [options]="{ depth: depth() }">
			<ngt-group #badge [position]="[-1.65, 1.0, 0]">
				<ngt-mesh>
					<ngt-box-geometry *args="[0.34, 0.34, 0.34]" />
					<ngt-mesh-standard-material
						color="#22d3ee"
						emissive="#0891b2"
						[emissiveIntensity]="0.45"
						[roughness]="0.2"
						[metalness]="0.5"
					/>
				</ngt-mesh>
				<ngt-mesh [rotation.x]="Math.PI / 2">
					<ngt-torus-geometry *args="[0.34, 0.03, 12, 32]" />
					<ngt-mesh-standard-material color="#f8fafc" [roughness]="0.2" [metalness]="0.7" />
				</ngt-mesh>
			</ngt-group>
		</ngts-screen-space>

		<!-- world-anchored marker maintaining constant CSS pixel size while zooming/orbiting -->
		<ngts-screen-sizer [options]="{ scale: pixelScale(), position: [2.2, 0.7, 0] }">
			<ngt-mesh #marker>
				<ngt-octahedron-geometry *args="[0.5, 0]" />
				<ngt-mesh-standard-material
					color="#f43f5e"
					emissive="#be123c"
					[emissiveIntensity]="0.5"
					[roughness]="0.25"
					[metalness]="0.35"
				/>
			</ngt-mesh>
		</ngts-screen-sizer>
	`,
	imports: [NgtArgs, NgtsScreenSpace, NgtsScreenSizer],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class ScreenSpaceAndSizerStory {
	protected readonly Math = Math;

	depth = input(4);
	pixelScale = input(32);

	private heroRef = viewChild<ElementRef<THREE.Mesh>>('hero');
	private badgeRef = viewChild<ElementRef<THREE.Group>>('badge');
	private markerRef = viewChild<ElementRef<THREE.Mesh>>('marker');

	constructor() {
		extend({
			AmbientLight,
			BoxGeometry,
			DirectionalLight,
			GridHelper,
			Group,
			Mesh,
			MeshStandardMaterial,
			OctahedronGeometry,
			TorusGeometry,
			TorusKnotGeometry,
		});

		beforeRender(({ delta }) => {
			const hero = this.heroRef()?.nativeElement;
			if (hero) {
				hero.rotation.y += delta * 0.35;
			}
			const badge = this.badgeRef()?.nativeElement;
			if (badge) {
				badge.rotation.x += delta * 0.6;
				badge.rotation.y += delta * 0.85;
			}
			const marker = this.markerRef()?.nativeElement;
			if (marker) {
				marker.rotation.y -= delta * 1.1;
			}
		});
	}
}

export default {
	title: 'Abstractions/ScreenSpace & ScreenSizer',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(ScreenSpaceAndSizerStory, {
	background: '#080d1c',
	lights: false,
	camera: { position: [0, 1.8, 6.2], fov: 50 },
	argsOptions: {
		depth: number(4, { range: true, min: 2, max: 8, step: 0.25 }),
		pixelScale: number(32, { range: true, min: 12, max: 72, step: 2 }),
	},
});
