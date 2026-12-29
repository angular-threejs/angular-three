import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	input,
	untracked,
} from '@angular/core';
import { NgtArgs } from 'angular-three';
import { BlendFunction, LUT3DEffect } from 'postprocessing';
import * as THREE from 'three';

/**
 * Configuration options for the LUT (Look-Up Table) effect.
 */
export interface LUTOptions {
	/**
	 * The 3D LUT texture to apply for color grading.
	 * Can be loaded using LUTCubeLoader or LUT3dlLoader.
	 */
	lut: THREE.Texture;

	/**
	 * The blend function for combining with the scene.
	 * @default BlendFunction.SRC
	 */
	blendFunction?: BlendFunction;

	/**
	 * Whether to use tetrahedral interpolation for smoother color transitions.
	 * @default false
	 */
	tetrahedralInterpolation?: boolean;

	/**
	 * The input color space for the LUT.
	 * @default THREE.SRGBColorSpace
	 */
	inputColorSpace?: THREE.ColorSpace;

	/**
	 * The opacity of the effect.
	 * @default 1
	 */
	opacity?: number;
}

/**
 * Angular component that applies a 3D LUT (Look-Up Table) color grading effect.
 *
 * @example
 * ```typescript
 * // in component
 * lutTexture = injectLoader(() => LUTCubeLoader, () => 'path/to/lut.cube');
 * ```
 *
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-lut [options]="{ lut: lutTexture() }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-lut',
	template: `
		@if (hasLut()) {
			<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
		}
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpLUT {
	/**
	 * Configuration options for the LUT effect.
	 * Must include a `lut` texture.
	 * @see LUTOptions
	 */
	options = input({} as LUTOptions);

	protected hasLut = computed(() => this.options().lut != null);

	/** The underlying LUT3DEffect instance */
	effect = computed(() => new LUT3DEffect(untracked(() => this.options().lut) ?? (null as unknown as THREE.Texture)));

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		// place lut before tetrahedralInterpolation so lut's define reset preserves interpolation
		params['lut'] = opts.lut ?? null;
		params['tetrahedralInterpolation'] = opts.tetrahedralInterpolation ?? false;
		if (opts.inputColorSpace !== undefined) params['inputColorSpace'] = opts.inputColorSpace;
		if (opts.blendFunction !== undefined) params['blendMode.blendFunction'] = opts.blendFunction;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;

		return params;
	});

	constructor() {
		effect((onCleanup) => {
			const eff = this.effect();
			onCleanup(() => eff.dispose());
		});
	}
}
