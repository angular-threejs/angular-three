import { isPlatformBrowser } from '@angular/common';
import {
	DestroyRef,
	DOCUMENT,
	inject,
	PLATFORM_ID,
	Resource,
	resource,
	ResourceStreamItem,
	signal,
	untracked,
} from '@angular/core';
import { assertInjector } from 'ngxtension/assert-injector';
import * as THREE from 'three';
import { createVideoTextureStream, NgtsVideoTextureOptions } from './video-texture-resource';

/**
 * Resource handle returned by {@link screenVideoTextureResource} and {@link webcamVideoTextureResource}.
 *
 * Exposes explicit `start()`, `stop()`, and `destroy()` controls so media permission prompts
 * are initiated from user gestures and owned tracks are deterministically stopped.
 */
export interface NgtsCaptureVideoResource extends Resource<THREE.VideoTexture | undefined> {
	/** Initiates media capture synchronously to preserve browser transient user activation. */
	start(): void;
	/** Stops any active capture, disposes the texture, stops owned tracks, and returns to `'idle'`. */
	stop(): void;
	/** Stops any active capture and permanently destroys the underlying resource. */
	destroy(): void;
}

interface CaptureSession {
	id: number;
	promise: Promise<MediaStream>;
	controller: AbortController;
	mediaStream: MediaStream | null;
	disposed: boolean;
	stopTracks: (stream: MediaStream) => void;
	dispose: () => void;
}

function toError(err: unknown): Error {
	if (err instanceof Error) return err;
	if (typeof err === 'object' && err !== null && 'name' in err && 'message' in err) {
		return err as Error;
	}
	return new Error(String(err));
}

function createCaptureVideoResource<TConstraints>(
	// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
	caller: Function,
	kind: 'screen' | 'webcam',
	options: NgtsVideoTextureOptions & { constraints?: () => TConstraints | undefined } = {},
): NgtsCaptureVideoResource {
	const { constraints, injector, ...videoOptions } = options;

	return assertInjector(caller, injector, () => {
		const platformId = inject(PLATFORM_ID);
		const isBrowser = isPlatformBrowser(platformId);
		const document = inject(DOCUMENT);
		const destroyRef = inject(DestroyRef);

		const captureSession = signal<CaptureSession | undefined>(undefined);
		let seq = 0;
		let destroyed = false;
		let activeSession: CaptureSession | null = null;

		const stop = () => {
			captureSession.set(undefined);
			const session = activeSession;
			activeSession = null;
			session?.dispose();
		};

		const start = () => {
			if (!isBrowser || destroyed) return;

			// dispose any active session synchronously before starting a replacement capture
			const previousSession = activeSession;
			activeSession = null;
			previousSession?.dispose();

			const nav = document.defaultView?.navigator ?? (typeof navigator !== 'undefined' ? navigator : undefined);
			const mediaDevices = nav?.mediaDevices;
			const id = ++seq;
			const controller = new AbortController();

			let tracksStopped = false;
			const stopTracks = (mediaStream: MediaStream) => {
				if (tracksStopped) return;
				tracksStopped = true;
				for (const track of mediaStream.getTracks()) {
					track.stop();
				}
			};

			let promise: Promise<MediaStream>;
			if (kind === 'screen') {
				if (!mediaDevices || typeof mediaDevices.getDisplayMedia !== 'function') {
					promise = Promise.reject(
						new Error('Screen capture (getDisplayMedia) is not supported in this browser.'),
					);
				} else {
					const resolvedConstraints = untracked(() => constraints?.()) as
						| DisplayMediaStreamOptions
						| undefined;
					try {
						promise = Promise.resolve(mediaDevices.getDisplayMedia(resolvedConstraints));
					} catch (err) {
						promise = Promise.reject(toError(err));
					}
				}
			} else {
				if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
					promise = Promise.reject(
						new Error('Webcam capture (getUserMedia) is not supported in this browser.'),
					);
				} else {
					const resolvedConstraints =
						(untracked(() => constraints?.()) as MediaStreamConstraints | undefined) ?? { video: true };
					try {
						promise = Promise.resolve(mediaDevices.getUserMedia(resolvedConstraints));
					} catch (err) {
						promise = Promise.reject(toError(err));
					}
				}
			}

			const session: CaptureSession = {
				id,
				promise,
				controller,
				mediaStream: null,
				disposed: false,
				stopTracks,
				dispose: () => {
					if (session.disposed) return;
					session.disposed = true;
					if (activeSession === session) {
						activeSession = null;
					}
					session.controller.abort();
					if (session.mediaStream) {
						session.stopTracks(session.mediaStream);
					}
				},
			};

			activeSession = session;

			// prevent unhandled rejections before the streaming resource awaits this promise,
			// and immediately attach/stop tracks if stop()/start()/destroy() happened first
			promise.then(
				(mediaStream) => {
					session.mediaStream = mediaStream;
					if (session.disposed || destroyed || activeSession !== session) {
						session.stopTracks(mediaStream);
					}
				},
				() => undefined,
			);

			captureSession.set(session);
		};

		const res = resource<THREE.VideoTexture, CaptureSession | undefined>({
			params: () => (isBrowser ? captureSession() : undefined),
			stream: async ({ params, abortSignal }) => {
				const streamSignal = signal<ResourceStreamItem<THREE.VideoTexture>>({
					value: undefined as unknown as THREE.VideoTexture,
				});

				if (abortSignal.aborted || params.disposed || destroyed || activeSession !== params) {
					params.dispose();
					return streamSignal;
				}

				const forwardAbort = () => params.dispose();
				abortSignal.addEventListener('abort', forwardAbort, { once: true });

				const cleanupAbortForward = () => {
					abortSignal.removeEventListener('abort', forwardAbort);
				};

				let mediaStream: MediaStream;
				try {
					mediaStream = await params.promise;
				} catch (err) {
					cleanupAbortForward();
					if (abortSignal.aborted || params.disposed || params.controller.signal.aborted) {
						params.dispose();
						return streamSignal;
					}
					params.dispose();
					streamSignal.set({
						error: toError(err),
					});
					return streamSignal;
				}

				params.mediaStream = mediaStream;

				if (
					abortSignal.aborted ||
					params.disposed ||
					params.controller.signal.aborted ||
					destroyed ||
					activeSession !== params
				) {
					cleanupAbortForward();
					params.dispose();
					params.stopTracks(mediaStream);
					return streamSignal;
				}

				const tracks = mediaStream.getTracks();
				const videoTracks = tracks.filter((track) => track.kind === 'video');
				const endedTracks = new Set<MediaStreamTrack>();
				const trackListeners = new Map<MediaStreamTrack, () => void>();

				const cleanupTrackListeners = () => {
					for (const [track, listener] of trackListeners) {
						track.removeEventListener('ended', listener);
					}
					trackListeners.clear();
				};

				for (const track of tracks) {
					const listener = () => {
						endedTracks.add(track);
						const allEnded = tracks.every((t) => endedTracks.has(t) || t.readyState === 'ended');
						const allVideoEnded =
							videoTracks.length > 0 &&
							videoTracks.every((t) => endedTracks.has(t) || t.readyState === 'ended');
						if (allEnded || allVideoEnded) {
							if (untracked(captureSession)?.id === params.id) {
								stop();
							}
						}
					};
					trackListeners.set(track, listener);
					track.addEventListener('ended', listener, { once: true });
				}

				return createVideoTextureStream({
					document,
					source: mediaStream,
					options: videoOptions,
					abortSignal: params.controller.signal,
					onTeardown: () => {
						cleanupAbortForward();
						cleanupTrackListeners();
						params.dispose();
						params.stopTracks(mediaStream);
					},
				});
			},
		});

		const destroy = () => {
			destroyed = true;
			stop();
			res.destroy();
		};

		destroyRef.onDestroy(() => {
			destroyed = true;
			stop();
		});

		const readonlyResource = res.asReadonly();
		return {
			value: readonlyResource.value,
			status: readonlyResource.status,
			error: readonlyResource.error,
			isLoading: readonlyResource.isLoading,
			get snapshot() {
				return readonlyResource.snapshot;
			},
			hasValue: readonlyResource.hasValue.bind(readonlyResource) as NgtsCaptureVideoResource['hasValue'],
			start,
			stop,
			destroy,
		};
	});
}

/**
 * Creates a capture resource that turns a `getDisplayMedia()` screen share into a `THREE.VideoTexture`.
 *
 * Call `start()` from a user interaction handler to request screen-sharing permission without
 * triggering surprise prompts on component mount.
 *
 * @param options - Video texture options plus an optional reactive `constraints` getter
 * @returns An {@link NgtsCaptureVideoResource} with `start()`, `stop()`, and `destroy()` controls
 *
 * @example
 * ```typescript
 * const screen = screenVideoTextureResource({
 *     constraints: () => ({ video: true, audio: false }),
 * });
 *
 * // invoke from a button click handler
 * onShareClick() {
 *     screen.start();
 * }
 * ```
 */
export function screenVideoTextureResource(
	options?: NgtsVideoTextureOptions & { constraints?: () => DisplayMediaStreamOptions | undefined },
): NgtsCaptureVideoResource {
	return createCaptureVideoResource(screenVideoTextureResource, 'screen', options);
}

/**
 * Creates a capture resource that turns a `getUserMedia()` webcam feed into a `THREE.VideoTexture`.
 *
 * Call `start()` from a user interaction handler to request camera permission without
 * triggering surprise prompts on component mount. Defaults constraints to `{ video: true }`.
 *
 * @param options - Video texture options plus an optional reactive `constraints` getter
 * @returns An {@link NgtsCaptureVideoResource} with `start()`, `stop()`, and `destroy()` controls
 *
 * @example
 * ```typescript
 * const webcam = webcamVideoTextureResource({
 *     constraints: () => ({ video: { facingMode: 'user' } }),
 * });
 *
 * // invoke from a button click handler
 * onCameraClick() {
 *     webcam.start();
 * }
 * ```
 */
export function webcamVideoTextureResource(
	options?: NgtsVideoTextureOptions & { constraints?: () => MediaStreamConstraints | undefined },
): NgtsCaptureVideoResource {
	return createCaptureVideoResource(webcamVideoTextureResource, 'webcam', options);
}
