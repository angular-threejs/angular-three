import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { FXAAEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the FXAA effect.
 */
export type FXAAEffectOptions = Partial<NonNullable<ConstructorParameters<typeof FXAAEffect>[0]>> & {
	minEdgeThreshold?: number;
	maxEdgeThreshold?: number;
	subpixelQuality?: number;
	samples?: number;
};

/**
 * Applies Fast Approximate Anti-Aliasing (FXAA) to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer [options]="{ multisampling: 0 }">
 *     <ngtp-fxaa />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-fxaa',
	template: `
		<ngt-fXAA-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-fXAA-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpFXAA {
	options = input({} as Omit<FXAAEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<FXAAEffect>>('effect');

	constructor() {
		extend({ FXAAEffect });
	}
}
