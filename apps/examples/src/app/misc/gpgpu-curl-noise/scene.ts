import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { NgtsOrbitControls, type NgtsOrbitControlsOptions } from 'angular-three-soba/controls';
import { NgtsCameraShake, type NgtsCameraShakeOptions } from 'angular-three-soba/staging';
import { CurlParticles } from './particles';

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color *args="['#181820']" attach="background" />

		<ngts-orbit-controls [options]="orbitOptions" />
		<ngts-camera-shake [options]="shakeOptions" />

		<app-curl-particles [focus]="focus()" [speed]="speed()" [aperture]="aperture()" [fov]="fov()" [curl]="curl()" />
	`,
	imports: [NgtArgs, NgtsOrbitControls, NgtsCameraShake, CurlParticles],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SceneGraph {
	focus = input(5.1);
	speed = input(100);
	aperture = input(1.8);
	fov = input(20);
	curl = input(0.25);

	protected readonly orbitOptions: Partial<NgtsOrbitControlsOptions> = {
		makeDefault: true,
		autoRotate: true,
		autoRotateSpeed: 0.5,
		zoomSpeed: 0.1,
	};

	protected readonly shakeOptions: NgtsCameraShakeOptions = {
		yawFrequency: 1,
		maxYaw: 0.05,
		pitchFrequency: 1,
		maxPitch: 0.05,
		rollFrequency: 0.5,
		maxRoll: 0.5,
		intensity: 0.2,
	};
}
