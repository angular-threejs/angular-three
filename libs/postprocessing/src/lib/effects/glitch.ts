import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, computed, effect, input } from '@angular/core';
import { NgtArgs, NgtVector2, injectStore, omit, pick } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { GlitchEffect, GlitchMode } from 'postprocessing';
import * as THREE from 'three';
import { areOptionsEqual } from '../pass-utils';

/**
 * Configuration options for the glitch effect.
 * Extends GlitchEffect options with additional control properties.
 */
export type GlitchOptions = Omit<
	NonNullable<ConstructorParameters<typeof GlitchEffect>[0]>,
	'delay' | 'duration' | 'chromaticAberrationOffset' | 'strength'
> &
	Partial<{
		/** The glitch mode (SPORADIC, CONSTANT_MILD, CONSTANT_WILD, DISABLED) */
		mode: GlitchMode;
		/** Whether the glitch effect is active */
		active: boolean;
		/** Delay range between glitches [min, max] in seconds */
		delay: NgtVector2;
		/** Duration range of glitches [min, max] in seconds */
		duration: NgtVector2;
		/** Chromatic aberration offset */
		chromaticAberrationOffset: NgtVector2;
		/** Strength of the glitch effect [x, y] */
		strength: NgtVector2;
	}>;

const defaultOptions: GlitchOptions = { active: true };

/**
 * Angular component that applies a glitch effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-glitch [options]="{ delay: [1.5, 3.5], duration: [0.6, 1.0] }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @example
 * ```html
 * <!-- constant glitch mode -->
 * <ngtp-effect-composer>
 *     <ngtp-glitch [options]="{ mode: GlitchMode.CONSTANT_MILD, active: true }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-glitch',
	template: `
		<ngt-primitive *args="[effect()]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpGlitch {
	/**
	 * Configuration options for the glitch effect.
	 * @default { active: true }
	 * @see GlitchOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private active = pick(this.options, 'active');
	private mode = pick(this.options, 'mode');
	private effectOptions = omit(
		this.options,
		['active', 'mode', 'delay', 'duration', 'chromaticAberrationOffset', 'strength'],
		areOptionsEqual,
	);

	private delay = this.optionalVector2('delay');
	private duration = this.optionalVector2('duration');
	private chromaticAberrationOffset = this.optionalVector2('chromaticAberrationOffset');
	private strength = this.optionalVector2('strength');

	private store = injectStore();

	effect = computed(
		() =>
			new GlitchEffect({
				...this.effectOptions(),
				delay: this.delay(),
				duration: this.duration(),
				chromaticAberrationOffset: this.chromaticAberrationOffset(),
				strength: this.strength(),
			}),
	);

	constructor() {
		effect(() => {
			const [glitchEffect, invalidate, mode, active] = [
				this.effect(),
				this.store.invalidate(),
				this.mode(),
				this.active(),
			];
			glitchEffect.mode = active ? (mode ?? GlitchMode.SPORADIC) : GlitchMode.DISABLED;
			invalidate();
		});

		effect((onCleanup) => {
			const effect = this.effect();
			onCleanup(() => effect.dispose());
		});
	}

	private optionalVector2(key: 'delay' | 'duration' | 'chromaticAberrationOffset' | 'strength') {
		const raw = pick(this.options, key);
		return computed(
			() => {
				const value = raw();
				if (value == null) return undefined;
				if (typeof value === 'number') return new THREE.Vector2().setScalar(value);
				if (Array.isArray(value)) return new THREE.Vector2(...value);
				return value;
			},
			{ equal: (a, b) => a === b || (!!a && !!b && a.equals(b)) },
		);
	}
}
