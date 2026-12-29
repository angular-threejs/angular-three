import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	inject,
	input,
	output,
} from '@angular/core';
import { injectStore, NgtArgs } from 'angular-three';
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import { NgtpN8AO, type NgtpN8AOOptions } from 'angular-three-postprocessing/n8ao';
import { NgtrPhysics, type NgtrPhysicsOptions } from 'angular-three-rapier';
import { NgtsEnvironment, NgtsLightformer } from 'angular-three-soba/staging';
import * as THREE from 'three';
import { ConnectorAssembly } from './assembly';
import { createRoundedCrossGeometry } from './connector-geometry';

@Component({
	selector: 'app-lusion-connectors-scene',
	template: `
		<ngt-color attach="background" *args="['#141622']" />

		<ngt-ambient-light [intensity]="0.4" />
		<ngt-spot-light [position]="[10, 10, 10]" [angle]="0.15" [penumbra]="1" [intensity]="10" [decay]="0" castShadow>
			<ngt-vector2 *args="[1024, 1024]" attach="shadow.mapSize" />
			<ngt-value [rawValue]="-0.0005" attach="shadow.bias" />
		</ngt-spot-light>

		<ngts-environment [options]="environmentOptions">
			<ng-template>
				<ngts-lightformer
					[options]="{
						form: 'circle',
						intensity: 4,
						rotation: [Math.PI / 2, 0, 0],
						position: [0, 5, -9],
						scale: 2,
					}"
				/>
				<ngts-lightformer
					[options]="{
						form: 'ring',
						intensity: 2,
						rotation: [0, Math.PI / 2, 0],
						position: [-5, 1, -1],
						scale: 2,
					}"
				/>
				<ngts-lightformer
					[options]="{
						form: 'ring',
						intensity: 2,
						rotation: [0, -Math.PI / 2, 0],
						position: [10, 1, 0],
						scale: 8,
					}"
				/>
				<ngts-lightformer
					[options]="{
						form: 'circle',
						intensity: 2,
						rotation: [-Math.PI / 2, 0, 0],
						position: [0, -5, 0],
						scale: 4,
					}"
				/>
			</ng-template>
		</ngts-environment>

		<ngtr-physics [options]="physicsOptions()">
			<ng-template>
				<app-connector-assembly
					[geometry]="crossGeometry"
					[accentColor]="accentColor()"
					[attraction]="attraction()"
					[paused]="paused()"
					[glassThickness]="glassThickness()"
					[glassRoughness]="glassRoughness()"
					[chromaticAberration]="chromaticAberration()"
					[pointerOffset]="pointerOffset()"
					[joltSeq]="joltSeq()"
					[resetSeq]="resetSeq()"
				/>
			</ng-template>
		</ngtr-physics>

		<ngt-mesh [position.z]="-6" (click)="accentCycle.emit()">
			<ngt-plane-geometry *args="[60, 40]" />
			<ngt-mesh-basic-material transparent [opacity]="0" [depthWrite]="false" [colorWrite]="false" />
		</ngt-mesh>

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-n8ao [enabled]="n8aoEnabled()" [options]="n8aoOptions()" />
		</ngtp-effect-composer>
	`,
	imports: [NgtArgs, NgtsEnvironment, NgtsLightformer, NgtrPhysics, ConnectorAssembly, NgtpEffectComposer, NgtpN8AO],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LusionConnectorsScene {
	protected readonly Math = Math;

	accentColor = input.required<string>();
	attraction = input(0.2);
	paused = input(false);
	n8aoEnabled = input(true);
	aoIntensity = input(4);
	aoRadius = input(1.6);
	glassThickness = input(0.2);
	glassRoughness = input(0.08);
	chromaticAberration = input(0.1);
	pointerOffset = input<[number, number]>([0, 0]);
	joltSeq = input(0);
	resetSeq = input(0);

	accentCycle = output<void>();

	protected readonly crossGeometry = createRoundedCrossGeometry();
	protected readonly environmentOptions = { resolution: 256, frames: 2 };
	protected readonly composerOptions = { enableNormalPass: false, multisampling: 8 };

	private readonly store = injectStore();
	private readonly aoColor = new THREE.Color('#000000');

	protected readonly physicsOptions = computed<Partial<NgtrPhysicsOptions>>(() => ({
		gravity: [0, 0, 0],
		paused: this.paused(),
	}));

	protected readonly n8aoOptions = computed<Partial<NgtpN8AOOptions>>(() => ({
		halfRes: true,
		distanceFalloff: 1,
		aoRadius: this.aoRadius(),
		intensity: this.aoIntensity(),
		color: this.aoColor,
	}));

	constructor() {
		inject(DestroyRef).onDestroy(() => this.crossGeometry.dispose());

		// fit camera distance to viewport aspect so all 14 connectors stay framed on desktop and narrow portrait phones
		effect(() => {
			const { width, height } = this.store.size();
			const camera = this.store.camera();
			if (!width || !height || !(camera instanceof THREE.PerspectiveCamera)) return;

			const aspect = width / height;
			const tanHalfY = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
			const fitY = 4.95 / tanHalfY + 1.8;
			const fitX = 4.35 / (tanHalfY * aspect) + 1.8;
			camera.position.z = Math.max(22, fitY, fitX);
			camera.updateProjectionMatrix();
			this.store.snapshot.invalidate();
		});
	}
}
