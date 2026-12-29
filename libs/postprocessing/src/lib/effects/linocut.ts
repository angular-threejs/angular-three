import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { NgtVector2, extend } from 'angular-three';
import { BlendFunction, Effect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

// ported from TresJS post-processing (MIT)
const LinocutShader = {
	fragmentShader: /* glsl */ `
    uniform float scale;
    uniform float noiseScale;
    uniform vec2 center;
    uniform float rotation;

    float noise(const in vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
      vec2 fragCoord = uv * resolution;
      vec2 d = fragCoord - center * resolution;
      d *= mat2(cos(rotation), -sin(rotation), sin(rotation), cos(rotation));

      // Swirled radial coordinates drive the carved line pattern
      float r = length(d) / (1000.0 / max(scale, 0.01));
      float a = atan(d.y, d.x) + scale * (0.5 - r) / 0.5;
      vec2 uvt = center * resolution + r * vec2(cos(a), sin(a));
      float c = 0.75 + 0.25 * sin(uvt.x * 1000.0 * max(scale, 0.01));

      // Input is already linear, so luma thresholds directly and the result stays linear
      float l = dot(inputColor.rgb, vec3(0.299, 0.587, 0.114));
      l += noiseScale * (noise(uv * 10.0) - 0.5);

      float f = smoothstep(0.5 * c, c, l);
      f = smoothstep(0.0, 0.5, f);

      outputColor = vec4(vec3(f), inputColor.a);
    }
  `,
};

function applyVector2(target: THREE.Vector2, value: NgtVector2): THREE.Vector2 {
	if (typeof value === 'number') {
		target.setScalar(value);
	} else if (Array.isArray(value)) {
		target.fromArray(value);
	} else {
		target.copy(value);
	}
	return target;
}

/**
 * Postprocessing effect that renders the scene as a monochrome linocut print.
 */
export class LinocutEffect extends Effect {
	constructor({
		blendFunction = BlendFunction.NORMAL,
		scale = 0.85,
		noiseScale = 0,
		center = new THREE.Vector2(0.5, 0.5),
		rotation = 0,
	}: {
		blendFunction?: BlendFunction;
		scale?: number;
		noiseScale?: number;
		center?: NgtVector2;
		rotation?: number;
	} = {}) {
		const centerVector = applyVector2(new THREE.Vector2(0.5, 0.5), center);
		super('LinocutEffect', LinocutShader.fragmentShader, {
			blendFunction,
			uniforms: new Map<string, THREE.Uniform>([
				['scale', new THREE.Uniform(scale)],
				['noiseScale', new THREE.Uniform(noiseScale)],
				['center', new THREE.Uniform(centerVector)],
				['rotation', new THREE.Uniform(rotation)],
			]),
		});
	}

	/** Line width and swirl amount, 0 to 1. */
	get scale(): number {
		return this.uniforms.get('scale')?.value ?? 0.85;
	}

	set scale(value: number) {
		const uniform = this.uniforms.get('scale');
		if (uniform) uniform.value = value;
	}

	/** Noise added before thresholding, 0 to 1. */
	get noiseScale(): number {
		return this.uniforms.get('noiseScale')?.value ?? 0;
	}

	set noiseScale(value: number) {
		const uniform = this.uniforms.get('noiseScale');
		if (uniform) uniform.value = value;
	}

	/** Center of the line pattern in normalized screen coordinates. */
	get center(): THREE.Vector2 {
		return this.uniforms.get('center')?.value ?? new THREE.Vector2(0.5, 0.5);
	}

	set center(value: NgtVector2) {
		const uniform = this.uniforms.get('center');
		if (uniform) {
			if (uniform.value instanceof THREE.Vector2) {
				applyVector2(uniform.value, value);
			} else {
				uniform.value = applyVector2(new THREE.Vector2(0.5, 0.5), value);
			}
		}
	}

	/** Rotation of the line pattern in radians. */
	get rotation(): number {
		return this.uniforms.get('rotation')?.value ?? 0;
	}

	set rotation(value: number) {
		const uniform = this.uniforms.get('rotation');
		if (uniform) uniform.value = value;
	}
}

/**
 * Configuration options for the linocut effect.
 */
export interface NgtpLinocutOptions {
	/** Line width and swirl amount, 0 to 1. @default 0.85 */
	scale?: number;
	/** Noise added before thresholding, 0 to 1. @default 0 */
	noiseScale?: number;
	/** Center of the line pattern in normalized screen coordinates. @default [0.5, 0.5] */
	center?: NgtVector2;
	/** Rotation of the line pattern in radians. @default 0 */
	rotation?: number;
}

/**
 * Applies a stylized monochrome linocut print effect to the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-linocut [options]="{ scale: 0.85, rotation: 0.25 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-linocut',
	template: `
		<ngt-linocut-effect #effect [parameters]="options()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-linocut-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpLinocut {
	options = input({} as NgtpLinocutOptions);
	effectRef = viewChild<ElementRef<LinocutEffect>>('effect');

	constructor() {
		extend({ LinocutEffect });
	}
}
