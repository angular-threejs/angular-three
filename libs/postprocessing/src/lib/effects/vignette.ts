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
import { VignetteEffect, VignetteTechnique } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the vignette effect.
 */
export type VignetteEffectOptions = Partial<NonNullable<ConstructorParameters<typeof VignetteEffect>[0]>>;

/**
 * Applies a vignette darkening effect to the edges of the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-vignette [options]="{ darkness: 0.5, offset: 0.3 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-vignette',
	template: `
		<ngt-vignette-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-vignette-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpVignette {
	options = input({} as Omit<VignetteEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<VignetteEffect>>('effect');

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {
			technique: opts.technique ?? (opts.eskil ? VignetteTechnique.ESKIL : VignetteTechnique.DEFAULT),
		};
		if (opts.offset !== undefined) params['offset'] = opts.offset;
		if (opts.darkness !== undefined) params['darkness'] = opts.darkness;
		return params;
	});

	constructor() {
		extend({ VignetteEffect });
	}
}
