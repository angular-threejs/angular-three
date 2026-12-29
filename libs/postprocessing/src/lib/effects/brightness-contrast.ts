import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { BrightnessContrastEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the brightness/contrast effect.
 */
export type BrightnessEffectOptions = NonNullable<ConstructorParameters<typeof BrightnessContrastEffect>[0]>;

/**
 * Applies brightness and contrast adjustments to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-brightness-contrast [options]="{ brightness: 0.1, contrast: 0.2 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-brightness-contrast',
	template: `
		<ngt-brightness-contrast-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-brightness-contrast-effect>
	`,
	imports: [NgtpEffectBlendMode],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpBrightnessContrast {
	options = input({} as Omit<BrightnessEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<BrightnessContrastEffect>>('effect');

	constructor() {
		extend({ BrightnessContrastEffect });
	}
}
