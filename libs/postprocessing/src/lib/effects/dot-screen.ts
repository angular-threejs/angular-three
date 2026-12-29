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
import { DotScreenEffect } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the dot screen effect.
 */
export type DotScreenEffectOptions = Partial<NonNullable<ConstructorParameters<typeof DotScreenEffect>[0]>>;

/**
 * Applies a dot screen halftone effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-dot-screen [options]="{ scale: 1.5, angle: Math.PI * 0.25 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-dot-screen',
	template: `
		<ngt-dot-screen-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-dot-screen-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpDotScreen {
	options = input({} as Omit<DotScreenEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<DotScreenEffect>>('effect');

	protected parameters = computed(() => {
		const { scale } = this.options();
		return scale !== undefined ? { scale } : {};
	});

	constructor() {
		extend({ DotScreenEffect });

		let lastEffect: DotScreenEffect | undefined;
		let lastAngle = Math.PI * 0.5;

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;

			if (eff !== lastEffect) {
				lastEffect = eff;
				lastAngle = Math.PI * 0.5;
			}

			const nextAngle = this.options().angle ?? Math.PI * 0.5;
			if (nextAngle !== lastAngle) {
				eff.angle = nextAngle;
				lastAngle = nextAngle;
				this.hostEffect.invalidate()();
			}
		});
	}
}
