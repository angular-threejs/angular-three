import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { BlendFunction, ScanlineEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode, provideDefaultEffectOptions } from '../effect';

/**
 * Configuration options for the scanline effect.
 */
export type ScanlineEffectOptions = Partial<NonNullable<ConstructorParameters<typeof ScanlineEffect>[0]>> & {
	scrollSpeed?: number;
};

const defaultOptions: Omit<ScanlineEffectOptions, 'blendFunction'> = {
	density: 1.25,
};

/**
 * Applies a CRT scanline effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-scanline [options]="{ density: 2.0 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-scanline',
	template: `
		<ngt-scanline-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-scanline-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.OVERLAY })],
})
export class NgtpScanline {
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	effectRef = viewChild<ElementRef<ScanlineEffect>>('effect');

	constructor() {
		extend({ ScanlineEffect });
	}
}
