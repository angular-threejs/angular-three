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
import { NgtVector2, extend } from 'angular-three';
import { ChromaticAberrationEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the chromatic aberration effect.
 */
export type ChromaticAberrationEffectOptions = Omit<
	Partial<NonNullable<ConstructorParameters<typeof ChromaticAberrationEffect>[0]>>,
	'offset'
> & {
	offset?: NgtVector2;
};

/**
 * Applies a chromatic aberration color fringing effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-chromatic-aberration [options]="{ offset: [0.002, 0.002] }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-chromatic-aberration',
	template: `
		<ngt-chromatic-aberration-effect #effect [parameters]="parameters()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-chromatic-aberration-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpChromaticAberration {
	options = input({} as Omit<ChromaticAberrationEffectOptions, 'blendFunction'>);

	private hostEffect = inject(NgtpEffect, { host: true });
	private ownedOffset = new THREE.Vector2(0.001, 0.0005);

	effectRef = viewChild<ElementRef<ChromaticAberrationEffect>>('effect');

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};
		if (opts.radialModulation !== undefined) params['radialModulation'] = opts.radialModulation;
		if (opts.modulationOffset !== undefined) params['modulationOffset'] = opts.modulationOffset;
		return params;
	});

	constructor() {
		extend({ ChromaticAberrationEffect });

		let lastEffect: ChromaticAberrationEffect | undefined;
		let lastExternalRef: THREE.Vector2 | undefined;
		let lastX = 0.001;
		let lastY = 0.0005;

		effect(() => {
			const eff = this.effectRef()?.nativeElement;
			if (!eff) return;

			const offset = this.options().offset;
			const isNewEffect = eff !== lastEffect;
			if (isNewEffect) {
				lastEffect = eff;
				lastExternalRef = undefined;
				lastX = 0.001;
				lastY = 0.0005;
			}

			if (offset instanceof THREE.Vector2) {
				const changed =
					isNewEffect ||
					eff.offset !== offset ||
					lastExternalRef !== offset ||
					offset.x !== lastX ||
					offset.y !== lastY;
				eff.offset = offset;
				lastExternalRef = offset;
				lastX = offset.x;
				lastY = offset.y;
				if (changed) {
					this.hostEffect.invalidate()();
				}
			} else {
				let nextX = 0.001;
				let nextY = 0.0005;
				if (Array.isArray(offset)) {
					nextX = offset[0];
					nextY = offset[1];
				} else if (typeof offset === 'number') {
					nextX = offset;
					nextY = offset;
				}

				const changed = lastExternalRef !== undefined || nextX !== lastX || nextY !== lastY;
				if (changed || eff.offset !== this.ownedOffset) {
					if (Array.isArray(offset)) {
						this.ownedOffset.fromArray(offset);
					} else if (typeof offset === 'number') {
						this.ownedOffset.setScalar(offset);
					} else {
						this.ownedOffset.set(0.001, 0.0005);
					}
					eff.offset = this.ownedOffset;
				}
				lastExternalRef = undefined;
				lastX = nextX;
				lastY = nextY;
				if (changed) {
					this.hostEffect.invalidate()();
				}
			}
		});
	}
}
