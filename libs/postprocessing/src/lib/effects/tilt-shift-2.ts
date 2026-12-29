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
 * Custom tilt-shift shader based on Evan Wallace's implementation.
 * Provides line-based focus control with customizable blur parameters.
 */
const TiltShiftShader = {
	fragmentShader: /* language=glsl glsl */ `

    // original shader by Evan Wallace

    #define MAX_ITERATIONS 100

    uniform float blur;
    uniform float taper;
    uniform vec2 start;
    uniform vec2 end;
    uniform vec2 direction;
    uniform int samples;

    float random(vec3 scale, float seed) {
        /* use the fragment position for a different seed per-pixel */
        return fract(sin(dot(gl_FragCoord.xyz + seed, scale)) * 43758.5453 + seed);
    }

    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec4 color = vec4(0.0);
        float total = 0.0;
        vec2 startPixel = vec2(start.x * resolution.x, start.y * resolution.y);
        vec2 endPixel = vec2(end.x * resolution.x, end.y * resolution.y);
        float f_samples = float(samples);
        float half_samples = f_samples / 2.0;

        // use screen diagonal to normalize blur radii
        float maxScreenDistance = distance(vec2(0.0), resolution); // diagonal distance
        float gradientRadius = taper * (maxScreenDistance);
        float blurRadius = blur * (maxScreenDistance / 16.0);

        /* randomize the lookup values to hide the fixed number of samples */
        float offset = random(vec3(12.9898, 78.233, 151.7182), 0.0);
        vec2 normal = normalize(vec2(startPixel.y - endPixel.y, endPixel.x - startPixel.x));
        float radius = smoothstep(0.0, 1.0, abs(dot(uv * resolution - startPixel, normal)) / gradientRadius) * blurRadius;

        #pragma unroll_loop_start
        for (int i = 0; i <= MAX_ITERATIONS; i++) {
            if (i >= samples) { break; } // return early if over sample count
            float f_i = float(i);
            float s_i = -half_samples + f_i;
            float percent = (s_i + offset - 0.5) / half_samples;
            float weight = 1.0 - abs(percent);
            vec4 sample_i = texture2D(inputBuffer, uv + normalize(direction) / resolution * percent * radius);
            /* switch to pre-multiplied alpha to correctly blur transparent images */
            sample_i.rgb *= sample_i.a;
            color += sample_i * weight;
            total += weight;
        }
        #pragma unroll_loop_end

        outputColor = color / total;

        /* switch back from pre-multiplied alpha */
        outputColor.rgb /= outputColor.a + 0.00001;
    }
    `,
};

/**
 * A custom tilt-shift effect with line-based focus control.
 *
 * @example
 * ```typescript
 * const effect = new TiltShift2Effect({
 *     blur: 0.2,
 *     start: [0.5, 0.3],
 *     end: [0.5, 0.7],
 * });
 * ```
 */
export class TiltShift2Effect extends Effect {
	constructor({
		blendFunction = BlendFunction.NORMAL,
		blur = 0.15, // [0, 1], can go beyond 1 for extra
		taper = 0.5, // [0, 1], can go beyond 1 for extra
		start = [0.5, 0.0] as number[] | THREE.Vector2, // [0,1] percentage x,y of screenspace
		end = [0.5, 1.0] as number[] | THREE.Vector2, // [0,1] percentage x,y of screenspace
		samples = 10.0, // number of blur samples
		direction = [1, 1] as number[] | THREE.Vector2, // direction of blur
	} = {}) {
		super('TiltShift2Effect', TiltShiftShader.fragmentShader, {
			blendFunction,
			attributes: EffectAttribute.CONVOLUTION,
			uniforms: new Map<string, THREE.Uniform<number | number[]>>([
				['blur', new THREE.Uniform(blur)],
				['taper', new THREE.Uniform(taper)],
				['start', new THREE.Uniform(start instanceof THREE.Vector2 ? [start.x, start.y] : start)],
				['end', new THREE.Uniform(end instanceof THREE.Vector2 ? [end.x, end.y] : end)],
				['samples', new THREE.Uniform(samples)],
				[
					'direction',
					new THREE.Uniform(direction instanceof THREE.Vector2 ? [direction.x, direction.y] : direction),
				],
			]),
		});
	}

	private getUniform<T>(name: string, fallback: T): T {
		return (this.uniforms.get(name)?.value as T | undefined) ?? fallback;
	}

	private setUniform(name: string, value: number | number[]): void {
		const uniform = this.uniforms.get(name);
		if (uniform) uniform.value = value;
	}

	/** Blur intensity, typically 0 to 1. */
	get blur(): number {
		return this.getUniform('blur', 0.15);
	}

	set blur(value: number) {
		this.setUniform('blur', value);
	}

	/** Taper of the focus gradient, typically 0 to 1. */
	get taper(): number {
		return this.getUniform('taper', 0.5);
	}

	set taper(value: number) {
		this.setUniform('taper', value);
	}

	/** Start point of the focus line in normalized screen space. */
	get start(): number[] {
		return this.getUniform('start', [0.5, 0.0]);
	}

	set start(value: number[] | THREE.Vector2) {
		this.setUniform('start', value instanceof THREE.Vector2 ? [value.x, value.y] : value);
	}

	/** End point of the focus line in normalized screen space. */
	get end(): number[] {
		return this.getUniform('end', [0.5, 1.0]);
	}

	set end(value: number[] | THREE.Vector2) {
		this.setUniform('end', value instanceof THREE.Vector2 ? [value.x, value.y] : value);
	}

	/** Number of blur samples. */
	get samples(): number {
		return this.getUniform('samples', 10.0);
	}

	set samples(value: number) {
		this.setUniform('samples', value);
	}

	/** Direction vector of the blur. */
	get direction(): number[] {
		return this.getUniform('direction', [1, 1]);
	}

	set direction(value: number[] | THREE.Vector2) {
		this.setUniform('direction', value instanceof THREE.Vector2 ? [value.x, value.y] : value);
	}
}

/**
 * Configuration options for the TiltShift2 effect.
 */
export type TiltShift2EffectOptions = Partial<NonNullable<ConstructorParameters<typeof TiltShift2Effect>[0]>>;

/**
 * Applies an alternative line-based tilt-shift effect.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-tilt-shift2 [options]="{ blur: 0.2, start: [0.5, 0.3], end: [0.5, 0.7] }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @see NgtpTiltShift for the standard tilt-shift implementation
 */
@Component({
	selector: 'ngtp-tilt-shift2',
	template: `
		<ngt-tilt-shift2-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-tilt-shift2-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
	providers: [provideDefaultEffectOptions({ blendFunction: BlendFunction.NORMAL })],
})
export class NgtpTiltShift2 {
	options = input({} as Omit<TiltShift2EffectOptions, 'blendFunction'>);

	effectRef = viewChild<ElementRef<TiltShift2Effect>>('effect');

	constructor() {
		extend({ TiltShift2Effect });
	}
}
