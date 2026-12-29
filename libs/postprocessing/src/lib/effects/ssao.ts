import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
	untracked,
} from '@angular/core';
import { NgtArgs, injectStore, pick } from 'angular-three';
import { BlendFunction, SSAOEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';
import { applyResolution } from './live-helpers';

export type SSAOOptions = Omit<
	NonNullable<ConstructorParameters<typeof SSAOEffect>[2]>,
	'color' | 'normalDepthBuffer'
> & {
	color?: THREE.ColorRepresentation | null;
	normalDepthBuffer?: THREE.Texture | null;
	opacity?: number;
};

@Component({
	selector: 'ngtp-ssao',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpSSAO {
	options = input({} as SSAOOptions);

	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();
	private normalDepthBuffer = pick(this.options, 'normalDepthBuffer');

	effect = computed(() => {
		const [normalPass, downSamplingPass, customNormalDepthBuffer] = [
			this.effectComposer.normalPass(),
			this.effectComposer.downSamplingPass(),
			this.normalDepthBuffer(),
		];

		if (normalPass === null && downSamplingPass === null && customNormalDepthBuffer == null) {
			console.error(
				'[NGT Postprocessing] Please enable the NormalPass in the EffectComposer in order to use SSAO.',
			);
			return null;
		}

		const camera = this.effectComposer.camera();
		const resolvedNormalDepthBuffer =
			customNormalDepthBuffer ?? (downSamplingPass ? downSamplingPass.texture : null);
		const normalBuffer =
			!resolvedNormalDepthBuffer && normalPass
				? (normalPass as { texture: THREE.Texture }).texture
				: (null as unknown as THREE.Texture);

		return new SSAOEffect(camera, normalBuffer, {
			blendFunction: BlendFunction.MULTIPLY,
			samples: 30,
			rings: 4,
			distanceThreshold: 1.0,
			distanceFalloff: 0.0,
			rangeThreshold: 0.5,
			rangeFalloff: 0.1,
			luminanceInfluence: 0.9,
			radius: 1,
			bias: 0.5,
			intensity: 1.0,
			color: undefined,
			normalDepthBuffer: resolvedNormalDepthBuffer ?? undefined,
			resolutionScale: untracked(() => this.effectComposer.resolutionScale()) ?? 1,
			depthAwareUpsampling: true,
		});
	});

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		if (opts.intensity !== undefined) params['intensity'] = opts.intensity;
		if (opts.luminanceInfluence !== undefined) params['luminanceInfluence'] = opts.luminanceInfluence;
		if (opts.depthAwareUpsampling !== undefined) params['depthAwareUpsampling'] = opts.depthAwareUpsampling;
		if ('color' in opts && opts.color !== undefined) params['color'] = opts.color;
		if (opts.blendFunction !== undefined) params['blendMode.blendFunction'] = opts.blendFunction;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;
		if (opts.samples !== undefined) params['ssaoMaterial.samples'] = opts.samples;
		if (opts.rings !== undefined) params['ssaoMaterial.rings'] = opts.rings;
		if (opts.minRadiusScale !== undefined) params['ssaoMaterial.minRadiusScale'] = opts.minRadiusScale;
		if (opts.bias !== undefined) params['ssaoMaterial.bias'] = opts.bias;
		if (opts.fade !== undefined) params['ssaoMaterial.fade'] = opts.fade;
		if (opts.radius !== undefined) params['ssaoMaterial.radius'] = Math.min(Math.max(opts.radius, 1e-6), 1);

		return params;
	});

	constructor() {
		// apply coupled cutoff uniforms in deterministic order
		effect(() => {
			const ssaoEffect = this.effect();
			if (!ssaoEffect) return;

			const opts = this.options();
			const material = ssaoEffect.ssaoMaterial;
			const distanceCutoff = material.uniforms['distanceCutoff']?.value as THREE.Vector2;
			const proximityCutoff = material.uniforms['proximityCutoff']?.value as THREE.Vector2;

			const prevDistX = distanceCutoff.x;
			const prevDistY = distanceCutoff.y;
			const prevProxX = proximityCutoff.x;
			const prevProxY = proximityCutoff.y;

			material.distanceThreshold = opts.distanceThreshold ?? 1.0;
			material.distanceFalloff = opts.distanceFalloff ?? 0.0;
			material.proximityThreshold = opts.rangeThreshold ?? 0.5;
			material.proximityFalloff = opts.rangeFalloff ?? 0.1;

			if (opts.worldDistanceThreshold !== undefined) {
				material.worldDistanceThreshold = opts.worldDistanceThreshold;
			}
			if (opts.worldDistanceFalloff !== undefined) {
				material.worldDistanceFalloff = opts.worldDistanceFalloff;
			}
			if (opts.worldProximityThreshold !== undefined) {
				material.worldProximityThreshold = opts.worldProximityThreshold;
			}
			if (opts.worldProximityFalloff !== undefined) {
				material.worldProximityFalloff = opts.worldProximityFalloff;
			}

			if (
				distanceCutoff.x !== prevDistX ||
				distanceCutoff.y !== prevDistY ||
				proximityCutoff.x !== prevProxX ||
				proximityCutoff.y !== prevProxY
			) {
				this.store.snapshot.invalidate();
			}
		});

		effect(() => {
			const ssaoEffect = this.effect();
			if (!ssaoEffect) return;

			if (applyResolution(ssaoEffect.resolution, this.options(), this.effectComposer.resolutionScale() ?? 1)) {
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const ssaoEffect = this.effect();
			if (!ssaoEffect) return;
			onCleanup(() => ssaoEffect.dispose());
		});
	}
}
