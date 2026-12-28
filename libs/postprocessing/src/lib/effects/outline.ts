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
import { injectStore, NgtArgs, NgtSelectionApi, omit, pick, resolveRef } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { OutlineEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from '../effect-composer';
import { areOptionsEqual } from '../pass-utils';

/**
 * Configuration options for the outline effect.
 * Extends OutlineEffect options with selection management.
 */
export type NgtpOutlineOptions = ConstructorParameters<typeof OutlineEffect>[2] & {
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
		<ngt-primitive *args="[effect()]" />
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
	private effectOptions = omit(this.options, ['selection', 'selectionLayer'], areOptionsEqual);

	effect = computed(
		() => new OutlineEffect(this.effectComposer.scene(), this.effectComposer.camera(), this.effectOptions()),
	);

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

		effect((onCleanup) => {
			const effect = this.effect();
			onCleanup(() => effect.dispose());
		});

		effect(() => {
			const [effect, invalidate, selectionLayer] = [
				this.effect(),
				this.store.invalidate(),
				this.selectionLayer(),
			];
			effect.selection.layer = selectionLayer;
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

		const [effect, invalidate] = [_effect(), _invalidate()];

		const objects: THREE.Object3D[] = [];
		for (const el of selection) {
			const obj = resolveRef(el);
			if (!obj) continue;
			objects.push(obj);
		}

		if (objects.length === 0) return;

		effect.selection.set(objects);
		invalidate();

		return () => {
			effect.selection.clear();
			invalidate();
		};
	}
}
