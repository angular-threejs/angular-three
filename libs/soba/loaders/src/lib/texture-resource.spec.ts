import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { loaderResource, NGT_STORE, storeFactory } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { textureResource } from './texture-resource';

describe('textureResource', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		loaderResource.destroy();
	});

	it('resolves empty string without throwing or calling onLoad(null) or initTexture(null)', async () => {
		const onLoad = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = textureResource(() => '', { onLoad });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture');

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(sceneGraphComponentRef.instance.resource.isLoading()).toBe(false);
		});
		TestBed.flushEffects();

		expect(sceneGraphComponentRef.instance.resource.value()).toBeNull();
		expect(onLoad).not.toHaveBeenCalled();
		expect(initTextureSpy).not.toHaveBeenCalled();
	});

	it('resolves empty array and nullish array entries without calling initTexture(null)', async () => {
		const loadedTexture = new THREE.Texture();
		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(loadedTexture));
			return loadedTexture;
		});

		const onLoad = vi.fn();
		const urls = signal<string[]>([]);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = textureResource(urls, { onLoad });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture');

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(sceneGraphComponentRef.instance.resource.value()).toEqual([]);
		});
		TestBed.flushEffects();

		expect(initTextureSpy).not.toHaveBeenCalled();

		// mixed array with empty entry should filter out null before initTexture
		urls.set(['', '/mixed-entry-texture.png']);
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(sceneGraphComponentRef.instance.resource.value()).toEqual([null, loadedTexture]);
		});
		TestBed.flushEffects();

		expect(initTextureSpy).toHaveBeenCalledTimes(1);
		expect(initTextureSpy.mock.calls[0]?.[0]).toBe(loadedTexture);
	});

	it('does not throw when store gl is null', async () => {
		const loadedTexture = new THREE.Texture();
		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(loadedTexture));
			return loadedTexture;
		});

		const onLoad = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class Host {
			resource = textureResource(() => '/missing-gl-texture.png', { onLoad });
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
			expect(fixture.componentInstance.resource.value()).toBe(loadedTexture);
		});
		TestBed.flushEffects();

		expect(onLoad).toHaveBeenCalledTimes(1);
		expect(onLoad).toHaveBeenCalledWith(loadedTexture);
	});

	it('calls onLoad and gl.initTexture for a valid loaded texture', async () => {
		const loadedTexture = new THREE.Texture();
		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoadCb) => {
			queueMicrotask(() => onLoadCb?.(loadedTexture));
			return loadedTexture;
		});

		const onLoad = vi.fn();

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = textureResource(() => '/valid-texture.png', { onLoad });
		}

		const { store, sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const initTextureSpy = vi.spyOn(store.snapshot.gl, 'initTexture');

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(sceneGraphComponentRef.instance.resource.value()).toBe(loadedTexture);
		});
		TestBed.flushEffects();

		expect(onLoad).toHaveBeenCalledTimes(1);
		expect(onLoad).toHaveBeenCalledWith(loadedTexture);
		expect(initTextureSpy).toHaveBeenCalledTimes(1);
		expect(initTextureSpy.mock.calls[0]?.[0]).toBe(loadedTexture);
	});
});
