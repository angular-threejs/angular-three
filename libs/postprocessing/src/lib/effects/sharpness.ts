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
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

const SharpnessShader = {
	fragmentShader: /* glsl */ `
    uniform float sharpness;
    uniform float radius;

    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      vec2 dx = vec2(texelSize.x * radius, 0.0);
      vec2 dy = vec2(0.0, texelSize.y * radius);

      vec3 center = texture2D(inputBuffer, uv).rgb;
      vec3 neighbors = texture2D(inputBuffer, uv - dx).rgb
        + texture2D(inputBuffer, uv + dx).rgb
        + texture2D(inputBuffer, uv - dy).rgb
        + texture2D(inputBuffer, uv + dy).rgb;

      // Laplacian sharpen, sharpness 1 is the classic 5 / -1 kernel
      vec3 color = center + sharpness * (4.0 * center - neighbors);
      outputColor = vec4(max(color, 0.0), inputColor.a);
    }
  `,
};

/**
 * Postprocessing effect that applies a Laplacian sharpening convolution filter.
 */
export class SharpnessEffect extends Effect {
	constructor({ blendFunction = BlendFunction.NORMAL, sharpness = 1, radius = 1 } = {}) {
		super('SharpnessEffect', SharpnessShader.fragmentShader, {
			blendFunction,
			attributes: EffectAttribute.CONVOLUTION,
			uniforms: new Map<string, THREE.Uniform<number>>([
				['sharpness', new THREE.Uniform(sharpness)],
				['radius', new THREE.Uniform(radius)],
			]),
		});
	}

	/** Sharpening strength, 0 disables it. */
	get sharpness(): number {
		return this.uniforms.get('sharpness')?.value ?? 1;
	}

	set sharpness(value: number) {
		const uniform = this.uniforms.get('sharpness');
		if (uniform) uniform.value = value;
	}

	/** Distance to the sampled neighbors in pixels. */
	get radius(): number {
		return this.uniforms.get('radius')?.value ?? 1;
	}

	set radius(value: number) {
		const uniform = this.uniforms.get('radius');
		if (uniform) uniform.value = value;
	}
}

/**
 * Configuration options for the sharpness effect.
 */
export interface NgtpSharpnessOptions {
	/** Sharpening strength, 0 disables it. @default 1 */
	sharpness?: number;
	/** Distance to the sampled neighbors in pixels. @default 1 */
	radius?: number;
}

/**
 * Applies a Laplacian sharpening effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-sharpness [options]="{ sharpness: 1, radius: 1 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-sharpness',
	template: `
		<ngt-sharpness-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-sharpness-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpSharpness {
	options = input({} as NgtpSharpnessOptions);
	effectRef = viewChild<ElementRef<SharpnessEffect>>('effect');

	constructor() {
		extend({ SharpnessEffect });
	}
}
