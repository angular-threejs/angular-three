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
import { ToneMappingEffect, ToneMappingMode } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the tone mapping effect.
 */
export type ToneMappingEffectOptions = NonNullable<ConstructorParameters<typeof ToneMappingEffect>[0]>;

/**
 * Applies HDR-to-LDR tone mapping to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-tone-mapping [options]="{ mode: ToneMappingMode.ACES_FILMIC }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-tone-mapping',
	template: `
		<ngt-tone-mapping-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-tone-mapping-effect>
	`,
	imports: [NgtpEffectBlendMode],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpToneMapping {
	options = input({} as Omit<ToneMappingEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<ToneMappingEffect>>('effect');

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		// never assign adaptive: false because ToneMappingEffect.adaptive setter switches AGX to REINHARD2
		const mode = opts.mode ?? (opts.adaptive ? ToneMappingMode.REINHARD2_ADAPTIVE : undefined);
		if (mode !== undefined) params['mode'] = mode;

		const whitePoint = opts.whitePoint ?? opts.maxLuminance;
		if (whitePoint !== undefined) params['whitePoint'] = whitePoint;

		if (opts.middleGrey !== undefined) params['middleGrey'] = opts.middleGrey;
		if (opts.averageLuminance !== undefined) params['averageLuminance'] = opts.averageLuminance;
		if (opts.resolution !== undefined) params['resolution'] = opts.resolution;
		if (opts.minLuminance !== undefined) params['adaptiveLuminanceMaterial.minLuminance'] = opts.minLuminance;
		if (opts.adaptationRate !== undefined) params['adaptiveLuminanceMaterial.adaptationRate'] = opts.adaptationRate;

		return params;
	});

	constructor() {
		extend({ ToneMappingEffect });
	}
}
