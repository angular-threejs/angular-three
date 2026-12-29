import { effect, Injector, Resource, resourceFromSnapshots, signal, untracked } from '@angular/core';
import { injectStore, loaderResource, NgtLoader, NgtLoaderProto } from 'angular-three';
import { assertInjector } from 'ngxtension/assert-injector';
import * as THREE from 'three';

/**
 * Six face image URLs for a cube texture in Three.js order:
 * `[px, nx, py, ny, pz, nz]`.
 */
export type NgtsCubeTextureFiles = readonly [string, string, string, string, string, string];

/**
 * Configuration options for `cubeTextureResource`.
 */
export interface NgtsCubeTextureOptions {
	/** Base URL path prepended to each cube face filename. */
	path?: string;
	/** Color space applied to the loaded cube texture. */
	colorSpace?: THREE.ColorSpace;
	/** Custom configuration callback invoked on the CubeTextureLoader before loading. */
	extensions?: (loader: THREE.CubeTextureLoader) => void;
	/** Callback fired when the cube texture finishes loading. */
	onLoad?: (texture: THREE.CubeTexture) => void;
	/** Optional injector for DI context. */
	injector?: Injector;
}

/**
 * Resource returned by `cubeTextureResource`, exposing `Resource` signals plus `reload()` and `destroy()`.
 */
export interface NgtsCubeTextureResource extends Resource<THREE.CubeTexture | undefined> {
	reload(): boolean;
	destroy(): void;
}

function validateCubeTextureFiles(files: unknown): Error | null {
	if (!Array.isArray(files) || files.length !== 6) {
		return new Error(
			`[NGT] cubeTextureResource requires exactly 6 face URLs, received ${Array.isArray(files) ? files.length : typeof files}.`,
		);
	}

	for (let i = 0; i < files.length; i++) {
		const face = files[i];
		if (typeof face !== 'string' || face.trim() === '') {
			return new Error(`[NGT] cubeTextureResource face URL at index ${i} must be a non-empty string.`);
		}
	}

	return null;
}

function createCubeTextureCacheKey(
	path?: string,
	colorSpace?: THREE.ColorSpace,
	extensions?: (loader: THREE.CubeTextureLoader) => void,
) {
	return [path ?? '', colorSpace ?? THREE.SRGBColorSpace, extensions] as const;
}

function createCubeTextureExtensions(path?: string, extensions?: (loader: THREE.CubeTextureLoader) => void) {
	return (loader: NgtLoader<THREE.CubeTexture>) => {
		const cubeLoader = loader as unknown as THREE.CubeTextureLoader;
		if (path) {
			cubeLoader.setPath(path);
		}
		extensions?.(cubeLoader);
	};
}

/**
 * Creates a resource for loading six-face `THREE.CubeTexture` cubemaps using Angular's resource API.
 *
 * Wraps `THREE.CubeTextureLoader` via `loaderResource` using the nested-tuple dispatch pattern,
 * unwraps the resulting single `THREE.CubeTexture`, applies `colorSpace` synchronously on resolution,
 * and initializes the texture with the active WebGL renderer.
 *
 * @param files - Signal of six cube face URLs (`[px, nx, py, ny, pz, nz]`), or `null`/`undefined` for idle state
 * @param options - Configuration options
 * @returns An `NgtsCubeTextureResource` containing the loaded `THREE.CubeTexture`
 *
 * @example
 * ```typescript
 * const skybox = cubeTextureResource(
 *     () => ['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png'],
 *     { path: '/textures/cube/' },
 * );
 * ```
 */
export function cubeTextureResource(
	files: () => NgtsCubeTextureFiles | null | undefined,
	{ path, colorSpace, extensions, onLoad, injector }: NgtsCubeTextureOptions = {},
): NgtsCubeTextureResource {
	return assertInjector(cubeTextureResource, injector, () => {
		const store = injectStore();
		const destroyed = signal(false);
		const cacheKey = createCubeTextureCacheKey(path, colorSpace, extensions);
		const loaderExtensions = createCubeTextureExtensions(path, extensions);

		const inner = loaderResource<THREE.CubeTexture, string[], NgtLoaderProto<THREE.CubeTexture>>(
			() => THREE.CubeTextureLoader as unknown as NgtLoaderProto<THREE.CubeTexture>,
			() => {
				const currentFiles = files();
				if (currentFiles == null || validateCubeTextureFiles(currentFiles) !== null) {
					return [];
				}
				return [currentFiles] as unknown as string[];
			},
			{
				cacheKey: () => cacheKey,
				extensions: loaderExtensions,
			},
		);

		const unwrapped = resourceFromSnapshots<THREE.CubeTexture | undefined>(() => {
			if (destroyed()) {
				return { status: 'idle', value: undefined };
			}

			const currentFiles = files();
			if (currentFiles == null) {
				return { status: 'idle', value: undefined };
			}

			const validationError = validateCubeTextureFiles(currentFiles);
			if (validationError) {
				return { status: 'error', error: validationError };
			}

			const snap = inner.snapshot();
			if (snap.status === 'error') {
				return snap;
			}

			const texture = snap.value?.[0];
			// apply colorSpace synchronously so readers and gl.initTexture observe it immediately
			if ((snap.status === 'resolved' || snap.status === 'local') && texture && colorSpace !== undefined) {
				texture.colorSpace = colorSpace;
			}

			return { status: snap.status, value: texture };
		});

		const cubeResource: NgtsCubeTextureResource = {
			value: unwrapped.value,
			status: unwrapped.status,
			error: unwrapped.error,
			isLoading: unwrapped.isLoading,
			snapshot: unwrapped.snapshot,
			hasValue: unwrapped.hasValue.bind(unwrapped) as NgtsCubeTextureResource['hasValue'],
			reload: () => {
				if (untracked(destroyed)) return false;
				const currentFiles = untracked(files);
				if (currentFiles == null || validateCubeTextureFiles(currentFiles) !== null) {
					return false;
				}
				return inner.reload();
			},
			destroy: () => {
				destroyed.set(true);
				inner.destroy();
			},
		};

		effect(() => {
			if (!cubeResource.hasValue()) return;
			const texture = cubeResource.value();
			if (!texture) return;

			if (onLoad) onLoad(texture);

			const gl = store.snapshot.gl;
			if (gl && 'initTexture' in gl) {
				gl.initTexture(texture);
			}
		});

		return cubeResource;
	});
}

/**
 * Preloads a six-face cube texture into the loader cache for faster subsequent loading.
 *
 * @param files - Six cube face URLs (`[px, nx, py, ny, pz, nz]`)
 * @param options - Optional configuration matching the runtime `cubeTextureResource` call
 *
 * @example
 * ```typescript
 * cubeTextureResource.preload(['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png'], {
 *     path: '/textures/cube/',
 * });
 * ```
 */
cubeTextureResource.preload = (
	files: NgtsCubeTextureFiles,
	options: Omit<NgtsCubeTextureOptions, 'injector' | 'onLoad'> = {},
): void => {
	if (validateCubeTextureFiles(files) !== null) return;
	const { path, colorSpace, extensions } = options;

	loaderResource.preload(
		THREE.CubeTextureLoader as unknown as NgtLoaderProto<THREE.CubeTexture>,
		[files] as unknown as string[],
		createCubeTextureExtensions(path, extensions),
		createCubeTextureCacheKey(path, colorSpace, extensions),
	);
};

/**
 * Clears a cached six-face cube texture from the loader cache.
 *
 * @param files - Six cube face URLs to clear
 *
 * @example
 * ```typescript
 * cubeTextureResource.clear(['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png']);
 * ```
 */
cubeTextureResource.clear = (files: NgtsCubeTextureFiles): void => {
	loaderResource.clear([...files]);
};
