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
import { SMAAEffect, SMAAPreset } from 'postprocessing';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the SMAA effect.
 */
export type SMAAEffectOptions = Partial<NonNullable<ConstructorParameters<typeof SMAAEffect>[0]>>;

/**
 * Applies Subpixel Morphological Anti-Aliasing (SMAA) to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer [options]="{ multisampling: 0 }">
 *     <ngtp-smaa [options]="{ preset: SMAAPreset.ULTRA }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-smaa',
	template: `
		<ngt-sMAA-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-sMAA-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpSMAA {
	options = input({} as Omit<SMAAEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<SMAAEffect>>('effect');

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};
		if (opts.edgeDetectionMode !== undefined) {
			params['edgeDetectionMaterial.edgeDetectionMode'] = opts.edgeDetectionMode;
		}
		if (opts.predicationMode !== undefined) {
			params['edgeDetectionMaterial.predicationMode'] = opts.predicationMode;
		}
		return params;
	});

	constructor() {
		extend({ SMAAEffect });

		let lastEffect: SMAAEffect | undefined;
		let lastPreset: SMAAPreset | undefined;
		effect(() => {
			const smaa = this.effectRef()?.nativeElement;
			if (!smaa) return;
			const nextPreset = this.options().preset ?? SMAAPreset.MEDIUM;
			if (smaa !== lastEffect) {
				lastEffect = smaa;
				lastPreset = SMAAPreset.MEDIUM;
			}
			if (nextPreset === lastPreset) return;
			lastPreset = nextPreset;
			smaa.applyPreset(nextPreset);
			this.hostEffect.invalidate()();
		});
	}
}
