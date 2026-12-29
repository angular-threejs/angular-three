import { isPlatformBrowser } from '@angular/common';
import {
	DOCUMENT,
	inject,
	Injector,
	PLATFORM_ID,
	resource,
	ResourceRef,
	ResourceStreamItem,
	Signal,
	signal,
} from '@angular/core';
import { assertInjector } from 'ngxtension/assert-injector';
import * as THREE from 'three';

/**
 * Supported video sources for {@link videoTextureResource}.
 */
export type NgtsVideoSource = string | MediaStream | null | undefined;

/**
 * Minimal structural interface for an `hls.js` instance.
 */
export interface NgtsHlsLike {
	attachMedia(video: HTMLVideoElement): void;
	loadSource(url: string): void;
	on(event: string, listener: (event: string, data: { fatal?: boolean; details?: string }) => void): void;
	destroy(): void;
}

/**
 * Minimal structural interface for the `hls.js` constructor.
 */
export interface NgtsHlsConstructor {
	new (config?: Record<string, unknown>): NgtsHlsLike;
	isSupported(): boolean;
	readonly Events: { readonly ERROR: string };
}

/**
 * Module shape returned by a consumer-provided `loadHls` factory (e.g. `() => import('hls.js')`).
 */
export type NgtsHlsModule = NgtsHlsConstructor | { default: NgtsHlsConstructor };

/**
 * Configuration options for {@link videoTextureResource} and capture video texture resources.
 */
export interface NgtsVideoTextureOptions {
	/**
	 * Video readiness event that marks the resource as resolved.
	 * @default 'loadedmetadata'
	 */
	unsuspended?: 'canplay' | 'canplaythrough' | 'loadedmetadata' | 'loadeddata';
	/**
	 * Whether to start playback automatically once ready. Autoplay rejections are treated as non-fatal.
	 * @default true
	 */
	start?: boolean;
	/**
	 * Whether the underlying video element is muted.
	 * @default true
	 */
	muted?: boolean;
	/**
	 * Whether the underlying video element loops playback.
	 * @default true
	 */
	loop?: boolean;
	/**
	 * Whether the underlying video element plays inline.
	 * @default true
	 */
	playsInline?: boolean;
	/**
	 * CORS attribute for the video element. Pass `null` to omit setting `crossOrigin`.
	 * @default 'anonymous'
	 */
	crossOrigin?: string | null;
	/**
	 * Optional configuration object passed to the HLS constructor when loading `.m3u8` URLs.
	 */
	hls?: Record<string, unknown>;
	/**
	 * Consumer-provided lazy factory for `hls.js`, e.g. `() => import('hls.js')`.
	 * Only invoked for `.m3u8` URLs when native HLS playback is unavailable.
	 */
	loadHls?: () => Promise<NgtsHlsModule>;
	/**
	 * Callback invoked with the created `<video>` element before attaching the source.
	 */
	onVideo?: (video: HTMLVideoElement) => void;
	/**
	 * Optional injector for dependency injection context.
	 */
	injector?: Injector;
}

const READY_STATE_BY_EVENT: Record<NonNullable<NgtsVideoTextureOptions['unsuspended']>, number> = {
	loadedmetadata: 1,
	loadeddata: 2,
	canplay: 3,
	canplaythrough: 4,
};

function toError(err: unknown): Error {
	if (err instanceof Error) return err;
	if (typeof err === 'object' && err !== null && 'name' in err && 'message' in err) {
		return err as Error;
	}
	return new Error(String(err));
}

function isMediaStream(source: unknown): source is MediaStream {
	if (typeof source !== 'object' || source === null) return false;
	if (typeof MediaStream !== 'undefined' && source instanceof MediaStream) return true;
	return 'getTracks' in source && typeof (source as MediaStream).getTracks === 'function';
}

function isHlsUrl(url: string): boolean {
	try {
		return new URL(url, 'https://example.invalid').pathname.toLowerCase().endsWith('.m3u8');
	} catch {
		const withoutHash = url.split('#')[0] ?? '';
		const withoutQuery = withoutHash.split('?')[0] ?? '';
		return withoutQuery.toLowerCase().endsWith('.m3u8');
	}
}

/** @internal */
export interface NgtsVideoTextureStreamConfig {
	document: Document;
	source: string | MediaStream;
	options: NgtsVideoTextureOptions;
	abortSignal: AbortSignal;
	onTeardown?: () => void;
}

/**
 * Shared streaming session helper that creates a `<video>` element and `THREE.VideoTexture`,
 * attaches either a `MediaStream`, URL, or optional HLS session, and guarantees idempotent
 * single-run teardown when `abortSignal` aborts or a fatal error occurs.
 *
 * @internal
 */
export async function createVideoTextureStream({
	document,
	source,
	options,
	abortSignal,
	onTeardown,
}: NgtsVideoTextureStreamConfig): Promise<Signal<ResourceStreamItem<THREE.VideoTexture>>> {
	const streamSignal = signal<ResourceStreamItem<THREE.VideoTexture>>({
		value: undefined as unknown as THREE.VideoTexture,
	});

	if (abortSignal.aborted) {
		onTeardown?.();
		return streamSignal;
	}

	const {
		unsuspended = 'loadedmetadata',
		start = true,
		muted = true,
		loop = true,
		playsInline = true,
		crossOrigin = 'anonymous',
		hls: hlsConfig,
		loadHls,
		onVideo,
	} = options;

	const video = document.createElement('video');
	video.muted = muted;
	video.loop = loop;
	video.playsInline = playsInline;
	if (crossOrigin !== null) {
		video.crossOrigin = crossOrigin;
	}

	let texture: THREE.VideoTexture | null = null;
	let hls: NgtsHlsLike | null = null;
	let ready = false;
	let tornDown = false;
	let settled = false;
	let resolveReady!: (value: Signal<ResourceStreamItem<THREE.VideoTexture>>) => void;

	const readyPromise = new Promise<Signal<ResourceStreamItem<THREE.VideoTexture>>>((resolve) => {
		resolveReady = resolve;
	});

	const settle = () => {
		if (settled) return;
		settled = true;
		resolveReady(streamSignal);
	};

	const teardown = () => {
		if (tornDown) return;
		tornDown = true;

		video.removeEventListener(unsuspended, onReady);
		video.removeEventListener('error', onError);
		abortSignal.removeEventListener('abort', onAbort);

		try {
			video.pause();
		} catch {
			// ignore unimplemented pause in non-browser test environments
		}

		if (hls) {
			hls.destroy();
			hls = null;
		}

		video.srcObject = null;
		video.removeAttribute('src');

		try {
			video.load();
		} catch {
			// ignore unimplemented load in non-browser test environments
		}

		if (texture) {
			texture.dispose();
			texture = null;
		}
		onTeardown?.();
	};

	const emitError = (error: Error) => {
		if (tornDown) return;
		streamSignal.set({ error });
		settle();
		teardown();
	};

	const onReady = () => {
		if (ready || tornDown || !texture) return;
		ready = true;
		video.removeEventListener(unsuspended, onReady);
		streamSignal.set({ value: texture });
		settle();

		if (start !== false) {
			try {
				void Promise.resolve(video.play()).catch(() => undefined);
			} catch {
				// treat autoplay or unsupported play() rejection as non-fatal
			}
		}
	};

	const onError = () => {
		const message = video.error?.message || 'Failed to load video source.';
		emitError(new Error(message));
	};

	const onAbort = () => {
		teardown();
		settle();
	};

	abortSignal.addEventListener('abort', onAbort, { once: true });

	try {
		onVideo?.(video);

		if (abortSignal.aborted || tornDown) {
			teardown();
			settle();
			return readyPromise;
		}

		texture = new THREE.VideoTexture(video);
		texture.colorSpace = THREE.SRGBColorSpace;

		video.addEventListener(unsuspended, onReady, { once: true });
		video.addEventListener('error', onError);

		if (isMediaStream(source)) {
			video.srcObject = source;
		} else if (isHlsUrl(source)) {
			const canPlayNativeHls = Boolean(video.canPlayType?.('application/vnd.apple.mpegurl'));
			if (canPlayNativeHls) {
				video.src = source;
			} else if (loadHls) {
				let mod: NgtsHlsModule;
				try {
					mod = await loadHls();
				} catch (err) {
					if (abortSignal.aborted || tornDown) {
						teardown();
						settle();
						return readyPromise;
					}
					emitError(toError(err));
					return readyPromise;
				}

				if (abortSignal.aborted || tornDown) {
					teardown();
					settle();
					return readyPromise;
				}

				const HlsCtor = 'default' in mod ? mod.default : mod;
				if (!HlsCtor.isSupported()) {
					emitError(new Error('HLS is not supported in this browser.'));
					return readyPromise;
				}

				hls = new HlsCtor(hlsConfig);
				hls.on(HlsCtor.Events.ERROR, (_event, data) => {
					if (data?.fatal) {
						emitError(new Error(data.details ? `HLS fatal error: ${data.details}` : 'HLS fatal error.'));
					}
				});
				hls.attachMedia(video);
				hls.loadSource(source);
			} else {
				video.src = source;
			}
		} else {
			video.src = source;
		}

		if (!tornDown && !ready && video.readyState >= READY_STATE_BY_EVENT[unsuspended]) {
			onReady();
		}
	} catch (err) {
		if (abortSignal.aborted || tornDown) {
			teardown();
			settle();
			return readyPromise;
		}
		emitError(toError(err));
		return readyPromise;
	}

	return readyPromise;
}

/**
 * Creates a streaming Angular resource that loads a video URL or `MediaStream` into a `THREE.VideoTexture`.
 *
 * Uses Angular's streaming `resource({ stream })` so cleanup remains active after the texture
 * resolves, disposing the `VideoTexture`, pausing/detaching the `<video>` element, and destroying
 * any active HLS session on source change, `reload()`, or `DestroyRef`.
 *
 * @param src - Reactive getter returning a video URL, `MediaStream`, or `null`/`undefined`
 * @param options - Configuration options for video playback, HLS loading, and DI context
 * @returns A `ResourceRef` containing the ready `THREE.VideoTexture` or `undefined`
 *
 * @example
 * ```typescript
 * // load an MP4 video texture
 * const video = videoTextureResource(() => '/videos/demo.mp4');
 *
 * // load an HLS stream with a consumer-owned hls.js import
 * const hlsVideo = videoTextureResource(() => '/videos/live.m3u8', {
 *     loadHls: () => import('hls.js'),
 *     hls: { lowLatencyMode: true },
 * });
 * ```
 */
export function videoTextureResource(
	src: () => NgtsVideoSource,
	options: NgtsVideoTextureOptions = {},
): ResourceRef<THREE.VideoTexture | undefined> {
	return assertInjector(videoTextureResource, options.injector, () => {
		const platformId = inject(PLATFORM_ID);
		const isBrowser = isPlatformBrowser(platformId);
		const document = inject(DOCUMENT);

		return resource<THREE.VideoTexture, string | MediaStream | undefined>({
			params: () => {
				if (!isBrowser) return undefined;
				const source = src();
				if (source == null) return undefined;
				if (typeof source === 'string') {
					return source.trim().length > 0 ? source : undefined;
				}
				return source;
			},
			stream: ({ params, abortSignal }) =>
				createVideoTextureStream({
					document,
					source: params,
					options,
					abortSignal,
				}),
		});
	});
}
