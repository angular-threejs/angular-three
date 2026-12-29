import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { loaderResource, NGT_STORE, storeFactory } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cubeTextureResource, NgtsCubeTextureFiles } from './cube-texture-resource';

const FACES: NgtsCubeTextureFiles = ['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png'];

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe('cubeTextureResource', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		loaderResource.destroy();
	});

	it('dispatches a single CubeTextureLoader.load call with the 6-element face tuple and unwraps the CubeTexture', async () => {
		const cubeTexture = new THREE.CubeTexture();
		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(cubeTexture));
			return cubeTexture;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(() => FACES);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTexture);
		});

		expect(loadSpy).toHaveBeenCalledTimes(1);
		expect(loadSpy.mock.calls[0]?.[0]).toEqual(FACES);
		expect(instance.resource.status()).toBe('resolved');
		expect(instance.resource.hasValue()).toBe(true);
	});

	it('stays idle with no network calls when files is null or undefined, then loads reactively', async () => {
		const cubeTexture = new THREE.CubeTexture();
		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(cubeTexture));
			return cubeTexture;
		});

		const files = signal<NgtsCubeTextureFiles | null | undefined>(null);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(files);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		fixture.detectChanges();
		await Promise.resolve();

		expect(instance.resource.status()).toBe('idle');
		expect(instance.resource.value()).toBeUndefined();
		expect(loadSpy).not.toHaveBeenCalled();

		files.set(undefined);
		fixture.detectChanges();
		await Promise.resolve();

		expect(instance.resource.status()).toBe('idle');
		expect(loadSpy).not.toHaveBeenCalled();

		files.set(FACES);
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTexture);
		});

		expect(loadSpy).toHaveBeenCalledTimes(1);
	});

	it('applies path, extensions, and synchronous colorSpace and shares normalized cache key with preload', async () => {
		const cubeTexture = new THREE.CubeTexture();
		cubeTexture.colorSpace = THREE.SRGBColorSpace;

		const setPathSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'setPath');
		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(cubeTexture));
			return cubeTexture;
		});

		const extensions = vi.fn();
		let colorSpaceInOnLoad: string | undefined;
		let colorSpaceInInitTexture: string | undefined;

		cubeTextureResource.preload(FACES, {
			path: '/skybox/',
			colorSpace: THREE.LinearSRGBColorSpace,
			extensions,
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(() => FACES, {
				path: '/skybox/',
				colorSpace: THREE.LinearSRGBColorSpace,
				extensions,
				onLoad: (tex) => {
					colorSpaceInOnLoad = tex.colorSpace;
				},
			});
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture').mockImplementation((tex) => {
			colorSpaceInInitTexture = tex.colorSpace;
		});

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTexture);
		});
		TestBed.flushEffects();

		// preload + cubeTextureResource matched exact same cache key
		expect(loadSpy).toHaveBeenCalledTimes(1);
		expect(setPathSpy).toHaveBeenCalledWith('/skybox/');
		expect(extensions).toHaveBeenCalledTimes(1);
		expect(cubeTexture.colorSpace).toBe(THREE.LinearSRGBColorSpace);
		expect(colorSpaceInOnLoad).toBe(THREE.LinearSRGBColorSpace);
		expect(colorSpaceInInitTexture).toBe(THREE.LinearSRGBColorSpace);
		expect(initTextureSpy).toHaveBeenCalledTimes(1);
		expect(initTextureSpy).toHaveBeenCalledWith(cubeTexture);
	});

	it('normalizes omitted path and colorSpace identically between preload and cubeTextureResource', async () => {
		const cubeTexture = new THREE.CubeTexture();
		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(cubeTexture));
			return cubeTexture;
		});

		cubeTextureResource.preload(FACES);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(() => FACES, {
				path: '',
				colorSpace: THREE.SRGBColorSpace,
			});
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTexture);
		});

		expect(loadSpy).toHaveBeenCalledTimes(1);
	});

	it('calls onLoad without throwing when store gl is null', async () => {
		const cubeTexture = new THREE.CubeTexture();
		vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(cubeTexture));
			return cubeTexture;
		});

		const onLoad = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class Host {
			resource = cubeTextureResource(() => FACES, { onLoad });
		}

		TestBed.configureTestingModule({
			providers: [{ provide: NGT_STORE, useFactory: storeFactory }],
		});

		const store = TestBed.inject(NGT_STORE);
		expect(store.snapshot.gl).toBeNull();

		const fixture = TestBed.createComponent(Host);
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(fixture.componentInstance.resource.value()).toBe(cubeTexture);
		});
		TestBed.flushEffects();

		expect(onLoad).toHaveBeenCalledTimes(1);
		expect(onLoad).toHaveBeenCalledWith(cubeTexture);
	});

	it('surfaces error status without network calls for non-6-element or empty/whitespace face tuples', async () => {
		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load');
		const files = signal<NgtsCubeTextureFiles>(['px.png', 'nx.png'] as unknown as NgtsCubeTextureFiles);

		// invalid preload is also ignored without network dispatch
		cubeTextureResource.preload(['px.png'] as unknown as NgtsCubeTextureFiles);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(files);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);
		fixture.detectChanges();
		await Promise.resolve();

		expect(instance.resource.status()).toBe('error');
		expect(instance.resource.error()).toBeInstanceOf(Error);
		expect(instance.resource.reload()).toBe(false);
		expect(loadSpy).not.toHaveBeenCalled();

		// empty face string
		files.set(['px.png', '', 'py.png', 'ny.png', 'pz.png', 'nz.png']);
		fixture.detectChanges();
		await Promise.resolve();

		expect(instance.resource.status()).toBe('error');
		expect(instance.resource.error()).toBeInstanceOf(Error);
		expect(loadSpy).not.toHaveBeenCalled();

		// whitespace-only face string
		files.set(['px.png', '   ', 'py.png', 'ny.png', 'pz.png', 'nz.png']);
		fixture.detectChanges();
		await Promise.resolve();

		expect(instance.resource.status()).toBe('error');
		expect(instance.resource.error()).toBeInstanceOf(Error);
		expect(loadSpy).not.toHaveBeenCalled();
	});

	it('supports reload(), clear(), and destroy()', async () => {
		const cubeTex1 = new THREE.CubeTexture();
		const cubeTex2 = new THREE.CubeTexture();
		let attempt = 0;

		const loadSpy = vi.spyOn(THREE.CubeTextureLoader.prototype, 'load').mockImplementation((_urls, onLoadCb, _onProg, onErrCb) => {
			attempt++;
			if (attempt === 1) {
				queueMicrotask(() => onErrCb?.(new ErrorEvent('error', { message: 'load failed' })));
				return cubeTex1;
			}
			const tex = attempt === 2 ? cubeTex1 : cubeTex2;
			queueMicrotask(() => onLoadCb?.(tex));
			return tex;
		});

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = cubeTextureResource(() => FACES);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		// first attempt fails
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.status()).toBe('error');
		});

		// reload retries and succeeds
		expect(instance.resource.reload()).toBe(true);
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTex1);
		});
		expect(loadSpy).toHaveBeenCalledTimes(2);

		// clear evicts cache so reload fetches fresh texture
		cubeTextureResource.clear(FACES);
		expect(instance.resource.reload()).toBe(true);
		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(cubeTex2);
		});
		expect(loadSpy).toHaveBeenCalledTimes(3);

		// destroy transitions to idle and disables reload
		instance.resource.destroy();
		fixture.detectChanges();
		expect(instance.resource.status()).toBe('idle');
		expect(instance.resource.reload()).toBe(false);
	});
});
