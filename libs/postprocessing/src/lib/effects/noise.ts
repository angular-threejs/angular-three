import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { BlendFunction, NoiseEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode, provideDefaultEffectOptions } from '../effect';

/**
 * Configuration options for the noise effect.
 */
export type NoiseEffectOptions = Partial<NonNullable<ConstructorParameters<typeof NoiseEffect>[0]>>;

/**
 * Applies a noise/grain effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-noise [options]="{ premultiply: true }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-noise',
	template: `
		<ngt-noise-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-noise-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.COLOR_DODGE })],
})
export class NgtpNoise {
	options = input({} as Omit<NoiseEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<NoiseEffect>>('effect');

	constructor() {
		extend({ NoiseEffect });
	}
}
