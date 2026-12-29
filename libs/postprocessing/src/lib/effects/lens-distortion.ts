import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { NgtVector2, extend } from 'angular-three';
import { LensDistortionEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the lens distortion effect.
 */
export interface NgtpLensDistortionOptions {
	/** Radial distortion coefficients. @default [0, 0] */
	distortion?: NgtVector2;
	/** Center point in normalized coordinates. @default [0, 0] */
	principalPoint?: NgtVector2;
	/** Focal length along each axis. @default [1, 1] */
	focalLength?: NgtVector2;
	/** Skew factor in radians. @default 0 */
	skew?: number;
}

/**
 * Applies barrel or pincushion radial lens distortion to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-lens-distortion [options]="{ distortion: [0.1, 0.1] }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-lens-distortion',
	template: `
		<ngt-lens-distortion-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-lens-distortion-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpLensDistortion {
	options = input({} as NgtpLensDistortionOptions);
	effectRef = viewChild<ElementRef<LensDistortionEffect>>('effect');

	constructor() {
		extend({ LensDistortionEffect });
	}
}
