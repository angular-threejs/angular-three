import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { SepiaEffect } from 'postprocessing';
import { NgtpEffect } from '../effect';

/**
 * Configuration options for the sepia effect.
 */
export type SepiaEffectOptions = Partial<NonNullable<ConstructorParameters<typeof SepiaEffect>[0]>>;

/**
 * Applies a warm sepia tone effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-sepia [options]="{ intensity: 0.5 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-sepia',
	template: `
		<ngt-sepia-effect #effect [parameters]="parameters()">
			<ng-content />
		</ngt-sepia-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpSepia {
	options = input({} as Omit<SepiaEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<SepiaEffect>>('effect');

	protected parameters = computed(() => {
		const params: Record<string, unknown> = {};
		const blendFunction = this.hostEffect.blendFunction();
		if (blendFunction !== undefined) params['blendMode.blendFunction'] = blendFunction;
		const opacity = this.hostEffect.opacity() ?? this.options().intensity;
		if (opacity !== undefined) params['blendMode.opacity.value'] = opacity;
		return params;
	});

	constructor() {
		extend({ SepiaEffect });
	}
}
