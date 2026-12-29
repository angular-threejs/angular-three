import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_STORE, storeFactory } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { KTX2Loader } from 'three-stdlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ktx2Resource } from './ktx2-resource';

const DEFAULT_BASIS_PATH = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/';

function createCompressedTexture() {
	return new THREE.CompressedTexture([], 4, 4);
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

type KTX2LoaderMock = KTX2Loader & { transcoderPending?: Promise<unknown> | null };

describe('ktx2Resource', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
		ktx2Resource.setBasisPath(DEFAULT_BASIS_PATH);
		THREE.DefaultLoadingManager.setURLModifier(undefined);
		THREE.Cache.enabled = false;
		THREE.Cache.clear();
	});

	it('stays idle without throwing or loading when store gl is null', async () => {
		const detectSupportSpy = vi.spyOn(KTX2Loader.prototype, 'detectSupport');
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load');
		const onLoad = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class Host {
			resource = ktx2Resource(() => '/null-gl.ktx2', { onLoad });
		}

		TestBed.configureTestingModule({
			providers: [{ provide: NGT_STORE, useFactory: storeFactory }],
		});

		const store = TestBed.inject(NGT_STORE);
		expect(store.snapshot.gl).toBeNull();

		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();
		await Promise.resolve();
		TestBed.flushEffects();

		expect(fixture.componentInstance.resource.status()).toBe('idle');
		expect(fixture.componentInstance.resource.value()).toBeUndefined();
		expect(detectSupportSpy).not.toHaveBeenCalled();
		expect(loadSpy).not.toHaveBeenCalled();
		expect(onLoad).not.toHaveBeenCalled();
	});

	it('calls setTranscoderPath, setWorkerLimit, extensions, and detectSupport(gl) before load using DefaultLoadingManager', async () => {
		const callOrder: string[] = [];
		const texture = createCompressedTexture();
		let observedManager: THREE.LoadingManager | undefined;
		let observedUrl: string | undefined;

		vi.spyOn(KTX2Loader.prototype, 'setTranscoderPath').mockImplementation(function (this: KTX2Loader, path: string) {
			callOrder.push(`setTranscoderPath:${path}`);
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'setWorkerLimit').mockImplementation(function (this: KTX2Loader, limit: number) {
			callOrder.push(`setWorkerLimit:${limit}`);
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			callOrder.push('detectSupport');
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation(function (
			this: KTX2Loader,
			url: string,
			onLoadCb?: (tex: THREE.CompressedTexture) => void,
		) {
			callOrder.push(`load:${url}`);
			observedManager = this.manager;
			observedUrl = url;
			queueMicrotask(() => onLoadCb?.(texture));
			return texture;
		});

		const extensions = vi.fn(() => {
			callOrder.push('extensions');
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = ktx2Resource(() => '/albedo.ktx2', { extensions });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(texture);
		});

		expect(callOrder).toEqual([
			`setTranscoderPath:${DEFAULT_BASIS_PATH}`,
			'setWorkerLimit:4',
			'extensions',
			'detectSupport',
			'load:/albedo.ktx2',
		]);
		expect(observedManager).toBe(THREE.DefaultLoadingManager);
		expect(observedUrl).toBe('/albedo.ktx2');
		expect(extensions).toHaveBeenCalledTimes(1);
	});

	it('respects ktx2Resource.setBasisPath and per-call basisPath override', async () => {
		const paths: string[] = [];
		const textureA = createCompressedTexture();
		const textureB = createCompressedTexture();

		vi.spyOn(KTX2Loader.prototype, 'setTranscoderPath').mockImplementation(function (this: KTX2Loader, path: string) {
			paths.push(path);
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((url, onLoadCb) => {
			const tex = url === '/global-path.ktx2' ? textureA : textureB;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});

		ktx2Resource.setBasisPath('/custom-basis/');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			globalPathRes = ktx2Resource(() => '/global-path.ktx2');
			overridePathRes = ktx2Resource(() => '/override-path.ktx2', { basisPath: '/local-override/' });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.globalPathRes.value()).toBe(textureA);
			expect(instance.overridePathRes.value()).toBe(textureB);
		});

		expect(paths).toContain('/custom-basis/');
		expect(paths).toContain('/local-override/');
	});

	it('calls onLoad and gl.initTexture for valid textures and ignores empty string inputs', async () => {
		const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(texture as unknown as THREE.CompressedTexture));
			return texture as unknown as THREE.CompressedTexture;
		});

		const onLoadValid = vi.fn();
		const onLoadEmpty = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			validRes = ktx2Resource(() => '/data-tex.ktx2', { onLoad: onLoadValid });
			emptyRes = ktx2Resource(() => '', { onLoad: onLoadEmpty });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture');

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.validRes.value()).toBe(texture);
			expect(instance.emptyRes.isLoading()).toBe(false);
		});
		TestBed.flushEffects();

		expect(instance.emptyRes.value()).toBeNull();
		expect(onLoadEmpty).not.toHaveBeenCalled();
		expect(onLoadValid).toHaveBeenCalledTimes(1);
		expect(onLoadValid).toHaveBeenCalledWith(texture);
		expect(initTextureSpy).toHaveBeenCalledTimes(1);
		expect(initTextureSpy).toHaveBeenCalledWith(texture);
	});

	it('supports array and record URL inputs and initializes each loaded texture', async () => {
		const texA = createCompressedTexture();
		const texB = createCompressedTexture();
		const texC = createCompressedTexture();

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((url, onLoadCb) => {
			const tex = url === '/a.ktx2' ? texA : url === '/b.ktx2' ? texB : texC;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});

		const onLoadArray = vi.fn();
		const onLoadRecord = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			arrRes = ktx2Resource(() => ['', '/a.ktx2', '/b.ktx2'], { onLoad: onLoadArray });
			recRes = ktx2Resource(() => ({ diffuse: '/a.ktx2', normal: '/c.ktx2' }), { onLoad: onLoadRecord });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture');

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.arrRes.value()).toEqual([null, texA, texB]);
			expect(instance.recRes.value()).toEqual({ diffuse: texA, normal: texC });
		});
		TestBed.flushEffects();

		expect(onLoadArray).toHaveBeenCalledWith([null, texA, texB]);
		expect(onLoadRecord).toHaveBeenCalledWith({ diffuse: texA, normal: texC });
		expect(initTextureSpy).toHaveBeenCalledWith(texA);
		expect(initTextureSpy).toHaveBeenCalledWith(texB);
		expect(initTextureSpy).toHaveBeenCalledWith(texC);
		expect(initTextureSpy.mock.calls.every(([arg]) => Boolean(arg))).toBe(true);
	});

	it('shares preloaded promises, swallows preload errors, and evicts cache + THREE.Cache on clear', async () => {
		const tex1 = createCompressedTexture();
		const tex2 = createCompressedTexture();
		let loadCount = 0;

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((url, onLoadCb, _onProg, onErrCb) => {
			if (url === '/bad-preload.ktx2') {
				queueMicrotask(() => onErrCb?.(new Error('404')));
				return tex1;
			}
			loadCount++;
			const tex = loadCount === 1 ? tex1 : tex2;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});
		const cacheRemoveSpy = vi.spyOn(THREE.Cache, 'remove');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			url = signal('');
			resource = ktx2Resource(this.url);
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		const gl = store.snapshot.gl;

		// preload failing URL should not cause unhandled rejection
		ktx2Resource.preload('/bad-preload.ktx2', gl);
		// preload valid URL into the same renderer cache
		ktx2Resource.preload('/preloaded.ktx2', gl);

		await Promise.resolve();
		await Promise.resolve();

		instance.url.set('/preloaded.ktx2');
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(tex1);
		});

		// preload + ktx2Resource shared the exact same load
		expect(loadCount).toBe(1);

		// clear evicts cached promise and removes THREE.Cache entry
		ktx2Resource.clear('/preloaded.ktx2', gl);
		expect(cacheRemoveSpy).toHaveBeenCalledWith('file:/preloaded.ktx2');

		instance.resource.reload();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(tex2);
		});

		expect(loadCount).toBe(2);
		expect(loadSpy).toHaveBeenCalled();
	});

	it('recovers via reload() after load failure without underflowing _activeLoaders or killing concurrent sibling loads', async () => {
		const recoveredTex = createCompressedTexture();
		const siblingTex = createCompressedTexture();
		let failCalls = 0;
		let resolveSibling!: (tex: THREE.CompressedTexture) => void;

		const detectSupportSpy = vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const disposeSpy = vi.spyOn(KTX2Loader.prototype, 'dispose').mockImplementation(function (this: KTX2Loader) {
			return this;
		});

		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation(function (
			this: KTX2LoaderMock,
			url: string,
			onLoadCb?: (tex: THREE.CompressedTexture) => void,
			_onProg?: (event: ProgressEvent) => void,
			onErrCb?: (err: unknown) => void,
		) {
			if (url === '/network-fail.ktx2') {
				failCalls++;
				if (failCalls === 1) {
					// transcoderPending remains null (failure before init())
					queueMicrotask(() => onErrCb?.(new Error('network error')));
					return recoveredTex;
				}
				queueMicrotask(() => onLoadCb?.(recoveredTex));
				return recoveredTex;
			}

			if (url === '/poison-a.ktx2') {
				if (!this.transcoderPending) {
					const rejected = Promise.reject(new Error('wasm fetch failed'));
					void rejected.catch(() => undefined);
					this.transcoderPending = rejected;
				}
				queueMicrotask(() => onErrCb?.(new Error('wasm fetch failed')));
				return recoveredTex;
			}

			if (url === '/sibling-b.ktx2') {
				resolveSibling = (tex) => onLoadCb?.(tex);
				return siblingTex;
			}

			queueMicrotask(() => onLoadCb?.(recoveredTex));
			return recoveredTex;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			networkFail = ktx2Resource(() => '/network-fail.ktx2', { basisPath: '/net-test/' });
			poisonA = ktx2Resource(() => '/poison-a.ktx2', { basisPath: '/poison-test/' });
			siblingB = ktx2Resource(() => '/sibling-b.ktx2', { basisPath: '/poison-test/' });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		// wait for both failures while siblingB is still in flight
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.networkFail.status()).toBe('error');
			expect(instance.poisonA.status()).toBe('error');
		});

		// neither loader should have been disposed:
		// networkFail had transcoderPending === null, and poison-test still has siblingB active!
		expect(disposeSpy).not.toHaveBeenCalled();

		// reload networkFail succeeds without ever calling dispose
		instance.networkFail.reload();
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.networkFail.value()).toBe(recoveredTex);
		});
		expect(disposeSpy).not.toHaveBeenCalled();

		// now complete siblingB -> activeCount reaches 0 on poisoned entry -> disposes immediately
		resolveSibling(siblingTex);
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.siblingB.value()).toBe(siblingTex);
		});
		expect(disposeSpy).toHaveBeenCalledTimes(1);

		// reload poisonA now creates a fresh loader, calls detectSupport again, and succeeds
		const detectCallsBeforeReload = detectSupportSpy.mock.calls.length;
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(recoveredTex));
			return recoveredTex;
		});

		instance.poisonA.reload();
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.poisonA.value()).toBe(recoveredTex);
		});

		expect(detectSupportSpy.mock.calls.length).toBe(detectCallsBeforeReload + 1);
	});

	it('serializes concurrent cross-config loads of the same URL and removes THREE.Cache entry', async () => {
		THREE.Cache.enabled = true;
		THREE.Cache.add('file:/shared-cross-config.ktx2', new ArrayBuffer(8));

		const tex1 = createCompressedTexture();
		const tex2 = createCompressedTexture();
		const startedLoads: number[] = [];
		const cacheEnabledDuringLoad: boolean[] = [];
		const resolvers: Array<() => void> = [];

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			const idx = startedLoads.length;
			startedLoads.push(idx);
			cacheEnabledDuringLoad.push(THREE.Cache.enabled);
			const tex = idx === 0 ? tex1 : tex2;
			resolvers.push(() => onLoadCb?.(tex));
			return tex;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			configOne = ktx2Resource(() => '/shared-cross-config.ktx2', { workerLimit: 2 });
			configTwo = ktx2Resource(() => '/shared-cross-config.ktx2', { workerLimit: 4 });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		fixture.detectChanges();

		await vi.waitFor(() => {
			expect(startedLoads).toEqual([0]);
		});

		// second distinct config must wait for the first in-flight load
		expect(startedLoads).toEqual([0]);
		expect(cacheEnabledDuringLoad).toEqual([false]);
		// THREE.Cache.enabled is immediately restored after synchronous loader.load invocation
		expect(THREE.Cache.enabled).toBe(true);

		// finish first load -> second load starts while bypassing THREE.Cache.get
		resolvers[0]();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(startedLoads).toEqual([0, 1]);
		});

		expect(cacheEnabledDuringLoad).toEqual([false, false]);
		expect(THREE.Cache.enabled).toBe(true);

		resolvers[1]();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.configOne.value()).toBe(tex1);
			expect(instance.configTwo.value()).toBe(tex2);
		});
	});

	it('disposes idle worker pool after grace period while preserving cached promises', async () => {
		vi.useFakeTimers();

		const tex1 = createCompressedTexture();
		const tex2 = createCompressedTexture();

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation(function (
			this: KTX2LoaderMock,
			url: string,
			onLoadCb?: (tex: THREE.CompressedTexture) => void,
		) {
			if (!this.transcoderPending) {
				this.transcoderPending = Promise.resolve();
			}
			const tex = url === '/idle-1.ktx2' ? tex1 : tex2;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});
		const disposeSpy = vi.spyOn(KTX2Loader.prototype, 'dispose').mockImplementation(function (this: KTX2Loader) {
			return this;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			url = signal('/idle-1.ktx2');
			resource = ktx2Resource(this.url, { basisPath: '/idle-test/' });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		fixture.detectChanges();
		TestBed.flushEffects();
		await vi.advanceTimersByTimeAsync(0);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.resource.value()).toBe(tex1);
		expect(disposeSpy).not.toHaveBeenCalled();

		// advance less than the 1500ms grace period -> should not dispose yet
		await vi.advanceTimersByTimeAsync(1000);
		expect(disposeSpy).not.toHaveBeenCalled();

		// start a second load before grace period expires -> cancels pending timer
		instance.url.set('/idle-2.ktx2');
		fixture.detectChanges();
		TestBed.flushEffects();
		await vi.advanceTimersByTimeAsync(0);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.resource.value()).toBe(tex2);
		expect(disposeSpy).not.toHaveBeenCalled();

		// advance 1000ms after second load -> still within fresh grace period
		await vi.advanceTimersByTimeAsync(1000);
		expect(disposeSpy).not.toHaveBeenCalled();

		// complete the 1500ms grace period -> disposes idle loader
		await vi.advanceTimersByTimeAsync(500);
		expect(disposeSpy).toHaveBeenCalledTimes(1);

		// cached promise for /idle-1.ktx2 is preserved even after loader disposal
		const loadCallsBeforeCacheHit = loadSpy.mock.calls.length;
		instance.url.set('/idle-1.ktx2');
		fixture.detectChanges();
		TestBed.flushEffects();
		await vi.advanceTimersByTimeAsync(0);
		fixture.detectChanges();

		expect(instance.resource.value()).toBe(tex1);
		expect(loadSpy.mock.calls.length).toBe(loadCallsBeforeCacheHit);
	});

	it('retires poisoned loader generation immediately so retries succeed while sibling loads remain in-flight', async () => {
		const recoveredTex = createCompressedTexture();
		const siblingTex = createCompressedTexture();
		let aAttempts = 0;
		const retiredLoaders: KTX2Loader[] = [];
		const retryLoaders: KTX2Loader[] = [];
		let resolveSibling!: (tex: THREE.CompressedTexture) => void;
		const disposedLoaders: KTX2Loader[] = [];

		const detectSupportSpy = vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const disposeSpy = vi.spyOn(KTX2Loader.prototype, 'dispose').mockImplementation(function (this: KTX2Loader) {
			disposedLoaders.push(this);
			return this;
		});

		vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation(function (
			this: KTX2LoaderMock,
			url: string,
			onLoadCb?: (tex: THREE.CompressedTexture) => void,
			_onProg?: (event: ProgressEvent) => void,
			onErrCb?: (err: unknown) => void,
		) {
			if (url === '/retire-a.ktx2') {
				aAttempts++;
				if (aAttempts === 1) {
					retiredLoaders.push(this);
					const rejected = Promise.reject(new Error('wasm fetch failed'));
					void rejected.catch(() => undefined);
					this.transcoderPending = rejected;
					queueMicrotask(() => onErrCb?.(new Error('wasm fetch failed')));
					return recoveredTex;
				}
				retryLoaders.push(this);
				queueMicrotask(() => onLoadCb?.(recoveredTex));
				return recoveredTex;
			}

			if (url === '/retire-b.ktx2') {
				resolveSibling = (tex) => onLoadCb?.(tex);
				return siblingTex;
			}

			queueMicrotask(() => onLoadCb?.(recoveredTex));
			return recoveredTex;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			poisonA = ktx2Resource(() => '/retire-a.ktx2', { basisPath: '/retire-test/' });
			siblingB = ktx2Resource(() => '/retire-b.ktx2', { basisPath: '/retire-test/' });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		// wait for URL A to fail with a rejected transcoder while sibling B is still in-flight
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.poisonA.status()).toBe('error');
		});

		expect(retiredLoaders).toHaveLength(1);
		expect(disposeSpy).not.toHaveBeenCalled();

		// retry URL A immediately BEFORE sibling B completes -> creates a fresh KTX2Loader and succeeds
		const detectCallsBeforeRetry = detectSupportSpy.mock.calls.length;
		instance.poisonA.reload();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.poisonA.value()).toBe(recoveredTex);
		});

		expect(retryLoaders).toHaveLength(1);
		expect(retryLoaders[0]).not.toBe(retiredLoaders[0]);
		expect(detectSupportSpy.mock.calls.length).toBe(detectCallsBeforeRetry + 1);
		// retired loader must still not be disposed while sibling B is in-flight
		expect(disposeSpy).not.toHaveBeenCalled();

		// complete sibling B on the retired loader -> retired loader disposes immediately
		resolveSibling(siblingTex);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.siblingB.value()).toBe(siblingTex);
		});

		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(disposedLoaders).toEqual(retiredLoaders);
	});

	it('evicts cached promise when extensions throws synchronously and succeeds on reload()', async () => {
		const texture = createCompressedTexture();
		let extensionCalls = 0;

		const extensions = vi.fn(() => {
			extensionCalls++;
			if (extensionCalls === 1) {
				throw new Error('extensions setup boom');
			}
		});

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(texture));
			return texture;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = ktx2Resource(() => '/sync-setup-throw.ktx2', { extensions });
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.status()).toBe('error');
		});

		expect(instance.resource.error()).toBeInstanceOf(Error);
		expect((instance.resource.error() as Error).message).toBe('extensions setup boom');
		expect(loadSpy).not.toHaveBeenCalled();

		instance.resource.reload();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(texture);
		});

		expect(extensions).toHaveBeenCalledTimes(2);
		expect(loadSpy).toHaveBeenCalledTimes(1);
	});

	it('isolates real FileLoader + KTX2Loader loads with a stateful URL modifier and enabled THREE.Cache', async () => {
		let modifierCalls = 0;
		THREE.DefaultLoadingManager.setURLModifier((u) => {
			modifierCalls++;
			return `${u}?rev=${modifierCalls}`;
		});

		THREE.Cache.enabled = true;
		// pre-seed a stale buffer under the exact second resolved URL key to prove THREE.Cache.get is bypassed
		const staleBuffer = new ArrayBuffer(8);
		THREE.Cache.add('file:https://example.test/stateful.ktx2?rev=2', staleBuffer);

		const tex1 = createCompressedTexture();
		const tex2 = createCompressedTexture();
		const tex3 = createCompressedTexture();
		const seenBuffers: ArrayBuffer[] = [];

		const createTextureSpy = vi
			.spyOn(
				KTX2Loader.prototype as unknown as {
					_createTexture: (buffer: ArrayBuffer) => Promise<THREE.CompressedTexture>;
				},
				'_createTexture',
			)
			.mockImplementation(async (buffer: ArrayBuffer) => {
				seenBuffers.push(buffer);
				const idx = seenBuffers.length - 1;
				return [tex1, tex2, tex3][idx] ?? createCompressedTexture();
			});

		let fetchCount = 0;
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				fetchCount++;
				const body = new Uint8Array([fetchCount, 1, 2, 3]).buffer;
				return new Response(body, { status: 200 });
			}),
		);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			configOne = ktx2Resource(() => 'https://example.test/stateful.ktx2', { workerLimit: 2 });
			configTwo = ktx2Resource(() => 'https://example.test/stateful.ktx2', { workerLimit: 4 });
		}

		try {
			const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
			const instance = getInstance<Scene>(sceneGraphComponentRef);
			fixture.detectChanges();

			await vi.waitFor(() => {
				fixture.detectChanges();
				expect(instance.configOne.value()).toBe(tex1);
				expect(instance.configTwo.value()).toBe(tex2);
			});

			// resolveURL was invoked exactly once per real FileLoader.load call (never doubled)
			expect(modifierCalls).toBe(2);
			expect(fetchCount).toBe(2);
			expect(createTextureSpy).toHaveBeenCalledTimes(2);
			expect(seenBuffers[0]).not.toBe(seenBuffers[1]);
			expect(seenBuffers[1]).not.toBe(staleBuffer);
			expect(THREE.Cache.enabled).toBe(true);

			// clear() must not invoke the stateful URL modifier, and reload() must bypass THREE.Cache
			ktx2Resource.clear('https://example.test/stateful.ktx2', store.snapshot.gl, { workerLimit: 2 });
			expect(modifierCalls).toBe(2);

			THREE.Cache.add('file:https://example.test/stateful.ktx2?rev=3', staleBuffer);
			instance.configOne.reload();

			await vi.waitFor(() => {
				fixture.detectChanges();
				expect(instance.configOne.value()).toBe(tex3);
			});

			expect(modifierCalls).toBe(3);
			expect(seenBuffers[2]).not.toBe(staleBuffer);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('catches throwing URL modifiers inside the promise boundary for both preload() and ktx2Resource()', async () => {
		let shouldThrow = true;
		THREE.DefaultLoadingManager.setURLModifier((u) => {
			if (shouldThrow) {
				throw new Error('modifier boom');
			}
			return u;
		});
		THREE.Cache.enabled = true;

		const texture = createCompressedTexture();
		vi.spyOn(
			KTX2Loader.prototype as unknown as {
				_createTexture: (buffer: ArrayBuffer) => Promise<THREE.CompressedTexture>;
			},
			'_createTexture',
		).mockResolvedValue(texture);
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response(new Uint8Array([1, 2, 3, 4]).buffer, { status: 200 })),
		);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = ktx2Resource(() => 'https://example.test/modifier-throw.ktx2');
		}

		try {
			const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
			const instance = getInstance<Scene>(sceneGraphComponentRef);

			// preload must not throw synchronously even when DefaultLoadingManager.resolveURL throws
			expect(() =>
				ktx2Resource.preload('https://example.test/preload-modifier-throw.ktx2', store.snapshot.gl),
			).not.toThrow();

			await vi.waitFor(() => {
				fixture.detectChanges();
				expect(instance.resource.status()).toBe('error');
			});

			expect(instance.resource.error()?.message).toContain('modifier boom');
			expect(THREE.Cache.enabled).toBe(true);

			// once modifier stops throwing, reload() recovers cleanly
			shouldThrow = false;
			instance.resource.reload();

			await vi.waitFor(() => {
				fixture.detectChanges();
				expect(instance.resource.value()).toBe(texture);
			});
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('loads valid URLs containing null substrings such as /textures/nullstone.ktx2 and blob:null/id', async () => {
		const texNullstone = createCompressedTexture();
		const texBlob = createCompressedTexture();

		vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((url, onLoadCb) => {
			const tex = url === '/textures/nullstone.ktx2' ? texNullstone : texBlob;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			nullstone = ktx2Resource(() => '/textures/nullstone.ktx2');
			blobNull = ktx2Resource(() => 'blob:null/id');
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.nullstone.value()).toBe(texNullstone);
			expect(instance.blobNull.value()).toBe(texBlob);
		});

		expect(loadSpy).toHaveBeenCalledWith('/textures/nullstone.ktx2', expect.any(Function), undefined, expect.any(Function));
		expect(loadSpy).toHaveBeenCalledWith('blob:null/id', expect.any(Function), undefined, expect.any(Function));
	});

	it('rejects workerLimit <= 0 with RangeError immediately without stalling subsequent valid loads of the same URL', async () => {
		const texture = createCompressedTexture();

		const detectSupportSpy = vi.spyOn(KTX2Loader.prototype, 'detectSupport').mockImplementation(function (this: KTX2Loader) {
			return this;
		});
		const loadSpy = vi.spyOn(KTX2Loader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(texture));
			return texture;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			invalid = ktx2Resource(() => '/worker-limit-test.ktx2', { workerLimit: 0 });
			validUrl = signal('');
			valid = ktx2Resource(this.validUrl, { workerLimit: 4 });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		// preload with invalid workerLimit swallows the error without touching KTX2Loader or stalling inFlightByUrl
		ktx2Resource.preload('/worker-limit-test.ktx2', store.snapshot.gl, { workerLimit: 0 });

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.invalid.status()).toBe('error');
		});

		expect(instance.invalid.error()).toBeInstanceOf(RangeError);
		expect((instance.invalid.error() as RangeError).message).toBe(
			'ktx2Resource: workerLimit must be a positive integer.',
		);
		expect(detectSupportSpy).not.toHaveBeenCalled();
		expect(loadSpy).not.toHaveBeenCalled();

		// subsequent valid load of the same URL resolves cleanly without stalling
		instance.validUrl.set('/worker-limit-test.ktx2');
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.valid.value()).toBe(texture);
		});

		expect(detectSupportSpy).toHaveBeenCalledTimes(1);
		expect(loadSpy).toHaveBeenCalledTimes(1);
	});
});
