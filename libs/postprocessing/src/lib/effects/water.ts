import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { BlendFunction, Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect, NgtpEffectBlendMode, provideDefaultEffectOptions } from '../effect';

/**
 * Shader configuration for the water distortion effect.
 * Creates a rippling, underwater-like distortion.
 */
const WaterShader = {
	fragmentShader: /* language=glsl glsl */ `
  uniform float factor;
  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec2 vUv = uv;
    float frequency = 6.0 * factor;
    float amplitude = 0.015 * factor;
    float x = vUv.y * frequency + time * .7;
    float y = vUv.x * frequency + time * .3;
    vUv.x += cos(x+y) * amplitude * cos(y);
    vUv.y += sin(x-y) * amplitude * cos(y);
    vec4 rgba = texture2D(inputBuffer, vUv);
    outputColor = rgba;
  }`,
};

/**
 * A postprocessing effect that simulates an underwater/water distortion.
 *
 * Creates animated rippling distortion that makes the scene appear as if
 * viewed through water or a heat haze.
 *
 * @example
 * ```typescript
 * const effect = new WaterEffect({ factor: 0.5 });
 * ```
 */
export class WaterEffect extends Effect {
	constructor({ blendFunction = BlendFunction.NORMAL, factor = 0 } = {}) {
		super('WaterEffect', WaterShader.fragmentShader, {
			blendFunction,
			attributes: EffectAttribute.CONVOLUTION,
			uniforms: new Map<string, THREE.Uniform<number>>([['factor', new THREE.Uniform(factor)]]),
		});
	}

	/** Intensity of the water distortion (0 = no effect). */
	get factor(): number {
		return this.uniforms.get('factor')?.value ?? 0;
	}

	set factor(value: number) {
		const uniform = this.uniforms.get('factor');
		if (uniform) uniform.value = value;
	}
}

/**
 * Configuration options for the water effect.
 */
export type WaterEffectOptions = Partial<NonNullable<ConstructorParameters<typeof WaterEffect>[0]>>;

/**
 * Applies an animated water/ripple distortion effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-water [options]="{ factor: 0.5 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-water',
	template: `
		<ngt-water-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-water-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.NORMAL })],
})
export class NgtpWater {
	options = input({} as Omit<WaterEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<WaterEffect>>('effect');

	constructor() {
		extend({ WaterEffect });
	}
}
