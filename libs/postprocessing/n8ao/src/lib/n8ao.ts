// @ts-expect-error - n8ao is not typed
import { N8AOPostPass } from 'n8ao';

import {
	booleanAttribute,
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	inject,
	input,
	untracked,
} from '@angular/core';
import { applyProps, injectStore, NgtArgs } from 'angular-three';
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { Pass } from 'postprocessing';
import * as THREE from 'three';

/**
 * Configuration options for the N8AO (N8 Ambient Occlusion) effect.
 *
 * N8AO is a high-quality, screen-space ambient occlusion implementation
 * that provides realistic shadowing in crevices and corners.
 */
export interface NgtpN8AOOptions {
	/**
	 * Radius of the ambient occlusion effect in world units.
	 * @default 5.0
	 */
	aoRadius: number;

	/**
	 * Number of tones for AO gradient.
	 * @default 0.0
	 */
	aoTones: number;

	/**
	 * How quickly the AO effect falls off with distance.
	 * @default 1.0
	 */
	distanceFalloff: number;

	/**
	 * Intensity/strength of the ambient occlusion effect.
	 * @default 5
	 */
	intensity: number;

	/**
	 * Bias offset for depth comparison.
	 * @default 0.0
	 */
	biasOffset: number;

	/**
	 * Bias multiplier for depth comparison.
	 * @default 0.0
	 */
	biasMultiplier: number;

	/**
	 * Number of samples for ambient occlusion calculation.
	 * Higher values = better quality but slower.
	 * @default 16
	 */
	aoSamples: number;

	/**
	 * Number of samples for denoising.
	 * @default 8
	 */
	denoiseSamples: number;

	/**
	 * Radius of the denoising filter.
	 * @default 12
	 */
	denoiseRadius: number;

	/**
	 * Color of the ambient occlusion shadows.
	 * @default 'black'
	 */
	color: THREE.ColorRepresentation;

	/**
	 * Whether to render at half resolution for better performance.
	 * @default false
	 */
	halfRes: boolean;

	/**
	 * Whether to use depth-aware upsampling when using half resolution.
	 * @deprecated No-op in `n8ao` v2 (defaults to `true` internally in both v1 and v2).
	 * @default true
	 */
	depthAwareUpsampling?: boolean;

	/**
	 * Whether to use screen-space radius instead of world-space.
	 * @default false
	 */
	screenSpaceRadius: boolean;

	/**
	 * Render mode for debugging and visualization.
	 * 0: Combined, 1: AO only, 2: Normals, 3: Depth, 4: Denoise
	 * @default 0
	 */
	renderMode: 0 | 1 | 2 | 3 | 4;

	/**
	 * Number of iterations for the denoising filter.
	 * @default 2.0
	 */
	denoiseIterations: number;

	/**
	 * Whether to handle transparent objects correctly.
	 * @default false
	 */
	transparencyAware: boolean;

	/**
	 * Whether to apply gamma correction.
	 * @default true
	 */
	gammaCorrection: boolean;

	/**
	 * Whether to use logarithmic depth buffer.
	 * @default false
	 */
	logarithmicDepthBuffer: boolean;

	/**
	 * Whether to multiply the color instead of darkening.
	 * @default true
	 */
	colorMultiply: boolean;

	/**
	 * Whether to accumulate samples over frames for better quality.
	 * @default false
	 */
	accumulate: boolean;

	/**
	 * Quality preset that overrides individual settings.
	 * Options: 'performance', 'low', 'medium', 'high', 'ultra'
	 * @default undefined
	 */
	quality?: 'performance' | 'low' | 'medium' | 'high' | 'ultra';

	/**
	 * Whether far AO samples read coarser depth mips (`n8ao` v2+ only; ignored on `n8ao` v1).
	 * @default true (in `n8ao` v2+)
	 */
	depthMips?: boolean;

	/**
	 * Whether to use neural denoising (`n8ao` v2+ only; ignored on `n8ao` v1).
	 * While active, `n8ao` locks `denoiseRadius` to `12` and `denoiseIterations` to `2`,
	 * and restricts `aoSamples` to `4`–`64` and `denoiseSamples` to `2`–`16`.
	 * @default false (in `n8ao` v2+)
	 */
	neuralDenoise?: boolean;
}

const NEURAL_AO_SAMPLES_MIN = 4;
const NEURAL_AO_SAMPLES_MAX = 64;
const NEURAL_DENOISE_SAMPLES_MIN = 2;
const NEURAL_DENOISE_SAMPLES_MAX = 16;

const OWNED_QUAD_PROPERTIES = [
	'effectShaderQuad',
	'effectCompositerQuad',
	'copyQuad',
	'accumulationQuad',
	'depthDownsampleQuad',
	'poissonBlurQuad',
	'poissonDenoiseQuad',
	'depthCopyPass',
] as const;

interface DisposableLike {
	dispose?: () => void;
}

interface FullscreenQuadLike extends DisposableLike {
	material?: DisposableLike | null;
	geometry?: DisposableLike | null;
	_mesh?: {
		material?: DisposableLike | null;
		geometry?: DisposableLike | null;
	} | null;
}

interface DepthMipAtlasLike extends DisposableLike {
	quad?: FullscreenQuadLike | null;
}

function isPassOwnedDisposable(value: unknown): value is DisposableLike {
	return (
		value instanceof THREE.WebGLRenderTarget ||
		value instanceof THREE.Material ||
		value instanceof THREE.Texture ||
		value instanceof Pass
	);
}

function disposeN8AOPass(pass: Record<string, unknown> & { dispose: () => void }): void {
	if ('depthTexture' in pass) {
		pass['depthTexture'] = null;
	}

	const disposed = new Set<unknown>();
	for (const key of Object.keys(pass)) {
		const value = pass[key];
		if (isPassOwnedDisposable(value)) {
			disposed.add(value);
		}
	}
	const fullscreenMaterial = pass['fullscreenMaterial'];
	if (fullscreenMaterial && typeof fullscreenMaterial === 'object') {
		disposed.add(fullscreenMaterial);
	}

	pass.dispose();

	const depthMipAtlas = pass['depthMipAtlas'] as DepthMipAtlasLike | null | undefined;
	if (depthMipAtlas && typeof depthMipAtlas.dispose === 'function' && !disposed.has(depthMipAtlas)) {
		disposed.add(depthMipAtlas);
		const atlasQuad = depthMipAtlas.quad;
		if (atlasQuad && typeof atlasQuad === 'object') {
			const atlasMaterial = atlasQuad.material ?? atlasQuad._mesh?.material;
			const atlasGeometry = atlasQuad.geometry ?? atlasQuad._mesh?.geometry;
			if (atlasMaterial) disposed.add(atlasMaterial);
			if (atlasGeometry) disposed.add(atlasGeometry);
		}
		depthMipAtlas.dispose();
	}

	for (const key of OWNED_QUAD_PROPERTIES) {
		const quad = pass[key] as FullscreenQuadLike | null | undefined;
		if (!quad || typeof quad !== 'object') continue;

		const material = quad.material ?? quad._mesh?.material;
		if (material && typeof material.dispose === 'function' && !disposed.has(material)) {
			disposed.add(material);
			material.dispose();
		}

		const geometry = quad.geometry ?? quad._mesh?.geometry;
		if (geometry && typeof geometry.dispose === 'function' && !disposed.has(geometry)) {
			disposed.add(geometry);
			geometry.dispose();
		}
	}
}

const defaultOptions: NgtpN8AOOptions = {
	aoSamples: 16,
	aoRadius: 5.0,
	aoTones: 0.0,
	denoiseSamples: 8,
	denoiseRadius: 12,
	distanceFalloff: 1.0,
	intensity: 5,
	denoiseIterations: 2.0,
	renderMode: 0,
	biasOffset: 0.0,
	biasMultiplier: 0.0,
	color: 'black',
	gammaCorrection: true,
	logarithmicDepthBuffer: false,
	screenSpaceRadius: false,
	halfRes: false,
	colorMultiply: true,
	transparencyAware: false,
	accumulate: false,
};

/**
 * Angular component that applies N8AO (N8 Ambient Occlusion) to the scene.
 *
 * N8AO is a high-quality screen-space ambient occlusion effect that adds
 * realistic shadowing to crevices, corners, and areas where objects meet.
 * It provides various quality presets and fine-grained control over the
 * AO appearance.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *   <ngtp-n8ao [options]="{ intensity: 3, aoRadius: 2 }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @example
 * ```html
 * <!-- Using quality preset -->
 * <ngtp-effect-composer>
 *   <ngtp-n8ao [options]="{ quality: 'high' }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-n8ao',
	template: `
		<ngt-primitive *args="[effect()]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpN8AO {
	/**
	 * Whether the N8AO pass is enabled.
	 * Toggling this input switches `pass.enabled` directly without rebuilding composer passes.
	 * @default true
	 */
	enabled = input(true, { transform: booleanAttribute });

	/**
	 * Configuration options for the N8AO effect.
	 * @see NgtpN8AOOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();

	/**
	 * The underlying N8AOPostPass instance.
	 * Created with the scene and camera from the effect composer.
	 */
	protected effect = computed(() => {
		const [scene, camera] = [this.effectComposer.scene(), this.effectComposer.camera()];
		const pass = new N8AOPostPass(scene, camera);
		this.effectComposer.groupPasses.add(pass);
		pass.enabled = untracked(this.enabled);
		return pass;
	});

	constructor() {
		let prevEnabledPass: unknown = null;
		let prevEnabled: boolean | null = null;

		effect(() => {
			const [n8aoEffect, enabled] = [this.effect(), this.enabled()];
			if (!n8aoEffect) return;
			const wasDisabledOnSamePass = prevEnabledPass === n8aoEffect && prevEnabled === false;
			n8aoEffect.enabled = enabled;
			if (enabled && wasDisabledOnSamePass && typeof n8aoEffect.firstFrame === 'function') {
				n8aoEffect.firstFrame();
			}
			prevEnabledPass = n8aoEffect;
			prevEnabled = enabled;
			this.store.snapshot.invalidate();
		});

		let lastPass: unknown = null;
		let lastQuality: NgtpN8AOOptions['quality'] | undefined = undefined;

		effect(() => {
			const n8aoEffect = this.effect();
			if (!n8aoEffect) return;

			const { quality, depthMips, neuralDenoise, logarithmicDepthBuffer, ...restConfigurations } = this.options();
			const config = n8aoEffect.configuration;

			const supportsDepthMips = 'depthMips' in config;
			const supportsNeuralDenoise = 'neuralDenoise' in config;
			const supportsLogDepth = 'logarithmicDepthBuffer' in config;

			const wantNeural = neuralDenoise ?? false;
			const wantDepthMips = depthMips ?? true;

			if (supportsNeuralDenoise && !wantNeural && config.neuralDenoise) {
				config.neuralDenoise = false;
			}

			let configToApply: Record<string, unknown>;
			if (quality) {
				const {
					aoSamples: _aoSamples,
					denoiseSamples: _denoiseSamples,
					denoiseRadius: _denoiseRadius,
					denoiseIterations: _denoiseIterations,
					...nonPresetConfigurations
				} = restConfigurations;
				configToApply = nonPresetConfigurations;
			} else if (supportsNeuralDenoise && wantNeural) {
				const {
					denoiseRadius: _denoiseRadius,
					denoiseIterations: _denoiseIterations,
					aoSamples,
					denoiseSamples,
					...otherConfigurations
				} = restConfigurations;
				configToApply = { ...otherConfigurations };
				if (aoSamples >= NEURAL_AO_SAMPLES_MIN && aoSamples <= NEURAL_AO_SAMPLES_MAX) {
					configToApply['aoSamples'] = aoSamples;
				}
				if (denoiseSamples >= NEURAL_DENOISE_SAMPLES_MIN && denoiseSamples <= NEURAL_DENOISE_SAMPLES_MAX) {
					configToApply['denoiseSamples'] = denoiseSamples;
				}
			} else {
				configToApply = { ...restConfigurations };
			}

			if (supportsLogDepth) {
				configToApply['logarithmicDepthBuffer'] = logarithmicDepthBuffer;
			}

			applyProps(config, configToApply);

			const qualityChanged = n8aoEffect !== lastPass || quality !== lastQuality;
			if (quality && qualityChanged) {
				const titleCaseQuality = quality.charAt(0).toUpperCase() + quality.slice(1);
				n8aoEffect.setQualityMode(titleCaseQuality);
			}
			lastPass = n8aoEffect;
			lastQuality = quality;

			if (supportsNeuralDenoise && wantNeural && !config.neuralDenoise) {
				config.neuralDenoise = true;
			}
			if (supportsDepthMips && config.depthMips !== wantDepthMips) {
				config.depthMips = wantDepthMips;
			}

			this.store.snapshot.invalidate();
		});

		effect((onCleanup) => {
			const effect = this.effect();
			onCleanup(() => disposeN8AOPass(effect));
		});
	}
}
