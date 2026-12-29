import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, Mock, MockInstance, vi } from 'vitest';
import { screenVideoTextureResource, webcamVideoTextureResource } from './capture-video-resource';
import {
	NgtsHlsConstructor,
	NgtsHlsLike,
	NgtsVideoSource,
	NgtsVideoTextureOptions,
	videoTextureResource,
} from './video-texture-resource';

function createDeferred<T>() {
	let resolve!: (value: T | PromiseLike<T>) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

interface FakeMediaStreamTrack extends EventTarget {
	kind: 'video' | 'audio';
	readyState: 'live' | 'ended';
	stop: Mock<() => void>;
}

function createFakeTrack(kind: 'video' | 'audio' = 'video'): FakeMediaStreamTrack {
	const target = new EventTarget() as FakeMediaStreamTrack;
	target.kind = kind;
	target.readyState = 'live';
	target.stop = vi.fn(() => {
		target.readyState = 'ended';
	});
	return target;
}

function createFakeMediaStream(tracks: FakeMediaStreamTrack[]): MediaStream {
	return {
		getTracks: () => tracks,
	} as unknown as MediaStream;
}

interface MockHlsInstance extends NgtsHlsLike {
	config: Record<string, unknown> | undefined;
	attachedVideo: HTMLVideoElement | null;
	loadedUrl: string | null;
	listeners: Map<string, Array<(event: string, data: { fatal?: boolean; details?: string }) => void>>;
	emit: (event: string, data: { fatal?: boolean; details?: string }) => void;
	attachMedia: Mock<(video: HTMLVideoElement) => void>;
	loadSource: Mock<(url: string) => void>;
	on: Mock<(event: string, listener: (event: string, data: { fatal?: boolean; details?: string }) => void) => void>;
	destroy: Mock<() => void>;
}

function createMockHls(supported = true) {
	const instances: MockHlsInstance[] = [];
	const ctorSpy = vi.fn();
	const isSupportedSpy = vi.fn(() => supported);

	class MockHls implements NgtsHlsLike {
		static Events = { ERROR: 'hlsError' };
		static isSupported = isSupportedSpy;

		config: Record<string, unknown> | undefined;
		attachedVideo: HTMLVideoElement | null = null;
		loadedUrl: string | null = null;
		listeners = new Map<string, Array<(event: string, data: { fatal?: boolean; details?: string }) => void>>();

		attachMedia = vi.fn((video: HTMLVideoElement) => {
			this.attachedVideo = video;
		});

		loadSource = vi.fn((url: string) => {
			this.loadedUrl = url;
		});

		on = vi.fn((event: string, listener: (event: string, data: { fatal?: boolean; details?: string }) => void) => {
			const existing = this.listeners.get(event) ?? [];
			existing.push(listener);
			this.listeners.set(event, existing);
		});

		destroy = vi.fn();

		constructor(config?: Record<string, unknown>) {
			this.config = config;
			ctorSpy(config);
			instances.push(this as unknown as MockHlsInstance);
		}

		emit(event: string, data: { fatal?: boolean; details?: string }) {
			for (const listener of this.listeners.get(event) ?? []) {
				listener(event, data);
			}
		}
	}

	return {
		HlsCtor: MockHls as unknown as NgtsHlsConstructor,
		instances,
		ctorSpy,
		isSupportedSpy,
	};
}

describe('videoTextureResource', () => {
	let playSpy: MockInstance<() => Promise<void>>;
	let pauseSpy: MockInstance<() => void>;
	let loadSpy: MockInstance<() => void>;
	let originalMediaDevicesDescriptor: PropertyDescriptor | undefined;

	beforeEach(() => {
		playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
		pauseSpy = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
		loadSpy = vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
		originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
	});

	afterEach(() => {
		if (originalMediaDevicesDescriptor) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevicesDescriptor);
		} else {
			delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
		}
		vi.restoreAllMocks();
	});

	it('loads a video URL with SRGBColorSpace, default attributes, and invokes onVideo', async () => {
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/videos/demo.mp4', {
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		const videoEl = videos[0];
		expect(videoEl.muted).toBe(true);
		expect(videoEl.loop).toBe(true);
		expect(videoEl.playsInline).toBe(true);
		expect(videoEl.crossOrigin).toBe('anonymous');
		expect(videoEl.src).toContain('/videos/demo.mp4');
		expect(instance.video.isLoading()).toBe(true);

		videoEl.dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		const texture = instance.video.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		expect(texture?.colorSpace).toBe(THREE.SRGBColorSpace);
		expect(texture?.image).toBe(videoEl);
		expect(playSpy).toHaveBeenCalledTimes(1);
	});

	it('respects custom muted, loop, playsInline, crossOrigin=null, start=false, and unsuspended event', async () => {
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/videos/custom.mp4', {
				muted: false,
				loop: false,
				playsInline: false,
				crossOrigin: null,
				start: false,
				unsuspended: 'canplay',
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		const videoEl = videos[0];
		expect(videoEl.muted).toBe(false);
		expect(videoEl.loop).toBe(false);
		expect(videoEl.playsInline).toBe(false);
		expect(videoEl.getAttribute('crossorigin')).toBeNull();

		// loadedmetadata should not resolve when unsuspended is 'canplay'
		videoEl.dispatchEvent(new Event('loadedmetadata'));
		fixture.detectChanges();
		expect(instance.video.status()).toBe('loading');

		videoEl.dispatchEvent(new Event('canplay'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		expect(playSpy).not.toHaveBeenCalled();
	});

	it('stays idle for null, undefined, and empty string without creating a video element', () => {
		const createElementSpy = vi.spyOn(document, 'createElement');
		const src = signal<NgtsVideoSource>(null);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(src);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		expect(instance.video.status()).toBe('idle');
		expect(instance.video.value()).toBeUndefined();

		src.set('');
		fixture.detectChanges();
		expect(instance.video.status()).toBe('idle');

		src.set('   ');
		fixture.detectChanges();
		expect(instance.video.status()).toBe('idle');

		src.set(undefined);
		fixture.detectChanges();
		expect(instance.video.status()).toBe('idle');

		const videoCalls = createElementSpy.mock.calls.filter(([tag]) => tag.toLowerCase() === 'video');
		expect(videoCalls.length).toBe(0);
	});

	it('stays idle on the server platform without creating a video element', () => {
		const createElementSpy = vi.spyOn(document, 'createElement');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class Host {
			video = videoTextureResource(() => '/videos/ssr.mp4');
		}

		TestBed.configureTestingModule({
			providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
		});

		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();

		expect(fixture.componentInstance.video.status()).toBe('idle');
		expect(fixture.componentInstance.video.isLoading()).toBe(false);
		expect(fixture.componentInstance.video.value()).toBeUndefined();
		const videoCalls = createElementSpy.mock.calls.filter(([tag]) => tag.toLowerCase() === 'video');
		expect(videoCalls.length).toBe(0);
	});

	it('treats autoplay play() rejection as non-fatal and keeps the resolved VideoTexture', async () => {
		playSpy.mockImplementation(() => Promise.reject(new DOMException('Autoplay blocked', 'NotAllowedError')));
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/videos/autoplay.mp4', {
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		// flush microtasks for the rejected play() promise
		await Promise.resolve();
		fixture.detectChanges();

		expect(playSpy).toHaveBeenCalledTimes(1);
		expect(instance.video.status()).toBe('resolved');
		expect(instance.video.error()).toBeUndefined();
		expect(instance.video.value()).toBeInstanceOf(THREE.VideoTexture);
	});

	it('does not invoke loadHls for non-.m3u8 URLs such as .mp4', async () => {
		const loadHls = vi.fn();
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/videos/clip.mp4?format=m3u8', {
				loadHls,
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		expect(loadHls).not.toHaveBeenCalled();
	});

	it('uses native HLS when canPlayType reports support and skips loadHls', async () => {
		const loadHls = vi.fn();
		const videos: HTMLVideoElement[] = [];
		vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type) =>
			type === 'application/vnd.apple.mpegurl' ? 'probably' : '',
		);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/streams/native.m3u8', {
				loadHls,
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		expect(loadHls).not.toHaveBeenCalled();
		expect(videos[0].src).toContain('/streams/native.m3u8');

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});
	});

	it('loads .m3u8 via loadHls, passes hls config, destroys on swap and destroy', async () => {
		const { HlsCtor, instances, ctorSpy, isSupportedSpy } = createMockHls(true);
		const loadHls = vi.fn(async () => ({ default: HlsCtor }));
		const hlsConfig = { lowLatencyMode: true, maxBufferLength: 10 };
		const src = signal<NgtsVideoSource>('https://cdn.example.com/live/master.M3U8?token=abc#frag');
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(src, {
				loadHls,
				hls: hlsConfig,
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(instances.length).toBe(1);
		});

		const firstHls = instances[0];
		expect(loadHls).toHaveBeenCalledTimes(1);
		expect(isSupportedSpy).toHaveBeenCalledTimes(1);
		expect(ctorSpy).toHaveBeenCalledWith(hlsConfig);
		expect(firstHls.attachMedia).toHaveBeenCalledWith(videos[0]);
		expect(firstHls.loadSource).toHaveBeenCalledWith('https://cdn.example.com/live/master.M3U8?token=abc#frag');

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		// swap source to another .m3u8 URL: first HLS session must be destroyed
		src.set('/streams/second.m3u8');
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(instances.length).toBe(2);
		});

		expect(firstHls.destroy).toHaveBeenCalledTimes(1);

		const secondHls = instances[1];
		videos[1].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		// component destroy must also destroy the active HLS session
		fixture.destroy();
		expect(secondHls.destroy).toHaveBeenCalledTimes(1);
	});

	it('errors when Hls.isSupported() returns false without instantiating Hls', async () => {
		const { HlsCtor, ctorSpy, isSupportedSpy } = createMockHls(false);
		const loadHls = vi.fn(async () => HlsCtor);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/streams/unsupported.m3u8', { loadHls });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('error');
		});

		expect(isSupportedSpy).toHaveBeenCalledTimes(1);
		expect(ctorSpy).not.toHaveBeenCalled();
		expect(instance.video.error()?.message).toContain('HLS is not supported');
	});

	it('aborts cleanly mid-import of loadHls without instantiating Hls', async () => {
		const deferredHls = createDeferred<{ default: NgtsHlsConstructor }>();
		const { HlsCtor, ctorSpy } = createMockHls(true);
		const loadHls = vi.fn(() => deferredHls.promise);
		const src = signal<NgtsVideoSource>('/streams/slow-import.m3u8');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(src, { loadHls });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(loadHls).toHaveBeenCalledTimes(1);
		});

		// abort while loadHls() is still pending
		src.set(null);
		fixture.detectChanges();

		expect(instance.video.status()).toBe('idle');

		// resolve loadHls() after abort
		deferredHls.resolve({ default: HlsCtor });
		await Promise.resolve();
		await Promise.resolve();

		expect(ctorSpy).not.toHaveBeenCalled();
	});

	it('surfaces fatal HLS Events.ERROR in error() while ignoring non-fatal errors', async () => {
		const { HlsCtor, instances } = createMockHls(true);
		const loadHls = vi.fn(async () => ({ default: HlsCtor }));
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/streams/live.m3u8', {
				loadHls,
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(instances.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		const texture = instance.video.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		if (!texture) throw new Error('Expected VideoTexture');
		const disposeSpy = vi.spyOn(texture, 'dispose');

		// non-fatal error must be ignored
		instances[0].emit(HlsCtor.Events.ERROR, { fatal: false, details: 'bufferStalledError' });
		fixture.detectChanges();
		expect(instance.video.status()).toBe('resolved');
		expect(instances[0].destroy).not.toHaveBeenCalled();

		// fatal error must surface in error() and tear down HLS + VideoTexture
		instances[0].emit(HlsCtor.Events.ERROR, { fatal: true, details: 'networkError' });
		fixture.detectChanges();

		expect(instance.video.status()).toBe('error');
		expect(instance.video.error()?.message).toContain('networkError');
		expect(instances[0].destroy).toHaveBeenCalledTimes(1);
		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});

	it('disposes VideoTexture and pauses/clears video on post-ready source switch and DestroyRef', async () => {
		const src = signal<NgtsVideoSource>('/videos/first.mp4');
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(src, {
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		const firstVideo = videos[0];
		firstVideo.dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		const firstTexture = instance.video.value();
		expect(firstTexture).toBeInstanceOf(THREE.VideoTexture);
		if (!firstTexture) throw new Error('Expected first VideoTexture');
		const firstDisposeSpy = vi.spyOn(firstTexture, 'dispose');

		// switch source after resource is already resolved
		src.set('/videos/second.mp4');
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(2);
		});

		expect(firstDisposeSpy).toHaveBeenCalledTimes(1);
		expect(pauseSpy).toHaveBeenCalled();
		expect(loadSpy).toHaveBeenCalled();
		expect(firstVideo.getAttribute('src')).toBeNull();
		expect(firstVideo.srcObject).toBeNull();

		const secondVideo = videos[1];
		secondVideo.dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		const secondTexture = instance.video.value();
		expect(secondTexture).toBeInstanceOf(THREE.VideoTexture);
		if (!secondTexture) throw new Error('Expected second VideoTexture');
		const secondDisposeSpy = vi.spyOn(secondTexture, 'dispose');

		// destroy component after resource is resolved
		fixture.destroy();

		expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
		expect(secondVideo.getAttribute('src')).toBeNull();
		expect(secondVideo.srcObject).toBeNull();
	});

	it('accepts caller-supplied MediaStream and never stops caller tracks on swap or destroy', async () => {
		const track = createFakeTrack('video');
		const callerStream = createFakeMediaStream([track]);
		const src = signal<NgtsVideoSource>(callerStream);
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(src, {
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		expect(videos[0].srcObject).toBe(callerStream);
		videos[0].dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		const texture = instance.video.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		if (!texture) throw new Error('Expected VideoTexture');
		const disposeSpy = vi.spyOn(texture, 'dispose');

		// swap source away from caller MediaStream
		src.set('/videos/other.mp4');
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(2);
		});

		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(videos[0].srcObject).toBeNull();
		expect(track.stop).not.toHaveBeenCalled();

		// swap back and destroy
		src.set(callerStream);
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(3);
		});

		videos[2].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('resolved');
		});

		fixture.destroy();
		expect(track.stop).not.toHaveBeenCalled();
	});

	it('surfaces video element error events in resource error()', async () => {
		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/videos/broken.mp4', {
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('error'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('error');
		});

		expect(instance.video.error()).toBeInstanceOf(Error);
	});

	it('disposes VideoTexture and surfaces error when new HlsCtor() throws synchronously', async () => {
		const disposeSpy = vi.spyOn(THREE.VideoTexture.prototype, 'dispose');
		const ctorError = new Error('HLS init failed');

		class ThrowingHls {
			static Events = { ERROR: 'hlsError' };
			static isSupported = vi.fn(() => true);

			constructor() {
				throw ctorError;
			}
		}

		const loadHls = vi.fn(async () => ({ default: ThrowingHls as unknown as NgtsHlsConstructor }));

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			video = videoTextureResource(() => '/streams/throws.m3u8', { loadHls });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.video.status()).toBe('error');
		});

		expect(instance.video.error()).toBe(ctorError);
		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});
});

describe('screenVideoTextureResource & webcamVideoTextureResource', () => {
	let originalMediaDevicesDescriptor: PropertyDescriptor | undefined;

	beforeEach(() => {
		vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve());
		vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
		vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => undefined);
		originalMediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
	});

	afterEach(() => {
		if (originalMediaDevicesDescriptor) {
			Object.defineProperty(navigator, 'mediaDevices', originalMediaDevicesDescriptor);
		} else {
			delete (navigator as unknown as { mediaDevices?: unknown }).mediaDevices;
		}
		vi.restoreAllMocks();
	});

	function setMediaDevices(devices: Partial<MediaDevices> | undefined) {
		Object.defineProperty(navigator, 'mediaDevices', {
			configurable: true,
			value: devices,
		});
	}

	it('screenVideoTextureResource stays idle until start(), reports isLoading() while pending, and stops owned tracks on stop()', async () => {
		const deferred = createDeferred<MediaStream>();
		const getDisplayMedia = vi.fn(() => deferred.promise);
		setMediaDevices({ getDisplayMedia });

		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			screen = screenVideoTextureResource({
				constraints: () => ({ video: true, audio: false }),
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { screen } = sceneGraphComponentRef.instance as unknown as Scene;
		expect(screen.status()).toBe('idle');
		expect(screen.isLoading()).toBe(false);
		expect(getDisplayMedia).not.toHaveBeenCalled();

		// start() invokes getDisplayMedia synchronously and transitions immediately to loading
		screen.start();
		expect(getDisplayMedia).toHaveBeenCalledTimes(1);
		expect(getDisplayMedia).toHaveBeenCalledWith({ video: true, audio: false });
		expect(screen.isLoading()).toBe(true);
		fixture.detectChanges();

		const track = createFakeTrack('video');
		const stream = createFakeMediaStream([track]);
		deferred.resolve(stream);

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(screen.status()).toBe('resolved');
		});

		const texture = screen.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		if (!texture) throw new Error('Expected VideoTexture');
		expect(texture.colorSpace).toBe(THREE.SRGBColorSpace);

		const disposeSpy = vi.spyOn(texture, 'dispose');

		screen.stop();
		fixture.detectChanges();

		expect(screen.status()).toBe('idle');
		expect(screen.value()).toBeUndefined();
		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(track.stop).toHaveBeenCalledTimes(1);
	});

	it('webcamVideoTextureResource defaults constraints to { video: true }, stops tracks on replacement start() and destroy()', async () => {
		const track1 = createFakeTrack('video');
		const track2 = createFakeTrack('video');
		const stream1 = createFakeMediaStream([track1]);
		const stream2 = createFakeMediaStream([track2]);
		const getUserMedia = vi.fn().mockResolvedValueOnce(stream1).mockResolvedValueOnce(stream2);
		setMediaDevices({ getUserMedia });

		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			webcam = webcamVideoTextureResource({
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { webcam } = sceneGraphComponentRef.instance as unknown as Scene;
		expect(webcam.status()).toBe('idle');
		expect(getUserMedia).not.toHaveBeenCalled();

		webcam.start();
		expect(getUserMedia).toHaveBeenCalledWith({ video: true });
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(webcam.status()).toBe('resolved');
		});

		const firstTexture = webcam.value();
		expect(firstTexture).toBeInstanceOf(THREE.VideoTexture);
		if (!firstTexture) throw new Error('Expected first VideoTexture');
		const firstDisposeSpy = vi.spyOn(firstTexture, 'dispose');

		// replacement start() stops track1 and disposes firstTexture
		webcam.start();
		fixture.detectChanges();

		expect(track1.stop).toHaveBeenCalledTimes(1);
		expect(firstDisposeSpy).toHaveBeenCalledTimes(1);

		await vi.waitFor(() => {
			expect(videos.length).toBe(2);
		});

		videos[1].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(webcam.status()).toBe('resolved');
		});

		const secondTexture = webcam.value();
		expect(secondTexture).toBeInstanceOf(THREE.VideoTexture);
		if (!secondTexture) throw new Error('Expected second VideoTexture');
		const secondDisposeSpy = vi.spyOn(secondTexture, 'dispose');

		// explicit destroy() stops track2 and disposes secondTexture
		webcam.destroy();

		expect(track2.stop).toHaveBeenCalledTimes(1);
		expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
		expect(webcam.status()).toBe('idle');
	});

	it('surfaces NotAllowedError and missing navigator.mediaDevices in error()', async () => {
		const permissionError = new DOMException('Permission denied', 'NotAllowedError');
		const getDisplayMedia = vi.fn(() => Promise.reject(permissionError));
		setMediaDevices({ getDisplayMedia });

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			screen = screenVideoTextureResource();
			webcam = webcamVideoTextureResource();
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { screen, webcam } = sceneGraphComponentRef.instance as unknown as Scene;
		screen.start();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(screen.status()).toBe('error');
		});

		expect(screen.error()).toBe(permissionError);

		// remove mediaDevices completely and start webcam
		setMediaDevices(undefined);
		webcam.start();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(webcam.status()).toBe('error');
		});

		expect(webcam.error()?.message).toContain('getUserMedia');
	});

	it('resets to idle and disposes VideoTexture when native track ended event fires', async () => {
		const videoTrack = createFakeTrack('video');
		const audioTrack = createFakeTrack('audio');
		const stream = createFakeMediaStream([videoTrack, audioTrack]);
		setMediaDevices({ getDisplayMedia: vi.fn().mockResolvedValue(stream) });

		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			screen = screenVideoTextureResource({
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { screen } = sceneGraphComponentRef.instance as unknown as Scene;
		screen.start();
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(screen.status()).toBe('resolved');
		});

		const texture = screen.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		if (!texture) throw new Error('Expected VideoTexture');
		const disposeSpy = vi.spyOn(texture, 'dispose');

		// simulate user clicking browser's native "Stop sharing" banner
		videoTrack.readyState = 'ended';
		videoTrack.dispatchEvent(new Event('ended'));
		fixture.detectChanges();

		expect(screen.status()).toBe('idle');
		expect(screen.value()).toBeUndefined();
		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(audioTrack.stop).toHaveBeenCalledTimes(1);
	});

	it('stops owned tracks on DestroyRef cleanup', async () => {
		const track = createFakeTrack('video');
		const stream = createFakeMediaStream([track]);
		setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });

		const videos: HTMLVideoElement[] = [];

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			webcam = webcamVideoTextureResource({
				onVideo: (el) => videos.push(el),
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = sceneGraphComponentRef.instance as unknown as Scene;
		fixture.detectChanges();

		instance.webcam.start();
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(videos.length).toBe(1);
		});

		videos[0].dispatchEvent(new Event('loadedmetadata'));
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.webcam.status()).toBe('resolved');
		});

		const texture = instance.webcam.value();
		expect(texture).toBeInstanceOf(THREE.VideoTexture);
		if (!texture) throw new Error('Expected VideoTexture');
		const disposeSpy = vi.spyOn(texture, 'dispose');

		fixture.destroy();

		expect(track.stop).toHaveBeenCalledTimes(1);
		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});

	it('immediately stops late-arriving tracks when permission resolves after stop() or destroy()', async () => {
		const deferred1 = createDeferred<MediaStream>();
		const deferred2 = createDeferred<MediaStream>();
		const getDisplayMedia = vi
			.fn()
			.mockReturnValueOnce(deferred1.promise)
			.mockReturnValueOnce(deferred2.promise);
		setMediaDevices({ getDisplayMedia });

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			screen = screenVideoTextureResource();
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { screen } = sceneGraphComponentRef.instance as unknown as Scene;

		// case 1: stop() while permission prompt is still pending
		screen.start();
		fixture.detectChanges();
		expect(screen.isLoading()).toBe(true);

		screen.stop();
		fixture.detectChanges();
		expect(screen.status()).toBe('idle');

		const lateTrack1 = createFakeTrack('video');
		deferred1.resolve(createFakeMediaStream([lateTrack1]));
		await Promise.resolve();
		await Promise.resolve();

		expect(lateTrack1.stop).toHaveBeenCalledTimes(1);
		expect(screen.status()).toBe('idle');

		// case 2: destroy() while permission prompt is still pending
		screen.start();
		fixture.detectChanges();
		screen.destroy();

		const lateTrack2 = createFakeTrack('video');
		deferred2.resolve(createFakeMediaStream([lateTrack2]));
		await Promise.resolve();
		await Promise.resolve();

		expect(lateTrack2.stop).toHaveBeenCalledTimes(1);
		expect(screen.status()).toBe('idle');
	});

	it('stops owned tracks on stop() even when permission resolves before Angular runs the resource effect', async () => {
		const deferred = createDeferred<MediaStream>();
		setMediaDevices({ getDisplayMedia: vi.fn(() => deferred.promise) });

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			screen = screenVideoTextureResource();
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { screen } = sceneGraphComponentRef.instance as unknown as Scene;

		// call start() and resolve permission BEFORE calling fixture.detectChanges() / TestBed.flushEffects()
		screen.start();
		const track = createFakeTrack('video');
		deferred.resolve(createFakeMediaStream([track]));
		await Promise.resolve();
		await Promise.resolve();

		screen.stop();

		expect(track.stop).toHaveBeenCalledTimes(1);
		expect(screen.status()).toBe('idle');
	});

	it('stops owned webcam tracks and surfaces error when onVideo throws', async () => {
		const track = createFakeTrack('video');
		const stream = createFakeMediaStream([track]);
		setMediaDevices({ getUserMedia: vi.fn().mockResolvedValue(stream) });
		const onVideoError = new Error('onVideo failed');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			webcam = webcamVideoTextureResource({
				onVideo: () => {
					throw onVideoError;
				},
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		fixture.detectChanges();

		const { webcam } = sceneGraphComponentRef.instance as unknown as Scene;
		webcam.start();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(webcam.status()).toBe('error');
		});

		expect(webcam.error()).toBe(onVideoError);
		expect(track.stop).toHaveBeenCalledTimes(1);
	});

	it('accepts real dynamic import("hls.js") structurally for loadHls', async () => {
		const loadHls: NonNullable<NgtsVideoTextureOptions['loadHls']> = () => import('hls.js');
		const mod = await loadHls();
		const HlsCtor = 'default' in mod ? mod.default : mod;

		expect(typeof HlsCtor.isSupported).toBe('function');
		expect(typeof HlsCtor.Events.ERROR).toBe('string');
	});
});
