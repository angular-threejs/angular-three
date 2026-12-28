import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	Directive,
	computed,
	inject,
	input,
} from '@angular/core';
import { injectStore } from 'angular-three';
import { createNoopInjectionToken } from 'ngxtension/create-injection-token';
import { BlendFunction } from 'postprocessing';
import { NgtpEffectComposer } from './effect-composer';

/**
 * Injection token for providing default effect options.
 *
 * @example
 * ```typescript
 * @Component({
 *     providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.ADD, opacity: 0.5 })],
 * })
 * export class MyEffect {}
 * ```
 */
export const [injectDefaultEffectOptions, provideDefaultEffectOptions] = createNoopInjectionToken<{
	blendFunction?: BlendFunction;
	opacity?: number;
}>('Default Effect options');

/**
 * Applies blend mode settings from a parent `NgtpEffect` host directive.
 *
 * @example
 * ```html
 * <ngt-bloom-effect *args="[options()]">
 *     <ngtp-effect-blend-mode />
 * </ngt-bloom-effect>
 * ```
 */
@Component({
	selector: 'ngtp-effect-blend-mode',
	template: `
		@if (effect) {
			<ngt-value [rawValue]="effect.blendFunction()" attach="blendMode.blendFunction" />
			<ngt-value [rawValue]="effect.opacity()" attach="blendMode.opacity.value" />
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpEffectBlendMode {
	/** Reference to the parent NgtpEffect directive, if available */
	effect = inject(NgtpEffect, { optional: true });
}

/**
 * Host directive for postprocessing effects providing `blendFunction`, `opacity`,
 * `camera`, and `invalidate`.
 *
 * @example
 * ```typescript
 * @Component({
 *     hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
 * })
 * export class NgtpBloom {}
 * ```
 */
@Directive()
export class NgtpEffect {
	/** Default effect options injected from parent providers */
	defaultEffectOptions = injectDefaultEffectOptions({ optional: true });

	/**
	 * The blend function used to combine this effect with the scene.
	 * @see BlendFunction from postprocessing library
	 */
	blendFunction = input(this.defaultEffectOptions?.blendFunction);

	/**
	 * The opacity of the effect.
	 * @default undefined (uses effect's default)
	 */
	opacity = input(this.defaultEffectOptions?.opacity);

	private store = injectStore();
	private composer = inject(NgtpEffectComposer, { optional: true });

	/** The current camera from the parent effect composer, or the store camera as fallback */
	camera = computed(() => this.composer?.camera() ?? this.store.camera());

	/** Function to invalidate the render loop, triggering a re-render */
	invalidate = this.store.invalidate;
}
