import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { BlendFunction, ColorAverageEffect } from 'postprocessing';
import { NgtpEffect } from '../effect';

/**
 * Configuration options for the color average effect.
 */
export interface ColorAverageEffectOptions {
	blendFunction?: BlendFunction;
}

/**
 * Converts the scene to grayscale by averaging color channels.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-color-average />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-color-average',
	template: `
		<ngt-color-average-effect #effect [parameters]="parameters()">
			<ng-content />
		</ngt-color-average-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpColorAverage {
	options = input({} as ColorAverageEffectOptions);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<ColorAverageEffect>>('effect');

	protected parameters = computed(() => {
		const params: Record<string, unknown> = {
			'blendMode.blendFunction':
				this.hostEffect.blendFunction() ?? this.options().blendFunction ?? BlendFunction.NORMAL,
		};
		const opacity = this.hostEffect.opacity();
		if (opacity !== undefined) params['blendMode.opacity.value'] = opacity;
		return params;
	});

	constructor() {
		extend({ ColorAverageEffect });
	}
}
