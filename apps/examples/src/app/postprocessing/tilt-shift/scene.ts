import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { NgtArgs } from 'angular-three';
import {
	NgtpEffectComposer,
	NgtpEffectGroup,
	NgtpTiltShift,
	NgtpTiltShift2,
	type TiltShift2EffectOptions,
	type TiltShiftEffectOptions,
} from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { BlendFunction } from 'postprocessing';
import { AppTiltShiftCars } from './cars';
import { AppTiltShiftTown } from './town';

export type TiltShiftMode = 'TiltShift' | 'TiltShift2';

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#cfe6f3']" />
		<ngt-fog attach="fog" *args="['#cfe6f3', 50, 90]" />

		<ngt-hemisphere-light *args="['#d6ecff', '#6b7f45', 0.5 * Math.PI]" />
		<ngt-directional-light [position]="[14, 20, 8]" [intensity]="1.1 * Math.PI" color="#fff1d6" [castShadow]="true">
			<ngt-value [rawValue]="-0.0005" attach="shadow.bias" />
			<ngt-vector2 *args="[2048, 2048]" attach="shadow.mapSize" />
			<ngt-orthographic-camera attach="shadow.camera" *args="[-30, 30, 30, -30, 1, 80]" />
		</ngt-directional-light>

		<ngts-orbit-controls [options]="orbitOptions" />

		<app-tilt-shift-town />
		<app-tilt-shift-cars />

		<ngtp-effect-composer>
			<ngtp-effect-group [enabled]="enabled() && mode() === 'TiltShift'">
				<ngtp-tilt-shift [blendFunction]="BlendFunction.NORMAL" [options]="tiltShiftOptions()" />
			</ngtp-effect-group>
			<ngtp-effect-group [enabled]="enabled() && mode() === 'TiltShift2'">
				<ngtp-tilt-shift2 [options]="tiltShift2Options()" />
			</ngtp-effect-group>
		</ngtp-effect-composer>
	`,
	imports: [
		NgtArgs,
		NgtsOrbitControls,
		NgtpEffectComposer,
		NgtpEffectGroup,
		NgtpTiltShift,
		NgtpTiltShift2,
		AppTiltShiftTown,
		AppTiltShiftCars,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SceneGraph {
	protected readonly Math = Math;
	protected readonly BlendFunction = BlendFunction;
	protected readonly orbitOptions = {
		autoRotate: true,
		autoRotateSpeed: 0.3,
		minPolarAngle: Math.PI / 6,
		maxPolarAngle: Math.PI / 3,
		minDistance: 20,
		maxDistance: 55,
	};

	enabled = input(true);
	mode = input<TiltShiftMode>('TiltShift');
	tiltShiftOptions = input<Omit<TiltShiftEffectOptions, 'blendFunction'>>({});
	tiltShift2Options = input<Omit<TiltShift2EffectOptions, 'blendFunction'>>({});
}
