import { effect, Injector, resource, ResourceRef } from '@angular/core';
import { injectStore, is, NgtLoaderResults } from 'angular-three';
import { assertInjector } from 'ngxtension/assert-injector';
import * as THREE from 'three';
import { KTX2Loader } from 'three-stdlib';

const DEFAULT_BASIS_PATH = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/';
const DEFAULT_WORKER_LIMIT = 4;
const IDLE_DISPOSE_MS = 1500;

let defaultBasisPath = DEFAULT_BASIS_PATH;

/**
 * Texture type returned by `KTX2Loader`.
 */
export type NgtsKTX2Texture = THREE.CompressedTexture | THREE.DataTexture;

/**
 * Configuration options for `ktx2Resource`.
 */
export interface NgtsKTX2ResourceOptions<TUrl extends string | string[] | Record<string, string>> {
	/** Path to Apache-2.0 Basis Universal transcoder files (`basis_transcoder.js` + `.wasm`). */
	basisPath?: string;
	/** Max Web Workers per loader pool. @default 4 */
	workerLimit?: number;
	/** Custom configuration callback invoked on the KTX2Loader before loading. */
	extensions?: (loader: KTX2Loader) => void;
	/** Callback fired when texture(s) finish loading. */
	onLoad?: (data: NgtLoaderResults<TUrl, NgtsKTX2Texture>) => void;
	/** Optional injector for DI context. */
	injector?: Injector;
}

type KTX2LoaderInternal = KTX2Loader & {
	init?: () => Promise<unknown>;
	transcoderPending?: Promise<unknown> | null;
};

interface Ktx2Config {
	basisPath: string;
	workerLimit: number;
	extensions?: (loader: KTX2Loader) => void;
}

interface LoaderGeneration {
	loader: KTX2LoaderInternal;
	activeCount: number;
	poisoned: boolean;
	disposeTimer: ReturnType<typeof setTimeout> | null;
}

interface Ktx2CacheEntry {
	currentGeneration: LoaderGeneration | null;
	promises: Map<string, Promise<NgtsKTX2Texture>>;
}

interface ConfigBucket {
	defaultEntry?: Ktx2CacheEntry;
	extEntries: WeakMap<(loader: KTX2Loader) => void, Ktx2CacheEntry>;
}

type RendererKtx2Cache = Map<string, ConfigBucket>;

const rendererCaches = new WeakMap<THREE.WebGLRenderer, RendererKtx2Cache>();
const inFlightByUrl = new Map<string, Promise<void>>();
const trackedTranscoders = new WeakSet<Promise<unknown>>();
const disposedGenerations = new WeakSet<LoaderGeneration>();

function createCacheEntry(): Ktx2CacheEntry {
	return {
		currentGeneration: null,
		promises: new Map(),
	};
}

function validateWorkerLimit(workerLimit: number): void {
	if (!Number.isInteger(workerLimit) || workerLimit < 1) {
		throw new RangeError('ktx2Resource: workerLimit must be a positive integer.');
	}
}

function resolveConfig(options?: {
	basisPath?: string;
	workerLimit?: number;
	extensions?: (loader: KTX2Loader) => void;
}): Ktx2Config {
	return {
		basisPath: options?.basisPath ?? defaultBasisPath,
		workerLimit: options?.workerLimit ?? DEFAULT_WORKER_LIMIT,
		extensions: options?.extensions,
	};
}

function getBucketKey(config: Ktx2Config): string {
	return `${config.basisPath}\0${config.workerLimit}`;
}

function getOrCreateEntry(gl: THREE.WebGLRenderer, config: Ktx2Config): Ktx2CacheEntry {
	let rendererCache = rendererCaches.get(gl);
	if (!rendererCache) {
		rendererCache = new Map();
		rendererCaches.set(gl, rendererCache);
	}

	const bucketKey = getBucketKey(config);
	let bucket = rendererCache.get(bucketKey);
	if (!bucket) {
		bucket = { extEntries: new WeakMap() };
		rendererCache.set(bucketKey, bucket);
	}

	if (!config.extensions) {
		if (!bucket.defaultEntry) {
			bucket.defaultEntry = createCacheEntry();
		}
		return bucket.defaultEntry;
	}

	let entry = bucket.extEntries.get(config.extensions);
	if (!entry) {
		entry = createCacheEntry();
		bucket.extEntries.set(config.extensions, entry);
	}
	return entry;
}

function findEntry(gl: THREE.WebGLRenderer, config: Ktx2Config): Ktx2CacheEntry | undefined {
	const rendererCache = rendererCaches.get(gl);
	if (!rendererCache) return undefined;

	const bucket = rendererCache.get(getBucketKey(config));
	if (!bucket) return undefined;

	return config.extensions ? bucket.extEntries.get(config.extensions) : bucket.defaultEntry;
}

function normalizeInputs(input: string | string[] | Record<string, string>): string[] {
	let urls: string[] = [];
	if (Array.isArray(input)) {
		urls = input;
	} else if (typeof input === 'string') {
		urls = [input];
	} else {
		urls = Object.values(input);
	}

	return urls.map((url) => (!url || url.trim() === '' ? '' : url));
}

function normalizeLoadError(url: string, error: unknown): Error {
	if (error instanceof Error) return error;
	const message =
		typeof error === 'object' && error !== null && 'message' in error
			? String((error as { message: unknown }).message)
			: String(error);
	return new Error(`[NGT] Could not load ${url}: ${message}`);
}

function poisonGeneration(entry: Ktx2CacheEntry, gen: LoaderGeneration) {
	gen.poisoned = true;
	if (entry.currentGeneration === gen) {
		entry.currentGeneration = null;
	}
}

function disposeGeneration(entry: Ktx2CacheEntry, gen: LoaderGeneration) {
	if (gen.disposeTimer !== null) {
		clearTimeout(gen.disposeTimer);
		gen.disposeTimer = null;
	}

	if (entry.currentGeneration === gen) {
		entry.currentGeneration = null;
	}

	if (disposedGenerations.has(gen)) return;
	disposedGenerations.add(gen);

	// guard dispose() on transcoderPending so three-stdlib's _activeLoaders never underflows
	if (gen.loader.transcoderPending != null) {
		gen.loader.dispose();
	}
}

function trackTranscoder(entry: Ktx2CacheEntry, gen: LoaderGeneration) {
	const pending = gen.loader.transcoderPending;
	if (!pending || trackedTranscoders.has(pending)) return;
	trackedTranscoders.add(pending);
	void pending.catch(() => {
		poisonGeneration(entry, gen);
		if (gen.activeCount === 0) {
			disposeGeneration(entry, gen);
		}
	});
}

async function isTranscoderRejected(loader: KTX2LoaderInternal): Promise<boolean> {
	const pending = loader.transcoderPending;
	if (!pending) return false;
	return Promise.race([
		pending.then(
			() => false,
			() => true,
		),
		Promise.resolve().then(() => false),
	]);
}

function getOrCreateGeneration(
	entry: Ktx2CacheEntry,
	gl: THREE.WebGLRenderer,
	config: Ktx2Config,
): LoaderGeneration {
	if (entry.currentGeneration && !entry.currentGeneration.poisoned) {
		return entry.currentGeneration;
	}

	// uses THREE.DefaultLoadingManager directly without custom managers or URL fragments
	const loader = new KTX2Loader() as KTX2LoaderInternal;
	const gen: LoaderGeneration = {
		loader,
		activeCount: 0,
		poisoned: false,
		disposeTimer: null,
	};

	if (typeof loader.init === 'function') {
		const originalInit = loader.init.bind(loader);
		loader.init = () => {
			const pending = originalInit();
			trackTranscoder(entry, gen);
			return pending;
		};
	}

	loader.setTranscoderPath(config.basisPath);
	loader.setWorkerLimit(config.workerLimit);
	config.extensions?.(loader);
	loader.detectSupport(gl);

	entry.currentGeneration = gen;
	return gen;
}

function scheduleIdleDisposal(entry: Ktx2CacheEntry, gen: LoaderGeneration) {
	if (gen.disposeTimer !== null) {
		clearTimeout(gen.disposeTimer);
	}

	gen.disposeTimer = setTimeout(() => {
		gen.disposeTimer = null;
		if (gen.activeCount === 0) {
			disposeGeneration(entry, gen);
		}
	}, IDLE_DISPOSE_MS);
}

function loadKTX2Url(url: string, gl: THREE.WebGLRenderer, config: Ktx2Config): Promise<NgtsKTX2Texture> {
	if (!Number.isInteger(config.workerLimit) || config.workerLimit < 1) {
		return Promise.reject(new RangeError('ktx2Resource: workerLimit must be a positive integer.'));
	}

	const entry = getOrCreateEntry(gl, config);
	const cached = entry.promises.get(url);
	if (cached) return cached;

	// serialize cross-config loads of the same URL so FileLoader's in-flight map
	// and KTX2Loader's _taskCache never share an ArrayBuffer across configurations
	const previousInFlight = inFlightByUrl.get(url);
	const urlLock: { release?: () => void } = {};
	const currentLock = new Promise<void>((resolve) => {
		urlLock.release = resolve;
	});
	inFlightByUrl.set(url, currentLock);

	// defer execution to a microtask so entry.promises.set(url, promise) always runs before setup can throw synchronously
	const promise: Promise<NgtsKTX2Texture> = Promise.resolve().then(async () => {
		let gen: LoaderGeneration | null = null;

		try {
			if (previousInFlight) {
				await previousInFlight.catch(() => undefined);
			}

			gen = getOrCreateGeneration(entry, gl, config);
			if (gen.disposeTimer !== null) {
				clearTimeout(gen.disposeTimer);
				gen.disposeTimer = null;
			}
			gen.activeCount++;

			const activeGen = gen;
			return await new Promise<NgtsKTX2Texture>((resolve, reject) => {
				// bypass THREE.Cache.get synchronously during FileLoader.load so resolveURL runs exactly once
				// inside Three.js and stale cached buffers never hit KTX2Loader's _taskCache
				const wasCacheEnabled = THREE.Cache.enabled;
				if (wasCacheEnabled) {
					THREE.Cache.enabled = false;
				}
				try {
					activeGen.loader.load(
						url,
						(texture) => resolve(texture as NgtsKTX2Texture),
						undefined,
						(error) => reject(normalizeLoadError(url, error)),
					);
				} catch (error) {
					reject(error);
				} finally {
					if (wasCacheEnabled) {
						THREE.Cache.enabled = true;
					}
				}
			});
		} catch (error) {
			if (entry.promises.get(url) === promise) {
				entry.promises.delete(url);
			}

			if (gen && !gen.poisoned) {
				trackTranscoder(entry, gen);
				if (await isTranscoderRejected(gen.loader)) {
					poisonGeneration(entry, gen);
				}
			}

			throw error;
		} finally {
			if (inFlightByUrl.get(url) === currentLock) {
				inFlightByUrl.delete(url);
			}
			urlLock.release?.();

			if (gen) {
				gen.activeCount--;
				if (gen.activeCount === 0) {
					if (gen.poisoned) {
						disposeGeneration(entry, gen);
					} else {
						scheduleIdleDisposal(entry, gen);
					}
				}
			}
		}
	});

	entry.promises.set(url, promise);
	return promise;
}

/**
 * Creates a resource for loading Basis Universal / KTX2 compressed textures using Angular's resource API.
 *
 * Wraps `KTX2Loader` from `three-stdlib` with renderer-scoped caching, automatic `detectSupport(gl)`,
 * failure recovery, cross-config URL serialization, and idle worker-pool disposal. Loaded textures
 * are automatically initialized with the active WebGL renderer.
 *
 * @param input - Signal of the URL(s) of the `.ktx2` texture(s) to load
 * @param options - Configuration options
 * @returns A ResourceRef containing the loaded KTX2 texture(s)
 *
 * @example
 * ```typescript
 * // single KTX2 texture
 * const texture = ktx2Resource(() => '/textures/albedo.ktx2');
 *
 * // multiple named KTX2 textures with custom local Basis transcoder path
 * const maps = ktx2Resource(
 *     () => ({
 *         map: '/textures/albedo.ktx2',
 *         normalMap: '/textures/normal.ktx2',
 *     }),
 *     { basisPath: '/basis/' },
 * );
 * ```
 */
export function ktx2Resource<TUrl extends string | string[] | Record<string, string>>(
	input: () => TUrl,
	{ basisPath, workerLimit = DEFAULT_WORKER_LIMIT, extensions, onLoad, injector }: NgtsKTX2ResourceOptions<TUrl> = {},
): ResourceRef<NgtLoaderResults<TUrl, NgtsKTX2Texture> | undefined> {
	return assertInjector(ktx2Resource, injector, () => {
		const store = injectStore();

		const ktx2 = resource({
			params: () => {
				const gl = store.gl();
				if (!gl) return undefined;

				const urls = input();
				const normalizedUrls = normalizeInputs(urls);
				const config = resolveConfig({ basisPath, workerLimit, extensions });
				return { gl, urls, normalizedUrls, config };
			},
			loader: async ({ params }) => {
				validateWorkerLimit(params.config.workerLimit);

				const loadedResults = await Promise.all(
					params.normalizedUrls.map((url) =>
						url === '' ? Promise.resolve(null) : loadKTX2Url(url, params.gl, params.config),
					),
				);

				if (Array.isArray(params.urls)) {
					return loadedResults as NgtLoaderResults<TUrl, NgtsKTX2Texture>;
				}

				if (typeof params.urls === 'string') {
					return loadedResults[0] as NgtLoaderResults<TUrl, NgtsKTX2Texture>;
				}

				const keys = Object.keys(params.urls);
				return keys.reduce(
					(result, key, index) => {
						(result as Record<string, unknown>)[key] = loadedResults[index];
						return result;
					},
					{} as Record<string, unknown>,
				) as NgtLoaderResults<TUrl, NgtsKTX2Texture>;
			},
		});

		effect(() => {
			if (!ktx2.hasValue()) return;
			const result = ktx2.value();
			if (!result) return;

			if (onLoad) onLoad(result);

			const gl = store.snapshot.gl;
			if (gl && 'initTexture' in gl) {
				let textures: Array<NgtsKTX2Texture | null | undefined>;

				if (Array.isArray(result)) {
					textures = result;
				} else if (is.three<NgtsKTX2Texture>(result, 'isTexture')) {
					textures = [result];
				} else {
					textures = Object.values(result);
				}

				for (const texture of textures) {
					if (texture) gl.initTexture(texture);
				}
			}
		});

		return ktx2;
	});
}

/**
 * Sets the global default Basis Universal transcoder path for all subsequent KTX2 loads.
 *
 * @param path - URL path to the directory containing `basis_transcoder.js` and `basis_transcoder.wasm`
 *
 * @example
 * ```typescript
 * ktx2Resource.setBasisPath('/basis/');
 * ```
 */
ktx2Resource.setBasisPath = (path: string): void => {
	defaultBasisPath = path;
};

/**
 * Preloads KTX2 texture(s) into the renderer-scoped cache for faster subsequent loading.
 *
 * @param input - URL(s) of the `.ktx2` texture(s) to preload
 * @param gl - Active WebGLRenderer used for compressed format detection
 * @param options - Optional loader configuration matching the runtime `ktx2Resource` call
 *
 * @example
 * ```typescript
 * ktx2Resource.preload('/textures/albedo.ktx2', gl);
 * ```
 */
ktx2Resource.preload = <TUrl extends string | string[] | Record<string, string>>(
	input: TUrl,
	gl: THREE.WebGLRenderer,
	options?: Omit<NgtsKTX2ResourceOptions<TUrl>, 'injector' | 'onLoad'>,
): void => {
	if (!gl) return;
	const config = resolveConfig(options);
	const urls = normalizeInputs(input);

	for (const url of urls) {
		if (url !== '') {
			void loadKTX2Url(url, gl, config).catch(() => undefined);
		}
	}
};

/**
 * Evicts cached KTX2 texture promise(s) for a renderer/configuration and clears `THREE.Cache`.
 *
 * @param input - URL or array of URLs to evict from the cache
 * @param gl - WebGLRenderer associated with the cached entries
 * @param options - Optional loader configuration matching the cached entry
 *
 * @example
 * ```typescript
 * ktx2Resource.clear('/textures/albedo.ktx2', gl);
 * ```
 */
ktx2Resource.clear = (
	input: string | string[],
	gl: THREE.WebGLRenderer,
	options?: Omit<NgtsKTX2ResourceOptions<string>, 'injector' | 'onLoad'>,
): void => {
	const urls = Array.isArray(input) ? input : [input];
	const config = resolveConfig(options);
	const entry = findEntry(gl, config);

	for (const url of urls) {
		if (!url) continue;
		entry?.promises.delete(url);
		THREE.Cache.remove(`file:${url}`);
	}
};
