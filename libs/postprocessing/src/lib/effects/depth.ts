import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { DepthEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the depth effect.
 */
export type DepthEffectOptions = Partial<NonNullable<ConstructorParameters<typeof DepthEffect>[0]>>;

/**
 * Visualizes the scene's depth buffer.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-depth [options]="{ inverted: true }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-depth',
	template: `
		<ngt-depth-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-depth-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpDepth {
	options = input({} as Omit<DepthEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<DepthEffect>>('effect');

	constructor() {
		extend({ DepthEffect });
	}
}
