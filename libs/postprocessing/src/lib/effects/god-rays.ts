import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	effect,
	inject,
	input,
	isDevMode,
	untracked,
} from '@angular/core';
import { NgtArgs, injectStore, pick, resolveRef } from 'angular-three';
import { GodRaysEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';
import { applyResolution } from './live-helpers';

/**
 * Configuration options for the god rays effect.
 * Extends GodRaysEffect options with a required sun/light source.
 */
export type GodRaysOptions = NonNullable<ConstructorParameters<typeof GodRaysEffect>[2]> & {
	/**
	 * The light source for the god rays.
	 * Can be a Mesh, Points, ElementRef, or a Signal of any of these.
	 */
	sun:
		| THREE.Mesh
		| THREE.Points
		| ElementRef<THREE.Mesh | THREE.Points>
		| (() => THREE.Mesh | THREE.Points | ElementRef<THREE.Mesh | THREE.Points> | undefined);
	opacity?: number;
};

/**
 * Angular component that applies a god rays (volumetric lighting) effect to the scene.
 *
 * This effect creates light shafts emanating from a light source, simulating
 * the way light scatters through atmospheric particles. Requires a sun/light
 * source mesh to generate the rays from.
 *
 * @example
 * ```html
 * <ngt-mesh #sun [position]="[0, 5, -10]">
 *     <ngt-sphere-geometry />
 *     <ngt-mesh-basic-material color="yellow" />
 * </ngt-mesh>
 *
 * <ngtp-effect-composer [options]="{ autoClear: false }">
 *     <ngtp-god-rays [options]="{ sun: sunRef, density: 0.96 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-god-rays',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	changeDetection: ChangeDetectionStrategy.OnPush,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class NgtpGodRays {
	/**
	 * Configuration options for the god rays effect.
	 * Must include a `sun` property with the light source reference.
	 * @see GodRaysOptions
	 */
	options = input({} as GodRaysOptions);

	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();

	private sun = pick(this.options, 'sun');

	/**
	 * Resolves the sun reference to the actual Three.js object.
	 * Handles both direct references and function references.
	 */
	private sunElement = computed(() => {
		const sun = this.sun();
		if (typeof sun === 'function') return resolveRef(sun());
		return resolveRef(sun);
	});

	private hasSun = computed(() => this.sunElement() != null);

	/**
	 * The underlying GodRaysEffect instance.
	 * Deferred until a sun light source resolves.
	 */
	effect = computed(() => {
		if (!this.hasSun()) return null;
		const sun = untracked(this.sunElement);
		if (!sun) return null;
		return new GodRaysEffect(this.effectComposer.camera(), sun);
	});

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		const sun = this.sunElement();
		if (sun) params['lightSource'] = sun;
		if (opts.samples !== undefined) params['godRaysMaterial.samples'] = opts.samples;
		if (opts.density !== undefined) params['godRaysMaterial.density'] = opts.density;
		if (opts.decay !== undefined) params['godRaysMaterial.decay'] = opts.decay;
		if (opts.weight !== undefined) params['godRaysMaterial.weight'] = opts.weight;
		if (opts.exposure !== undefined) params['godRaysMaterial.exposure'] = opts.exposure;
		if (opts.clampMax !== undefined) params['godRaysMaterial.maxIntensity'] = opts.clampMax;
		if (opts.blur !== undefined) params['blurPass.enabled'] = opts.blur;
		if (opts.kernelSize !== undefined) params['blurPass.kernelSize'] = opts.kernelSize;
		if (opts.blendFunction !== undefined) params['blendMode.blendFunction'] = opts.blendFunction;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;

		return params;
	});

	constructor() {
		if (isDevMode()) {
			let warnedAutoClear = false;
			effect(() => {
				if (!warnedAutoClear && this.effectComposer.autoClear() !== false) {
					warnedAutoClear = true;
					console.warn(
						'[NGT PostProcessing]: ngtp-god-rays requires NgtpEffectComposer autoClear to be false for proper rendering.',
					);
				}
			});
		}

		effect(() => {
			const godRays = this.effect();
			if (!godRays) return;

			if (applyResolution(godRays.resolution, this.options(), 0.5)) {
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const eff = this.effect();
			if (!eff) return;
			onCleanup(() => eff.dispose());
		});
	}
}
