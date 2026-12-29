import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	inject,
	input,
	isDevMode,
} from '@angular/core';
import { injectStore, NgtArgs, NgtSelectionApi, pick, resolveRef } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { OutlineEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';
import { applyResolution } from './live-helpers';

/**
 * Configuration options for the outline effect.
 * Extends OutlineEffect options with selection management.
 */
export type NgtpOutlineOptions = Omit<
	NonNullable<ConstructorParameters<typeof OutlineEffect>[2]>,
	'visibleEdgeColor' | 'hiddenEdgeColor'
> & {
	visibleEdgeColor?: THREE.ColorRepresentation;
	hiddenEdgeColor?: THREE.ColorRepresentation;

	/**
	 * Array of objects to outline.
	 * Can be Object3D instances or ElementRefs.
	 * Not needed if using NgtSelectionApi.
	 */
	selection?: Array<THREE.Object3D | ElementRef<THREE.Object3D>>;

	/**
	 * The layer used for selection rendering.
	 * @default 10
	 */
	selectionLayer: number;

	opacity?: number;
};

const defaultOptions: NgtpOutlineOptions = {
	selectionLayer: 10,
};

/**
 * Angular component that applies an outline effect to selected objects.
 *
 * @example
 * ```html
 * <!-- with NgtSelectionApi (recommended) -->
 * <ngt-group [select]="hovered()" (pointerenter)="hovered.set(true)">
 *     <ngt-mesh>...</ngt-mesh>
 * </ngt-group>
 *
 * <ngtp-effect-composer [options]="{ autoClear: false }">
 *     <ngtp-outline [options]="{ edgeStrength: 2.5, blur: true }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @example
 * ```html
 * <!-- with manual selection -->
 * <ngtp-effect-composer [options]="{ autoClear: false }">
 *     <ngtp-outline [options]="{ selection: [meshRef.nativeElement], edgeStrength: 5 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-outline',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs],
})
export class NgtpOutline {
	/**
	 * Configuration options for the outline effect.
	 * @see NgtpOutlineOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private selectionApi = inject(NgtSelectionApi, { optional: true });
	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();

	private selection = pick(this.options, 'selection');
	private selectionLayer = pick(this.options, 'selectionLayer');

	effect = computed(() => new OutlineEffect(this.effectComposer.scene(), this.effectComposer.camera()));

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		if (opts.edgeStrength !== undefined) params['edgeStrength'] = opts.edgeStrength;
		if (opts.pulseSpeed !== undefined) params['pulseSpeed'] = opts.pulseSpeed;
		if (opts.patternScale !== undefined) params['patternScale'] = opts.patternScale;
		if (opts.visibleEdgeColor !== undefined) params['visibleEdgeColor'] = opts.visibleEdgeColor;
		if (opts.hiddenEdgeColor !== undefined) params['hiddenEdgeColor'] = opts.hiddenEdgeColor;
		if (opts.xRay !== undefined) params['xRay'] = opts.xRay;
		if (opts.multisampling !== undefined) params['multisampling'] = opts.multisampling;
		if ('patternTexture' in opts && opts.patternTexture !== undefined) {
			params['patternTexture'] = opts.patternTexture;
		}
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
						'[NGT PostProcessing]: ngtp-outline requires NgtpEffectComposer autoClear to be false for proper rendering.',
					);
				}
			});
		}

		effect(() => {
			const eff = this.effect();
			if (applyResolution(eff.resolution, this.options(), 0.5)) {
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const eff = this.effect();
			onCleanup(() => eff.dispose());
		});

		effect(() => {
			const [eff, invalidate, selectionLayer] = [this.effect(), this.store.invalidate(), this.selectionLayer()];
			eff.selection.layer = selectionLayer;
			invalidate();
		});

		effect((onCleanup) => {
			// NOTE: we run this effect if declarative NgtSelection is not enabled
			if (!this.selectionApi) {
				// NOTE: if NgtSelection is not used and selection is not provided, we throw
				if (this.selection() === undefined) {
					throw new Error('[NGT PostProcessing]: ngtp-outline requires selection input or use NgtSelection');
				}
				const cleanup = this.handleSelectionChangeEffect(this.selection, this.effect, this.store.invalidate);

				onCleanup(() => {
					cleanup?.();
				});
				return;
			}

			// NOTE: we run this effect if declarative NgtSelection is enabled
			const selectionEnabled = this.selectionApi.enabled();
			if (!selectionEnabled) return;
			const cleanup = this.handleSelectionChangeEffect(
				this.selectionApi.selected,
				this.effect,
				this.store.invalidate,
			);
			onCleanup(() => {
				cleanup?.();
			});
		});
	}

	private handleSelectionChangeEffect(
		selected: () => Array<THREE.Object3D | ElementRef<THREE.Object3D>> | undefined,
		_effect: () => OutlineEffect,
		_invalidate: () => () => void,
	) {
		const selection = selected();
		if (!selection || selection.length === 0) return;

		const [eff, invalidate] = [_effect(), _invalidate()];

		const objects: THREE.Object3D[] = [];
		for (const el of selection) {
			const obj = resolveRef(el);
			if (!obj) continue;
			objects.push(obj);
		}

		if (objects.length === 0) return;

		eff.selection.set(objects);
		invalidate();

		return () => {
			eff.selection.clear();
			invalidate();
		};
	}
}
