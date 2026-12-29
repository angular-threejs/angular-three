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
import { BlendFunction, TiltShiftEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode, provideDefaultEffectOptions } from '../effect';
import { applyResolution } from './live-helpers';

/**
 * Configuration options for the tilt-shift effect.
 */
export type TiltShiftEffectOptions = Partial<NonNullable<ConstructorParameters<typeof TiltShiftEffect>[0]>>;

/**
 * Applies a tilt-shift blur effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-tilt-shift [options]="{ offset: 0.5, focusArea: 0.4 }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @see NgtpTiltShift2
 */
@Component({
	selector: 'ngtp-tilt-shift',
	template: `
		<ngt-tilt-shift-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-tilt-shift-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.ADD })],
})
export class NgtpTiltShift {
	options = input({} as Omit<TiltShiftEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<TiltShiftEffect>>('effect');

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};
		if (opts.offset !== undefined) params['offset'] = opts.offset;
		if (opts.focusArea !== undefined) params['focusArea'] = opts.focusArea;
		if (opts.feather !== undefined) params['feather'] = opts.feather;
		if (opts.kernelSize !== undefined) params['blurPass.kernelSize'] = opts.kernelSize;
		return params;
	});

	constructor() {
		extend({ TiltShiftEffect });

		let lastEffect: TiltShiftEffect | undefined;
		let lastRotation = 0;

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;

			if (eff !== lastEffect) {
				lastEffect = eff;
				lastRotation = 0;
			}

			const nextRotation = this.options().rotation ?? 0;
			if (nextRotation !== lastRotation) {
				eff.rotation = nextRotation;
				lastRotation = nextRotation;
				this.hostEffect.invalidate()();
			}
		});

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;
			if (applyResolution(eff.resolution, this.options(), 0.5)) {
				this.hostEffect.invalidate()();
			}
		});
	}
}
