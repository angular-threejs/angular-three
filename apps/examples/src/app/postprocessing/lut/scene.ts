import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	computed,
	effect,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { NgtArgs, injectStore } from 'angular-three';
import { type LUTOptions, NgtpEffectComposer, NgtpLUT } from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { BlendFunction } from 'postprocessing';
import { Island } from './island';
import { type Grade, createLUTs } from './luts';
import { HORIZON, SUN_DIRECTION, Surroundings } from './surroundings';

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-fog *args="[horizon, 45, 120]" attach="fog" />

		<ngt-hemisphere-light *args="['#9db7e8', '#4a3b2a', hemisphereIntensity]" />

		<ngt-directional-light [castShadow]="true" color="#ffb36b" [position]="sunPosition" [intensity]="sunIntensity">
			<ngt-value [rawValue]="-0.0005" attach="shadow.bias" />
			<ngt-vector2 *args="[2048, 2048]" attach="shadow.mapSize" />
			<ngt-orthographic-camera *args="[-22, 22, 22, -22, 20, 110]" attach="shadow.camera" />
		</ngt-directional-light>

		<app-lut-surroundings />
		<app-lut-island />

		<ngts-orbit-controls [options]="orbitOptions" />

		<ngtp-effect-composer>
			<ngtp-lut [options]="lutOptions()" />
		</ngtp-effect-composer>
	`,
	imports: [NgtArgs, NgtsOrbitControls, NgtpEffectComposer, NgtpLUT, Surroundings, Island],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'experience-postprocessing-lut' },
})
export class SceneGraph {
	grade = input<Grade>('Teal & orange');
	opacity = input(1);
	tetrahedral = input(true);

	protected readonly Math = Math;
	protected readonly horizon = HORIZON;
	protected readonly hemisphereIntensity = 0.5 * Math.PI;
	protected readonly sunIntensity = 2 * Math.PI;
	protected readonly sunPosition: [number, number, number] = SUN_DIRECTION.clone().multiplyScalar(60).toArray();
	protected readonly orbitOptions = {
		target: [0, 1.5, 0] as [number, number, number],
		autoRotate: true,
		autoRotateSpeed: 0.3,
		enablePan: false,
		minDistance: 15,
		maxDistance: 50,
		maxPolarAngle: Math.PI / 2.15,
	};

	private readonly luts = createLUTs();
	private readonly store = injectStore();
	private readonly lutComponent = viewChild(NgtpLUT);

	protected readonly lutOptions = computed<LUTOptions>(() => ({
		lut: this.luts[this.grade()],
		blendFunction: BlendFunction.NORMAL,
		tetrahedralInterpolation: this.tetrahedral(),
	}));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			for (const lut of Object.values(this.luts)) {
				lut.dispose();
			}
		});

		effect(() => {
			const lutComponent = this.lutComponent();
			if (!lutComponent?.options().lut) return;

			const lutEffect = lutComponent.effect();
			lutEffect.blendMode.opacity.value = this.opacity();
			this.store.snapshot.invalidate();
		});
	}
}
