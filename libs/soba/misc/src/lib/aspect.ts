import { computed, Injector, Signal } from '@angular/core';
import { injectStore } from 'angular-three';
import { assertInjector } from 'ngxtension/assert-injector';

/**
 * Computes a cover-fit `[width, height, 1]` scale tuple for a plane based on the current viewport.
 *
 * @param size - Reactive `[width, height, factor?]` tuple describing the content dimensions
 * @param options - Optional configuration
 * @param options.injector - Custom injector for dependency injection context
 * @returns Signal of the cover-fit `[width, height, 1]` scale tuple
 *
 * @example
 * ```typescript
 * const scale = aspect(() => [1920, 1080, 1]);
 * ```
 */
export function aspect(
	size: () => [width: number, height: number, factor?: number],
	options?: { injector?: Injector },
): Signal<[number, number, number]> {
	return assertInjector(aspect, options?.injector, () => {
		const store = injectStore();

		return computed<[number, number, number]>(() => {
			const [width, height, factor = 1] = size();
			const vw = store.viewport.width();
			const vh = store.viewport.height();

			if (
				!Number.isFinite(width) ||
				!Number.isFinite(height) ||
				!Number.isFinite(factor) ||
				!Number.isFinite(vw) ||
				!Number.isFinite(vh) ||
				width <= 0 ||
				height <= 0 ||
				vw <= 0 ||
				vh <= 0
			) {
				return [0, 0, 1];
			}

			const scale = Math.max(vw / width, vh / height) * factor;
			return [width * scale, height * scale, 1];
		});
	});
}
