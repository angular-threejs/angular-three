import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { Effect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

const RampShader = {
	fragmentShader: /* language=glsl glsl */ `
    uniform int rampType;

    uniform vec2 rampStart;
    uniform vec2 rampEnd;

    uniform vec4 startColor;
    uniform vec4 endColor;

    uniform float rampBias;
    uniform float rampGain;

    uniform bool rampMask;
    uniform bool rampInvert;

    float getBias(float time, float bias) {
      return time / (((1.0 / bias) - 2.0) * (1.0 - time) + 1.0);
    }

    float getGain(float time, float gain) {
      if (time < 0.5)
        return getBias(time * 2.0, gain) / 2.0;
      else
        return getBias(time * 2.0 - 1.0, 1.0 - gain) / 2.0 + 0.5;
    }

    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      vec2 centerPixel = uv * resolution;
      vec2 startPixel = rampStart * resolution;
      vec2 endPixel = rampEnd * resolution;

      float rampAlpha;

      if (rampType == 1) {
        vec2 fuv = centerPixel / resolution.y;
        vec2 suv = startPixel / resolution.y;
        vec2 euv = endPixel / resolution.y;

        float radius = length(suv - euv);
        float falloff = length(fuv - suv);
        rampAlpha = smoothstep(0.0, radius, falloff);
      } else {
        float radius = length(startPixel - endPixel);
        vec2 direction = normalize(vec2(endPixel.x - startPixel.x, -(startPixel.y - endPixel.y)));

        float fade = dot(centerPixel - startPixel, direction);
        if (rampType == 2) fade = abs(fade);

        rampAlpha = smoothstep(0.0, 1.0, fade / radius);
      }

      rampAlpha = abs((rampInvert ? 1.0 : 0.0) - getBias(rampAlpha, rampBias) * getGain(rampAlpha, rampGain));

      if (rampMask) {
        vec4 inputBuff = texture2D(inputBuffer, uv);
        outputColor = mix(inputBuff, inputColor, rampAlpha);
      } else {
        outputColor = mix(startColor, endColor, rampAlpha);
      }
    }
  `,
};

export enum RampType {
	Linear,
	Radial,
	MirroredLinear,
}

export class RampEffect extends Effect {
	constructor({
		rampType = RampType.Linear,
		rampStart = [0.5, 0.5] as number[] | THREE.Vector2,
		rampEnd = [1, 1] as number[] | THREE.Vector2,
		startColor = [0, 0, 0, 1] as number[] | THREE.Vector4,
		endColor = [1, 1, 1, 1] as number[] | THREE.Vector4,
		rampBias = 0.5,
		rampGain = 0.5,
		rampMask = false,
		rampInvert = false,
		...params
	} = {}) {
		super('RampEffect', RampShader.fragmentShader, {
			...params,
			uniforms: new Map<string, THREE.Uniform>([
				['rampType', new THREE.Uniform(rampType)],
				[
					'rampStart',
					new THREE.Uniform(rampStart instanceof THREE.Vector2 ? [rampStart.x, rampStart.y] : rampStart),
				],
				['rampEnd', new THREE.Uniform(rampEnd instanceof THREE.Vector2 ? [rampEnd.x, rampEnd.y] : rampEnd)],
				[
					'startColor',
					new THREE.Uniform(
						startColor instanceof THREE.Vector4
							? [startColor.x, startColor.y, startColor.z, startColor.w]
							: startColor,
					),
				],
				[
					'endColor',
					new THREE.Uniform(
						endColor instanceof THREE.Vector4 ? [endColor.x, endColor.y, endColor.z, endColor.w] : endColor,
					),
				],
				['rampBias', new THREE.Uniform(rampBias)],
				['rampGain', new THREE.Uniform(rampGain)],
				['rampMask', new THREE.Uniform(rampMask)],
				['rampInvert', new THREE.Uniform(rampInvert)],
			]),
		});
	}

	private getUniform<T>(name: string, fallback: T): T {
		return (this.uniforms.get(name)?.value as T | undefined) ?? fallback;
	}

	private setUniform(name: string, value: unknown): void {
		const uniform = this.uniforms.get(name);
		if (uniform) uniform.value = value;
	}

	/** Ramp gradient style. */
	get rampType(): RampType {
		return this.getUniform('rampType', RampType.Linear);
	}

	set rampType(value: RampType) {
		this.setUniform('rampType', value);
	}

	/** Start point of the ramp in normalized UV coordinates. */
	get rampStart(): number[] {
		return this.getUniform('rampStart', [0.5, 0.5]);
	}

	set rampStart(value: number[] | THREE.Vector2) {
		this.setUniform('rampStart', value instanceof THREE.Vector2 ? [value.x, value.y] : value);
	}

	/** End point of the ramp in normalized UV coordinates. */
	get rampEnd(): number[] {
		return this.getUniform('rampEnd', [1, 1]);
	}

	set rampEnd(value: number[] | THREE.Vector2) {
		this.setUniform('rampEnd', value instanceof THREE.Vector2 ? [value.x, value.y] : value);
	}

	/** Start RGBA color of the ramp. */
	get startColor(): number[] {
		return this.getUniform('startColor', [0, 0, 0, 1]);
	}

	set startColor(value: number[] | THREE.Vector4) {
		this.setUniform('startColor', value instanceof THREE.Vector4 ? [value.x, value.y, value.z, value.w] : value);
	}

	/** End RGBA color of the ramp. */
	get endColor(): number[] {
		return this.getUniform('endColor', [1, 1, 1, 1]);
	}

	set endColor(value: number[] | THREE.Vector4) {
		this.setUniform('endColor', value instanceof THREE.Vector4 ? [value.x, value.y, value.z, value.w] : value);
	}

	/** Bias curve shaping parameter. */
	get rampBias(): number {
		return this.getUniform('rampBias', 0.5);
	}

	set rampBias(value: number) {
		this.setUniform('rampBias', value);
	}

	/** Gain curve shaping parameter. */
	get rampGain(): number {
		return this.getUniform('rampGain', 0.5);
	}

	set rampGain(value: number) {
		this.setUniform('rampGain', value);
	}

	/** Uses the ramp as a mask over the input buffer instead of mixing colors. */
	get rampMask(): boolean {
		return this.getUniform('rampMask', false);
	}

	set rampMask(value: boolean) {
		this.setUniform('rampMask', value);
	}

	/** Inverts the ramp alpha curve. */
	get rampInvert(): boolean {
		return this.getUniform('rampInvert', false);
	}

	set rampInvert(value: boolean) {
		this.setUniform('rampInvert', value);
	}
}

export type RampEffectOptions = Partial<NonNullable<ConstructorParameters<typeof RampEffect>[0]>>;

@Component({
	selector: 'ngtp-ramp',
	template: `
		<ngt-ramp-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-ramp-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpRamp {
	options = input({} as Omit<RampEffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<RampEffect>>('effect');

	constructor() {
		extend({ RampEffect });
	}
}
