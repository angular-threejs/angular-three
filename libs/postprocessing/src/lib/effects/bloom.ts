import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	effect,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { NgtArgs, extend, pick } from 'angular-three';
import { BlendFunction, BloomEffect, BloomEffectOptions } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode, provideDefaultEffectOptions } from '../effect';
import { areOptionsEqual } from '../pass-utils';
import { applyResolution, buildBloomParameters, syncBloomLuminance } from './live-helpers';

/**
 * Applies a bloom glow postprocessing effect to bright areas of the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-bloom [options]="{ intensity: 1, luminanceThreshold: 0.9 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-bloom',
	template: `
		<ngt-bloom-effect #effect *args="[ctorArgs()]" [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-bloom-effect>
	`,
	imports: [NgtArgs, NgtpEffectBlendMode],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.ADD })],
})
export class NgtpBloom {
	options = input({} as Omit<BloomEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<BloomEffect>>('effect');

	protected ctorArgs = pick(this.options, ['mipmapBlur'], areOptionsEqual);
	protected parameters = computed(() => buildBloomParameters(this.options()));

	constructor() {
		extend({ BloomEffect });

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;
			const opts = this.options();
			const resolutionChanged = applyResolution(eff.resolution, opts, 0.5);
			const luminanceChanged = syncBloomLuminance(eff, opts);
			if (resolutionChanged || luminanceChanged) {
				this.hostEffect.invalidate()();
			}
		});
	}
}
