import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, computed, effect, input } from '@angular/core';
import { NgtArgs, injectStore, pick } from 'angular-three';
import { GridEffect } from 'postprocessing';

/**
 * Configuration options for the grid effect.
 * Extends GridEffect options with optional size configuration.
 */
export type GridOptions = NonNullable<ConstructorParameters<typeof GridEffect>[0]> &
	Partial<{
		/** Custom size for the grid effect */
		size: { width: number; height: number };
		opacity: number;
	}>;

/**
 * Angular component that applies a grid overlay effect to the scene.
 *
 * This effect overlays a grid pattern on the rendered scene, which can be
 * useful for technical visualization or stylized effects.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-grid [options]="{ scale: 1.5, lineWidth: 0.5 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-grid',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	changeDetection: ChangeDetectionStrategy.OnPush,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class NgtpGrid {
	/**
	 * Configuration options for the grid effect.
	 * @see GridOptions
	 */
	options = input({} as GridOptions);

	private store = injectStore();
	private size = pick(this.options, 'size');

	/** The underlying GridEffect instance */
	effect = computed(() => new GridEffect());

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		if (opts.scale !== undefined) params['scale'] = opts.scale;
		if (opts.lineWidth !== undefined) params['lineWidth'] = opts.lineWidth;
		if (opts.blendFunction !== undefined) params['blendMode.blendFunction'] = opts.blendFunction;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;

		return params;
	});

	constructor() {
		let hadCustomSize = false;
		let lastEffect: GridEffect | undefined;

		effect(() => {
			const [size, eff] = [this.size(), this.effect()];
			if (eff !== lastEffect) {
				lastEffect = eff;
				hadCustomSize = false;
			}
			if (size) {
				hadCustomSize = true;
				eff.setSize(size.width, size.height);
				this.store.snapshot.invalidate();
			} else if (hadCustomSize) {
				hadCustomSize = false;
				const { width, height } = this.store.snapshot.size;
				const dpr = this.store.snapshot.viewport.dpr;
				eff.setSize(width * dpr, height * dpr);
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const eff = this.effect();
			onCleanup(() => eff.dispose());
		});
	}
}
