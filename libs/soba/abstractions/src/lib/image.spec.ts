import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { loaderResource } from 'angular-three';
import { ImageMaterial } from 'angular-three-soba/shaders';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NgtsImage, type NgtsImageOptions } from './image';

function createTextureWithImage(image: Record<string, unknown>): THREE.Texture {
	const texture = new THREE.Texture();
	texture.image = image;
	return texture;
}

describe(NgtsImage.name, () => {
	afterEach(() => {
		vi.restoreAllMocks();
		loaderResource.destroy();
	});

	it('renders nothing and skips TextureLoader when neither texture nor url is provided', async () => {
		const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load');

		@Component({
			template: `
				<ngts-image />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class EmptyScene {
			image = viewChild.required(NgtsImage);
		}

		const { scene, fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(EmptyScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(scene.children.length).toBe(0);
		expect(sceneGraphComponentRef.instance.image().meshRef()).toBeUndefined();
		expect(sceneGraphComponentRef.instance.image().materialRef()).toBeUndefined();
		expect(sceneGraphComponentRef.instance.image().error()).toBeUndefined();
		expect(loadSpy).not.toHaveBeenCalled();

		destroy();
	});

	it('renders with direct [texture] without fetching url and normalizes 2-tuple scale to 3-tuple', () => {
		const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load');
		const texture = createTextureWithImage({ width: 1600, height: 900 });
		texture.wrapS = THREE.ClampToEdgeWrapping;
		texture.wrapT = THREE.ClampToEdgeWrapping;

		@Component({
			template: `
				<ngts-image [url]="url()" [texture]="texture()" [options]="options()" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DirectTextureScene {
			url = signal('/ignored-because-texture-is-set.png');
			texture = signal<THREE.Texture | null>(texture);
			options = signal<Partial<NgtsImageOptions>>({
				scale: [4, 2],
				color: '#ff8844',
				zoom: 1.5,
				radius: 0.25,
				grayscale: 0.5,
				opacity: 0.8,
				toneMapped: false,
				side: THREE.DoubleSide,
				segments: 4,
			});
			image = viewChild.required(NgtsImage);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DirectTextureScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const imageCmp = sceneGraphComponentRef.instance.image();
		const mesh = imageCmp.meshRef()?.nativeElement;
		const material = imageCmp.materialRef()?.nativeElement;

		expect(loadSpy).not.toHaveBeenCalled();
		expect(mesh).toBeInstanceOf(THREE.Mesh);
		expect(mesh?.scale.toArray()).toEqual([4, 2, 1]);
		mesh?.updateMatrixWorld(true);
		expect(mesh?.matrixWorld.elements.every(Number.isFinite)).toBe(true);
		expect(mesh?.geometry).toBeInstanceOf(THREE.PlaneGeometry);
		expect((mesh?.geometry as THREE.PlaneGeometry).parameters.widthSegments).toBe(4);
		expect((mesh?.geometry as THREE.PlaneGeometry).parameters.heightSegments).toBe(4);

		expect(material).toBeInstanceOf(ImageMaterial);
		expect(material?.map).toBe(texture);
		expect(material?.color.getHexString()).toBe('ff8844');
		expect(material?.scale.toArray()).toEqual([4, 2]);
		expect(material?.imageBounds.toArray()).toEqual([1600, 900]);
		expect(material?.zoom).toBe(1.5);
		expect(material?.radius).toBe(0.25);
		expect(material?.grayscale).toBe(0.5);
		expect(material?.opacity).toBe(0.8);
		expect(material?.transparent).toBe(true);
		expect(material?.toneMapped).toBe(false);
		expect(material?.side).toBe(THREE.DoubleSide);
		expect(imageCmp.error()).toBeUndefined();

		// supplied cached texture wrap modes are never mutated
		expect(texture.wrapS).toBe(THREE.ClampToEdgeWrapping);
		expect(texture.wrapT).toBe(THREE.ClampToEdgeWrapping);

		destroy();
		texture.dispose();
	});

	it('loads texture from url, surfaces load errors, and clears error when direct texture is provided', async () => {
		const loadedTexture = createTextureWithImage({ naturalWidth: 800, naturalHeight: 600 });
		const loadError = new Error('network failed');

		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((url, onLoad, _onProgress, onError) => {
			if (url === '/ok-image.png') {
				queueMicrotask(() => onLoad?.(loadedTexture));
			} else {
				queueMicrotask(() => onError?.(loadError));
			}
			return loadedTexture;
		});

		@Component({
			template: `
				<ngts-image [url]="url()" [texture]="texture()" (click)="clicks = clicks + 1" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class UrlScene {
			url = signal<string | undefined>('/ok-image.png');
			texture = signal<THREE.Texture | null>(null);
			clicks = 0;
			image = viewChild.required(NgtsImage);
		}

		const { fixture, sceneGraphComponentRef, fireEvent, destroy } = NgtTestBed.create(UrlScene);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(sceneGraphComponentRef.instance.image().meshRef()?.nativeElement).toBeInstanceOf(THREE.Mesh);
		});
		TestBed.flushEffects();

		const imageCmp = sceneGraphComponentRef.instance.image();
		expect(imageCmp.materialRef()?.nativeElement.map).toBe(loadedTexture);
		expect(imageCmp.materialRef()?.nativeElement.imageBounds.toArray()).toEqual([800, 600]);
		expect(imageCmp.error()).toBeUndefined();

		const resolvedMesh = imageCmp.meshRef()?.nativeElement;
		expect(resolvedMesh).toBeInstanceOf(THREE.Mesh);
		if (resolvedMesh) {
			await fireEvent(resolvedMesh, 'click');
		}
		expect(sceneGraphComponentRef.instance.clicks).toBe(1);

		// trigger an error URL
		sceneGraphComponentRef.instance.url.set('/broken-image.png');
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(imageCmp.error()).toBeDefined();
		});

		// direct texture overrides error and renders immediately
		const fallbackTex = createTextureWithImage({ width: 320, height: 240 });
		sceneGraphComponentRef.instance.texture.set(fallbackTex);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(imageCmp.error()).toBeUndefined();
		expect(imageCmp.materialRef()?.nativeElement.map).toBe(fallbackTex);

		const fallbackMesh = imageCmp.meshRef()?.nativeElement;
		expect(fallbackMesh).toBeInstanceOf(THREE.Mesh);
		if (fallbackMesh) {
			await fireEvent(fallbackMesh, 'click');
		}
		expect(sceneGraphComponentRef.instance.clicks).toBe(2);

		destroy();
		loadedTexture.dispose();
		fallbackTex.dispose();
	});

	it('uses caller-owned custom geometry without disposing it and multiplies geometry bounds into planeBounds', () => {
		const texture = createTextureWithImage({ width: 100, height: 100 });
		const customGeometry = new THREE.PlaneGeometry(3, 5);
		expect(customGeometry.boundingBox).toBeNull();
		const customDisposeSpy = vi.spyOn(customGeometry, 'dispose');

		@Component({
			template: `
				<ngts-image [texture]="texture" [options]="options()" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class CustomGeometryScene {
			texture = texture;
			options = signal<Partial<NgtsImageOptions>>({
				scale: [2, 3],
				geometry: customGeometry,
			});
			image = viewChild.required(NgtsImage);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(CustomGeometryScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const imageCmp = sceneGraphComponentRef.instance.image();
		const mesh = imageCmp.meshRef()!.nativeElement;
		const material = imageCmp.materialRef()!.nativeElement;

		expect(mesh.geometry).toBe(customGeometry);
		expect(customGeometry.boundingBox).not.toBeNull();
		// planeBounds = [sx * w, sy * h] = [2 * 3, 3 * 5]
		expect(material.scale.toArray()).toEqual([6, 15]);

		// switch back to default plane geometry — caller geometry must NOT be disposed
		sceneGraphComponentRef.instance.options.set({ scale: [2, 3], geometry: undefined, segments: 2 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(customDisposeSpy).not.toHaveBeenCalled();
		expect(mesh.geometry).toBeInstanceOf(THREE.PlaneGeometry);
		expect(mesh.geometry).not.toBe(customGeometry);
		expect(material.scale.toArray()).toEqual([2, 3]);

		// switch back to custom geometry and destroy
		sceneGraphComponentRef.instance.options.set({ scale: 1, geometry: customGeometry });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(mesh.geometry).toBe(customGeometry);

		destroy();
		expect(customDisposeSpy).not.toHaveBeenCalled();

		customDisposeSpy.mockRestore();
		customGeometry.dispose();
		texture.dispose();
	});

	it('resolves imageBounds with positive intrinsic precedence and computes default transparent flag', () => {
		const videoLike = createTextureWithImage({
			videoWidth: 1920,
			videoHeight: 1080,
			naturalWidth: 640,
			naturalHeight: 480,
			width: 300,
			height: 150,
		});
		const zeroVideoLike = createTextureWithImage({
			videoWidth: 0,
			videoHeight: -10,
			naturalWidth: 500,
			naturalHeight: 250,
			width: 100,
			height: 100,
		});
		const emptyImage = createTextureWithImage({ width: 0, height: 0 });

		@Component({
			template: `
				<ngts-image [texture]="texture()" [options]="options()" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class BoundsAndTransparencyScene {
			texture = signal<THREE.Texture | null>(videoLike);
			options = signal<Partial<NgtsImageOptions>>({});
			image = viewChild.required(NgtsImage);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(BoundsAndTransparencyScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const imageCmp = sceneGraphComponentRef.instance.image();
		expect(imageCmp.materialRef()!.nativeElement.imageBounds.toArray()).toEqual([1920, 1080]);
		expect(imageCmp.materialRef()!.nativeElement.transparent).toBe(false);

		sceneGraphComponentRef.instance.texture.set(zeroVideoLike);
		sceneGraphComponentRef.instance.options.set({ radius: 0.1 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(imageCmp.materialRef()!.nativeElement.imageBounds.toArray()).toEqual([500, 250]);
		expect(imageCmp.materialRef()!.nativeElement.transparent).toBe(true);

		sceneGraphComponentRef.instance.texture.set(emptyImage);
		sceneGraphComponentRef.instance.options.set({ radius: 0.1, transparent: false });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(imageCmp.materialRef()!.nativeElement.imageBounds.toArray()).toEqual([1, 1]);
		expect(imageCmp.materialRef()!.nativeElement.transparent).toBe(false);

		destroy();
		videoLike.dispose();
		zeroVideoLike.dispose();
		emptyImage.dispose();
	});

	it('updates imageBounds and invalidates once async texture image dimensions arrive', async () => {
		const asyncTexture = new THREE.Texture();

		@Component({
			template: `
				<ngts-image [texture]="texture" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class AsyncImageBoundsScene {
			texture = asyncTexture;
			image = viewChild.required(NgtsImage);
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(AsyncImageBoundsScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const material = sceneGraphComponentRef.instance.image().materialRef()?.nativeElement;
		expect(material).toBeInstanceOf(ImageMaterial);
		expect(material?.imageBounds.toArray()).toEqual([1, 1]);

		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		await advance(1);
		expect(invalidateSpy).not.toHaveBeenCalled();

		// simulate async image/video metadata arriving after mount
		asyncTexture.image = { videoWidth: 1280, videoHeight: 720 };
		await advance(1);

		expect(material?.imageBounds.toArray()).toEqual([1280, 720]);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		// subsequent frames with unchanged dimensions do not re-invalidate
		await advance(1);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		destroy();
		asyncTexture.dispose();
	});

	it('wakes an idle demand-mode canvas when async HTMLImageElement/HTMLVideoElement metadata events fire without advancing frames', () => {
		const videoEl = document.createElement('video');
		const videoTexture = new THREE.Texture(videoEl);

		@Component({
			template: `
				<ngts-image [texture]="texture" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DemandMediaEventScene {
			texture = videoTexture;
			image = viewChild.required(NgtsImage);
		}

		const { fixture, store, sceneGraphComponentRef, destroy } = NgtTestBed.create(DemandMediaEventScene);
		store.snapshot.setFrameloop('demand');
		fixture.detectChanges();
		TestBed.flushEffects();

		const material = sceneGraphComponentRef.instance.image().materialRef()?.nativeElement;
		expect(material?.imageBounds.toArray()).toEqual([1, 1]);

		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		invalidateSpy.mockClear();

		// simulate video metadata arriving on an idle demand canvas (no advance() call)
		Object.defineProperty(videoEl, 'videoWidth', { value: 1920, configurable: true });
		Object.defineProperty(videoEl, 'videoHeight', { value: 1080, configurable: true });
		videoEl.dispatchEvent(new Event('loadedmetadata'));

		expect(material?.imageBounds.toArray()).toEqual([1920, 1080]);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		// after destroy, media events must not trigger further invalidation
		destroy();
		invalidateSpy.mockClear();
		Object.defineProperty(videoEl, 'videoWidth', { value: 640, configurable: true });
		Object.defineProperty(videoEl, 'videoHeight', { value: 360, configurable: true });
		videoEl.dispatchEvent(new Event('resize'));
		expect(invalidateSpy).not.toHaveBeenCalled();

		videoTexture.dispose();
	});

	it('disposes default PlaneGeometry and ImageMaterial on destroy without disposing supplied texture', async () => {
		const texture = createTextureWithImage({ width: 256, height: 256 });
		const textureDisposeSpy = vi.spyOn(texture, 'dispose');

		@Component({
			template: `
				<ngts-image [texture]="texture" />
			`,
			imports: [NgtsImage],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DisposalScene {
			texture = texture;
			image = viewChild.required(NgtsImage);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DisposalScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const imageCmp = sceneGraphComponentRef.instance.image();
		const geometry = imageCmp.meshRef()?.nativeElement.geometry;
		const material = imageCmp.materialRef()?.nativeElement;

		expect(geometry).toBeInstanceOf(THREE.PlaneGeometry);
		expect(material).toBeInstanceOf(ImageMaterial);

		const geoDisposeSpy = vi.spyOn(geometry as THREE.BufferGeometry, 'dispose');
		const matDisposeSpy = vi.spyOn(material as THREE.Material, 'dispose');

		destroy();
		await Promise.resolve();

		expect(geoDisposeSpy).toHaveBeenCalledTimes(1);
		expect(matDisposeSpy).toHaveBeenCalledTimes(1);
		expect(textureDisposeSpy).not.toHaveBeenCalled();

		textureDisposeSpy.mockRestore();
		texture.dispose();
	});
});
