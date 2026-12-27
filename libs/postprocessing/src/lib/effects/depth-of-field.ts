import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	inject,
	input,
} from '@angular/core';
import { NgtArgs, NgtVector3, injectStore, omit, pick, vector3 } from 'angular-three';
import { DepthOfFieldEffect, MaskFunction } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';

/**
 * Configuration options for the depth of field effect.
 * Extends DepthOfFieldEffect options with additional target and depth texture support.
 */
export type DepthOfFieldOptions = NonNullable<ConstructorParameters<typeof DepthOfFieldEffect>[1]> &
	Partial<{ target: NgtVector3; depthTexture: { texture: THREE.Texture; packing: THREE.DepthPackingStrategies } }>;

/**
 * Angular component that applies a depth of field effect to the scene.
 *
 * This effect simulates the focus behavior of real camera lenses, blurring
 * objects that are outside the focal range. Can be configured for autofocus
 * by providing a target position.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *   <ngtp-depth-of-field [options]="{ focusDistance: 0, focalLength: 0.02, bokehScale: 2 }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @example
 * ```html
 * <!-- With autofocus target -->
 * <ngtp-effect-composer>
 *   <ngtp-depth-of-field [options]="{ target: [0, 0, 5], bokehScale: 3 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-depth-of-field',
	template: `
		<ngt-primitive *args="[effect()]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpDepthOfField {
	/**
	 * Configuration options for the depth of field effect.
	 * @see DepthOfFieldOptions
	 */
	options = input({} as DepthOfFieldOptions);

	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();

	private ctorOptions = omit(this.options, ['target', 'depthTexture']);
	private target = vector3(this.options, 'target', true);
	private depthTexture = pick(this.options, 'depthTexture');

	private composerDepthTextures = new WeakMap<
		DepthOfFieldEffect,
		{ texture: THREE.Texture; packing?: THREE.DepthPackingStrategies }
	>();
	private lastCustomTextures = new WeakMap<DepthOfFieldEffect, THREE.Texture>();
	private initialFocusDistances = new WeakMap<DepthOfFieldEffect, number>();

	/**
	 * Creates the DepthOfFieldEffect instance with the configured options.
	 */
	effect = computed(() => {
		const [camera, options] = [this.effectComposer.camera(), this.ctorOptions()];

		const dofEffect = new DepthOfFieldEffect(camera, options);

		// Temporary fix that restores DOF 6.21.3 behavior, everything since then lets shapes leak through the blur
		dofEffect.maskFunction = MaskFunction.MULTIPLY_RGB_SET_ALPHA;
		this.initialFocusDistances.set(dofEffect, dofEffect.cocMaterial.focusDistance);

		return dofEffect;
	});

	constructor() {
		effect(() => {
			const [dofEffect, target] = [this.effect(), this.target()];

			if (target) {
				if (dofEffect.target) {
					dofEffect.target.copy(target);
				} else {
					dofEffect.target = target.clone();
				}
			} else {
				dofEffect.target = null;
				const initialFocus = this.initialFocusDistances.get(dofEffect);
				if (initialFocus !== undefined) {
					dofEffect.cocMaterial.focusDistance = initialFocus;
				}
			}

			this.store.snapshot.invalidate();
		});

		const originalSetDepthTexture = DepthOfFieldEffect.prototype.setDepthTexture;

		effect((onCleanup) => {
			const [dofEffect, custom] = [this.effect(), this.depthTexture()];

			if (custom) {
				const existingTexture = dofEffect.cocMaterial.uniforms['depthBuffer']?.value as
					| THREE.Texture
					| null
					| undefined;
				if (
					existingTexture &&
					existingTexture !== custom.texture &&
					existingTexture !== this.lastCustomTextures.get(dofEffect)
				) {
					const rawPacking = dofEffect.cocMaterial.defines?.['DEPTH_PACKING'];
					const parsedPacking = rawPacking !== undefined ? Number(rawPacking) : undefined;
					this.composerDepthTextures.set(dofEffect, {
						texture: existingTexture,
						packing: Number.isFinite(parsedPacking)
							? (parsedPacking as THREE.DepthPackingStrategies)
							: undefined,
					});
				}

				this.lastCustomTextures.set(dofEffect, custom.texture);
				originalSetDepthTexture.call(dofEffect, custom.texture, custom.packing);

				dofEffect.setDepthTexture = (depthTexture, depthPacking) => {
					if (depthTexture === custom.texture) {
						originalSetDepthTexture.call(dofEffect, depthTexture, depthPacking);
					} else {
						this.composerDepthTextures.set(dofEffect, {
							texture: depthTexture,
							packing: depthPacking,
						});
					}
				};

				onCleanup(() => {
					delete (dofEffect as { setDepthTexture?: unknown }).setDepthTexture;
				});
			} else {
				this.lastCustomTextures.delete(dofEffect);
				const savedComposerDepth = this.composerDepthTextures.get(dofEffect);
				if (savedComposerDepth) {
					originalSetDepthTexture.call(dofEffect, savedComposerDepth.texture, savedComposerDepth.packing);
					this.composerDepthTextures.delete(dofEffect);
				}
			}

			this.store.snapshot.invalidate();
		});

		effect((onCleanup) => {
			const depthOfFieldEffect = this.effect();
			onCleanup(() => depthOfFieldEffect.dispose());
		});
	}
}
