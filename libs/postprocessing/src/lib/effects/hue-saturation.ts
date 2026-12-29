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
import { extend } from 'angular-three';
import { HueSaturationEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the hue/saturation effect.
 */
export type HueSaturationEffectOptions = Partial<NonNullable<ConstructorParameters<typeof HueSaturationEffect>[0]>>;

/**
 * Applies hue and saturation adjustments to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-hue-saturation [options]="{ hue: 0.5, saturation: 0.2 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-hue-saturation',
	template: `
		<ngt-hue-saturation-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-hue-saturation-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpHueSaturation {
	options = input({} as Omit<HueSaturationEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<HueSaturationEffect>>('effect');

	protected parameters = computed(() => {
		const { saturation } = this.options();
		return saturation !== undefined ? { saturation } : {};
	});

	constructor() {
		extend({ HueSaturationEffect });

		let lastEffect: HueSaturationEffect | undefined;
		let lastHue = 0;

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;

			if (eff !== lastEffect) {
				lastEffect = eff;
				lastHue = 0;
			}

			const nextHue = this.options().hue ?? 0;
			if (nextHue !== lastHue) {
				eff.hue = nextHue;
				lastHue = nextHue;
				this.hostEffect.invalidate()();
			}
		});
	}
}
