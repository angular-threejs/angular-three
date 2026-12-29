import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, computed, effect, input } from '@angular/core';
import { NgtArgs, NgtVector2, injectStore, pick } from 'angular-three';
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
		chromaticAberrationOffset: NgtVector2 | null;
		/** Strength of the glitch effect [x, y] */
		strength: NgtVector2;
	}>;

const defaultOptions: GlitchOptions = { active: true };
const DEFAULT_DELAY = new THREE.Vector2(1.5, 3.5);
const DEFAULT_DURATION = new THREE.Vector2(0.6, 1.0);

function coerceVector2(value: NgtVector2 | undefined): THREE.Vector2 | null {
	if (value === undefined) return null;
	if (value instanceof THREE.Vector2) return value;
	if (Array.isArray(value)) return new THREE.Vector2(value[0], value[1]);
	return new THREE.Vector2().setScalar(value);
}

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
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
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

	private store = injectStore();
	private ctorOptions = pick(this.options, ['dtSize', 'perturbationMap'], areOptionsEqual);

	effect = computed(() => new GlitchEffect(this.ctorOptions()));

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		if (opts.strength !== undefined) params['strength'] = opts.strength;
		if (opts.columns !== undefined) params['columns'] = opts.columns;
		if (opts.ratio !== undefined) params['ratio'] = opts.ratio;
		params['mode'] = opts.active ? (opts.mode ?? GlitchMode.SPORADIC) : GlitchMode.DISABLED;

		return params;
	});

	constructor() {
		let lastCaEffect: GlitchEffect | undefined;
		let lastCaRef: THREE.Vector2 | null | undefined;
		let lastCaX: number | undefined;
		let lastCaY: number | undefined;

		effect(() => {
			const eff = this.effect();
			const val = this.options().chromaticAberrationOffset;
			if (eff !== lastCaEffect) {
				lastCaEffect = eff;
				lastCaRef = null;
				lastCaX = undefined;
				lastCaY = undefined;
			}

			if (val instanceof THREE.Vector2) {
				const changed =
					eff.chromaticAberrationOffset !== val ||
					lastCaRef !== val ||
					val.x !== lastCaX ||
					val.y !== lastCaY;
				eff.chromaticAberrationOffset = val;
				lastCaRef = val;
				lastCaX = val.x;
				lastCaY = val.y;
				if (changed) {
					this.store.snapshot.invalidate();
				}
			} else if (Array.isArray(val)) {
				const nextX = val[0];
				const nextY = val[1];
				const changed = lastCaRef !== undefined || nextX !== lastCaX || nextY !== lastCaY;
				if (changed || !(eff.chromaticAberrationOffset instanceof THREE.Vector2)) {
					eff.chromaticAberrationOffset = new THREE.Vector2(nextX, nextY);
				}
				lastCaRef = undefined;
				lastCaX = nextX;
				lastCaY = nextY;
				if (changed) {
					this.store.snapshot.invalidate();
				}
			} else if (typeof val === 'number') {
				const changed = lastCaRef !== undefined || val !== lastCaX || val !== lastCaY;
				if (changed || !(eff.chromaticAberrationOffset instanceof THREE.Vector2)) {
					eff.chromaticAberrationOffset = new THREE.Vector2().setScalar(val);
				}
				lastCaRef = undefined;
				lastCaX = val;
				lastCaY = val;
				if (changed) {
					this.store.snapshot.invalidate();
				}
			} else {
				const changed = eff.chromaticAberrationOffset !== null || lastCaRef !== null;
				eff.chromaticAberrationOffset = null as unknown as THREE.Vector2;
				lastCaRef = null;
				lastCaX = undefined;
				lastCaY = undefined;
				if (changed) {
					this.store.snapshot.invalidate();
				}
			}
		});

		let lastTimingEffect: GlitchEffect | undefined;
		let lastDelayX = DEFAULT_DELAY.x;
		let lastDelayY = DEFAULT_DELAY.y;
		let lastDurationX = DEFAULT_DURATION.x;
		let lastDurationY = DEFAULT_DURATION.y;

		effect(() => {
			const eff = this.effect();
			const opts = this.options();
			const delayOpt = opts.delay;
			const durationOpt = opts.duration;
			const nextDelay = coerceVector2(delayOpt) ?? DEFAULT_DELAY;
			const nextDuration = coerceVector2(durationOpt) ?? DEFAULT_DURATION;

			if (
				eff !== lastTimingEffect ||
				nextDelay.x !== lastDelayX ||
				nextDelay.y !== lastDelayY ||
				nextDuration.x !== lastDurationX ||
				nextDuration.y !== lastDurationY
			) {
				const isNew = eff !== lastTimingEffect;
				const hasCustom = delayOpt != null || durationOpt != null;
				eff.delay.copy(nextDelay);
				eff.duration.copy(nextDuration);
				if (!isNew || hasCustom) {
					(eff as unknown as { breakPoint: THREE.Vector2 }).breakPoint.set(
						nextDelay.x + Math.random() * (nextDelay.y - nextDelay.x),
						nextDuration.x + Math.random() * (nextDuration.y - nextDuration.x),
					);
					this.store.snapshot.invalidate();
				}
				lastTimingEffect = eff;
				lastDelayX = nextDelay.x;
				lastDelayY = nextDelay.y;
				lastDurationX = nextDuration.x;
				lastDurationY = nextDuration.y;
			}
		});

		effect((onCleanup) => {
			const eff = this.effect();
			onCleanup(() => eff.dispose());
		});
	}
}
