import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	inject,
	input,
} from '@angular/core';
import { injectStore, NgtArgs, NgtSelectionApi, pick, resolveRef } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { BlendFunction, BloomEffectOptions, SelectiveBloomEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';
import { areOptionsEqual } from '../pass-utils';
import { applyResolution, buildBloomParameters, syncBloomLuminance } from './live-helpers';

/**
 * Configuration options for the selective bloom effect.
 * Extends BloomEffectOptions with selection control properties.
 */
export type SelectiveBloomOptions = BloomEffectOptions & {
	/**
	 * The layer used for selection rendering.
	 * @default 10
	 */
	selectionLayer: number;

	/**
	 * Whether to invert the selection (bloom everything except selected).
	 * @default false
	 */
	inverted: boolean;

	/**
	 * Whether to ignore the background in the bloom effect.
	 * @default false
	 */
	ignoreBackground: boolean;

	opacity?: number;
};

const defaultOptions: SelectiveBloomOptions = {
	selectionLayer: 10,
	inverted: false,
	ignoreBackground: false,
};

const lightLayerRefs = new WeakMap<THREE.Object3D, Map<number, { hadLayer: boolean; refs: number }>>();

function acquireLightLayer(light: THREE.Object3D, layer: number): () => void {
	let layerMap = lightLayerRefs.get(light);
	if (!layerMap) {
		layerMap = new Map();
		lightLayerRefs.set(light, layerMap);
	}

	const existing = layerMap.get(layer);
	if (existing) {
		existing.refs += 1;
	} else {
		layerMap.set(layer, { hadLayer: light.layers.isEnabled(layer), refs: 1 });
		light.layers.enable(layer);
	}

	let released = false;
	return () => {
		if (released) return;
		released = true;

		const currentMap = lightLayerRefs.get(light);
		const current = currentMap?.get(layer);
		if (!currentMap || !current) return;

		current.refs -= 1;
		if (current.refs <= 0) {
			currentMap.delete(layer);
			if (currentMap.size === 0) {
				lightLayerRefs.delete(light);
			}
			if (!current.hadLayer) {
				light.layers.disable(layer);
			}
		}
	};
}

/**
 * Angular component that applies bloom only to selected objects.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-selective-bloom
 *         [lights]="[ambientLightRef, pointLightRef]"
 *         [selection]="[glowingMeshRef]"
 *         [options]="{ intensity: 2, luminanceThreshold: 0 }"
 *     />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-selective-bloom',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpSelectiveBloom {
	/**
	 * Light sources that should be included in the bloom calculation.
	 * Optional; lights provided here are enabled on the active selection layer.
	 * @default []
	 */
	lights = input<THREE.Object3D[] | ElementRef<THREE.Object3D | undefined>[]>([]);

	/**
	 * Objects to apply bloom to.
	 * Can be a single object, array of objects, or ElementRefs.
	 * Not needed if using NgtSelectionApi.
	 * @default []
	 */
	selection = input<
		| THREE.Object3D
		| THREE.Object3D[]
		| ElementRef<THREE.Object3D | undefined>
		| ElementRef<THREE.Object3D | undefined>[]
	>([]);

	/**
	 * Configuration options for the selective bloom effect.
	 * @see SelectiveBloomOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private selectionLayer = pick(this.options, 'selectionLayer');
	private ctorOptions = pick(this.options, ['mipmapBlur'], areOptionsEqual);

	private store = injectStore();
	private effectComposer = inject(NgtpEffectComposer);
	private selectionApi = inject(NgtSelectionApi, { optional: true });

	private resolvedLights = computed(() => this.lights().map((light) => resolveRef(light)));
	private resolvedSelection = computed(() => {
		if (this.selectionApi) {
			if (!this.selectionApi.enabled()) return [];
			return this.selectionApi.selected().map((selected) => resolveRef(selected));
		}
		const selection = this.selection();
		if (!selection) return [];
		const array = Array.isArray(selection) ? selection : [selection];
		return array.map((selected) => resolveRef(selected));
	});

	effect = computed(
		() =>
			new SelectiveBloomEffect(this.effectComposer.scene(), this.effectComposer.camera(), {
				...this.ctorOptions(),
				blendFunction: BlendFunction.ADD,
			}),
	);

	protected parameters = computed(() => {
		const opts = this.options();
		const params = buildBloomParameters(opts);

		params['inverted'] = opts.inverted;
		params['ignoreBackground'] = opts.ignoreBackground;
		params['blendMode.blendFunction'] = opts.blendFunction ?? BlendFunction.ADD;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;

		return params;
	});

	constructor() {
		effect(() => {
			const bloomEffect = this.effect();
			const opts = this.options();
			const resolutionChanged = applyResolution(bloomEffect.resolution, opts, 0.5);
			const luminanceChanged = syncBloomLuminance(bloomEffect, opts);
			if (resolutionChanged || luminanceChanged) {
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const bloomEffect = this.effect();
			onCleanup(() => bloomEffect.dispose());
		});

		effect((onCleanup) => {
			const [bloomEffect, selectionLayer, selection, invalidate] = [
				this.effect(),
				this.selectionLayer(),
				this.resolvedSelection(),
				this.store.invalidate(),
			];

			bloomEffect.selection.layer = selectionLayer;
			if (selection.length) {
				bloomEffect.selection.set(selection as THREE.Object3D[]);
			}
			invalidate();

			onCleanup(() => {
				if (selection.length) {
					bloomEffect.selection.clear();
					invalidate();
				}
			});
		});

		effect((onCleanup) => {
			const lights = this.resolvedLights();
			if (lights.length <= 0) return;

			const [layer, invalidate] = [this.selectionLayer(), this.store.invalidate()];

			const releases: (() => void)[] = [];
			for (const light of lights) {
				if (light) {
					releases.push(acquireLightLayer(light, layer));
				}
			}
			invalidate();

			onCleanup(() => {
				for (const release of releases) {
					release();
				}
				invalidate();
			});
		});
	}
}
