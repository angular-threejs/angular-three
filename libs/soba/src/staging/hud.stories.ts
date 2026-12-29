import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, injectStore, NgtArgs } from 'angular-three';
import { NgtsOrthographicCamera } from 'angular-three-soba/cameras';
import { NgtsHUD } from 'angular-three-soba/staging';
import * as THREE from 'three';
import {
	AmbientLight,
	BoxGeometry,
	CylinderGeometry,
	DirectionalLight,
	GridHelper,
	Group,
	Mesh,
	MeshStandardMaterial,
	PointLight,
	TorusKnotGeometry,
} from 'three';
import { storyDecorators, storyObject } from '../setup-canvas';

@Component({
	template: `
		<!-- main scene -->
		<ngt-ambient-light [intensity]="0.55" color="#cbd5e1" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" color="#f8fafc" />
		<ngt-point-light [position]="[-5, 3, 4]" [intensity]="12" [decay]="2" color="#22d3ee" />

		<ngt-mesh #hero [position.y]="0.35">
			<ngt-torus-knot-geometry *args="[1.1, 0.34, 144, 24]" />
			<ngt-mesh-standard-material
				color="#1e293b"
				emissive="#0f172a"
				[emissiveIntensity]="0.4"
				[metalness]="0.78"
				[roughness]="0.22"
			/>
		</ngt-mesh>
		<ngt-grid-helper *args="[14, 14, '#334155', '#1e293b']" [position.y]="-1.5" />

		<!-- overlaid 3d hud scene with corner orientation compass -->
		<ngts-hud [renderPriority]="1">
			<ng-template hudContent>
				<ngts-orthographic-camera [options]="{ makeDefault: true, position: [0, 0, 100] }" />
				<ngt-ambient-light [intensity]="0.85" />
				<ngt-directional-light [position]="[60, 80, 100]" [intensity]="2.2" />

				<ngt-group #compass [position]="compassPosition()">
					<ngt-mesh>
						<ngt-box-geometry *args="[44, 44, 44]" />
						<ngt-mesh-standard-material color="#334155" [roughness]="0.3" [metalness]="0.45" />
					</ngt-mesh>

					<!-- x axis indicator (coral) -->
					<ngt-mesh [position.x]="26" [rotation.z]="-Math.PI / 2">
						<ngt-cylinder-geometry *args="[3, 3, 28, 12]" />
						<ngt-mesh-standard-material color="#f43f5e" emissive="#9f1239" [emissiveIntensity]="0.35" />
					</ngt-mesh>

					<!-- y axis indicator (emerald) -->
					<ngt-mesh [position.y]="26">
						<ngt-cylinder-geometry *args="[3, 3, 28, 12]" />
						<ngt-mesh-standard-material color="#10b981" emissive="#065f46" [emissiveIntensity]="0.35" />
					</ngt-mesh>

					<!-- z axis indicator (cyan) -->
					<ngt-mesh [position.z]="26" [rotation.x]="Math.PI / 2">
						<ngt-cylinder-geometry *args="[3, 3, 28, 12]" />
						<ngt-mesh-standard-material color="#38bdf8" emissive="#0369a1" [emissiveIntensity]="0.35" />
					</ngt-mesh>
				</ngt-group>
			</ng-template>
		</ngts-hud>
	`,
	imports: [NgtArgs, NgtsHUD, NgtsOrthographicCamera],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultHudStory {
	protected readonly Math = Math;

	private store = injectStore();
	private heroRef = viewChild<ElementRef<THREE.Mesh>>('hero');
	private compassRef = viewChild<ElementRef<THREE.Group>>('compass');

	protected compassPosition = computed<[number, number, number]>(() => [
		this.store.size.width() / 2 - 76,
		this.store.size.height() / 2 - 76,
		0,
	]);

	constructor() {
		extend({
			AmbientLight,
			BoxGeometry,
			CylinderGeometry,
			DirectionalLight,
			GridHelper,
			Group,
			Mesh,
			MeshStandardMaterial,
			PointLight,
			TorusKnotGeometry,
		});

		const inverseMatrix = new THREE.Matrix4();
		beforeRender(({ delta }) => {
			const hero = this.heroRef()?.nativeElement;
			if (hero) {
				hero.rotation.x += delta * 0.25;
				hero.rotation.y += delta * 0.45;
			}

			const compass = this.compassRef()?.nativeElement;
			if (compass) {
				inverseMatrix.copy(this.store.snapshot.camera.matrix).invert();
				compass.quaternion.setFromRotationMatrix(inverseMatrix);
			}
		});
	}
}

export default {
	title: 'Staging/HUD',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultHudStory, {
	background: '#070b18',
	lights: false,
	camera: { position: [0, 1.8, 6.2], fov: 48 },
});
