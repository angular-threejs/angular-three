import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { ColorDepthEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the color depth effect.
 */
export type ColorDepthEffectOptions = Partial<NonNullable<ConstructorParameters<typeof ColorDepthEffect>[0]>>;

/**
 * Reduces the color bit depth of the scene for a posterized look.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-color-depth [options]="{ bits: 4 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-color-depth',
	template: `
		<ngt-color-depth-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-color-depth-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpColorDepth {
	options = input({} as Omit<ColorDepthEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<ColorDepthEffect>>('effect');

	protected parameters = computed(() => {
		const { bits } = this.options();
		return bits !== undefined ? { bitDepth: bits } : {};
	});

	constructor() {
		extend({ ColorDepthEffect });
	}
}
