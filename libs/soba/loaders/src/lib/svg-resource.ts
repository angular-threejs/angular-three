import { isPlatformBrowser } from '@angular/common';
import { inject, Injector, PLATFORM_ID, resource, ResourceRef } from '@angular/core';
import { assertInjector } from 'ngxtension/assert-injector';
import { SVGLoader, SVGResult } from 'three-stdlib';

/**
 * Input type for SVG loading functions.
 * Can be a URL string, an inline SVG markup object (`{ svg: string }`), or nullish to stay idle.
 */
export type NgtsSVGSource = string | { svg: string } | null | undefined;

const urlCache = new Map<string, Promise<SVGResult>>();

function loadSvgUrl(url: string): Promise<SVGResult> {
	const cached = urlCache.get(url);
	if (cached) {
		return cached;
	}

	let loadPromise: Promise<SVGResult>;
	try {
		loadPromise = new SVGLoader().loadAsync(url);
	} catch (error) {
		return Promise.reject(error);
	}

	const tracked = loadPromise.catch((error) => {
		if (urlCache.get(url) === tracked) {
			urlCache.delete(url);
		}
		throw error;
	});

	urlCache.set(url, tracked);
	return tracked;
}

/**
 * Creates a resource for loading and parsing SVG files or inline SVG markup using `SVGLoader`.
 *
 * URL sources are loaded via `SVGLoader.loadAsync` (using `THREE.DefaultLoadingManager`) and cached
 * across consumers. Inline `{ svg: string }` sources are parsed directly with `SVGLoader.parse` and
 * are never stored in the URL cache. Non-browser environments or environments without `DOMParser`
 * remain idle cleanly.
 *
 * @param input - Signal or getter returning an SVG URL, inline `{ svg: string }` markup, or nullish
 * @param options - Configuration options
 * @param options.injector - Optional injector for dependency injection context
 * @returns A `ResourceRef` containing the parsed `SVGResult`
 *
 * @example
 * ```typescript
 * // Load SVG from URL
 * const logo = svgResource(() => '/assets/logo.svg');
 *
 * // Parse inline SVG markup
 * const badge = svgResource(() => ({
 *     svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000" /></svg>',
 * }));
 * ```
 */
export function svgResource(
	input: () => NgtsSVGSource,
	{ injector }: { injector?: Injector } = {},
): ResourceRef<SVGResult | undefined> {
	return assertInjector(svgResource, injector, () => {
		const platformId = inject(PLATFORM_ID);

		return resource({
			params: () => {
				if (!isPlatformBrowser(platformId) || typeof DOMParser === 'undefined') {
					return undefined;
				}

				const source = input();
				if (source == null) {
					return undefined;
				}

				if (typeof source === 'string') {
					return source === '' ? undefined : source;
				}

				return source.svg === '' ? undefined : source;
			},
			loader: async ({ params }) => {
				if (typeof params === 'string') {
					return loadSvgUrl(params);
				}

				return new SVGLoader().parse(params.svg);
			},
		});
	});
}

/**
 * Preloads an SVG URL into the cache for faster subsequent loading.
 * Rejections are swallowed so failed preloads do not cause unhandled promise rejections.
 *
 * @param url - The SVG URL to preload
 *
 * @example
 * ```typescript
 * svgResource.preload('/assets/logo.svg');
 * ```
 */
svgResource.preload = (url: string): void => {
	if (!url || typeof DOMParser === 'undefined') {
		return;
	}

	loadSvgUrl(url).catch(() => undefined);
};

/**
 * Clears cached SVG URL results.
 *
 * @param url - Optional SVG URL to evict from cache. If omitted, clears the entire cache.
 *
 * @example
 * ```typescript
 * // Clear a single cached URL
 * svgResource.clear('/assets/logo.svg');
 *
 * // Clear all cached SVG URLs
 * svgResource.clear();
 * ```
 */
svgResource.clear = (url?: string): void => {
	if (url !== undefined) {
		urlCache.delete(url);
	} else {
		urlCache.clear();
	}
};
