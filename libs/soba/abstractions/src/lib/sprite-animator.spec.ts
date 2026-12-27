import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NgtsSpriteAnimator, type NgtsSpriteAnimatorEvent, type NgtsSpriteAnimatorOptions } from './sprite-animator';

// Use the real SpriteAnimator implementation without loading unrelated browser-only exports.
vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/SpriteAnimator.cjs.js'),
);

interface Deferred<T> {
	promise: Promise<T>;
	resolve: (value: T) => void;
	reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
	let resolve!: (value: T) => void;
	let reject!: (reason?: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

function createMockTexture(width = 256, height = 64): THREE.Texture<HTMLImageElement> {
	const texture = new THREE.Texture<HTMLImageElement>();
	texture.image = { width, height } as HTMLImageElement;
	return texture;
}

interface SpyableSpriteAnimator {
	update: () => void;
	setFrameName: (name: string) => void;
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

async function flushMicrotasks(): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, 0));
}

describe(NgtsSpriteAnimator.name, () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('does not call update() or throw before init() resolves even when frames advance', async () => {
		const deferred = createDeferred<THREE.Texture<HTMLImageElement>>();
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockReturnValue(deferred.promise);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/hero.png"
					[options]="{ numberOfFrames: 4, fps: 10, loop: true }"
					(frame)="frames.push($event)"
					(started)="starts.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class PendingInitScene {
			animator = viewChild.required(NgtsSpriteAnimator);
			frames: NgtsSpriteAnimatorEvent[] = [];
			starts: NgtsSpriteAnimatorEvent[] = [];
		}

		const { sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(PendingInitScene);
		const instance = getInstance<PendingInitScene>(sceneGraphComponentRef);
		const activeAnimator = instance.animator().animator();
		expect(activeAnimator).not.toBeNull();
		if (!activeAnimator) throw new Error('Expected active animator');

		const updateSpy = vi.spyOn(activeAnimator as unknown as SpyableSpriteAnimator, 'update');

		await expect(advance(5, 0.1)).resolves.toBeUndefined();
		expect(updateSpy).not.toHaveBeenCalled();
		expect(instance.frames.length).toBe(0);
		expect(instance.starts.length).toBe(0);

		const texture = createMockTexture();
		deferred.resolve(texture);
		await flushMicrotasks();

		expect(instance.starts.length).toBe(1);
		await advance(1, 0.1);
		expect(updateSpy).toHaveBeenCalledTimes(1);

		destroy();
	});

	it('ignores stale async init() resolution after textureImageURL changes and disposes the late texture', async () => {
		const firstLoad = createDeferred<THREE.Texture<HTMLImageElement>>();
		const secondLoad = createDeferred<THREE.Texture<HTMLImageElement>>();
		const loadAsyncSpy = vi
			.spyOn(THREE.TextureLoader.prototype, 'loadAsync')
			.mockReturnValueOnce(firstLoad.promise)
			.mockReturnValueOnce(secondLoad.promise);

		@Component({
			template: `
				<ngts-sprite-animator
					[textureImageURL]="url()"
					[options]="{ numberOfFrames: 4, fps: 10, loop: true }"
					(started)="starts.push($event)"
					(frame)="frames.push($event)"
					(ended)="ends.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class UrlSwapScene {
			url = signal('/sprites/first.png');
			starts: NgtsSpriteAnimatorEvent[] = [];
			frames: NgtsSpriteAnimatorEvent[] = [];
			ends: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(UrlSwapScene);
		const instance = getInstance<UrlSwapScene>(sceneGraphComponentRef);

		expect(loadAsyncSpy).toHaveBeenCalledTimes(1);

		// Change URL before first load resolves
		instance.url.set('/sprites/second.png');
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(loadAsyncSpy).toHaveBeenCalledTimes(2);

		// Resolve stale first load
		const staleTexture = createMockTexture();
		const staleDisposeSpy = vi.spyOn(staleTexture, 'dispose');
		firstLoad.resolve(staleTexture);
		await flushMicrotasks();

		expect(instance.starts.length).toBe(0);
		expect(instance.frames.length).toBe(0);
		expect(instance.ends.length).toBe(0);
		expect(staleDisposeSpy).toHaveBeenCalledTimes(1);

		// Resolve current second load
		const activeTexture = createMockTexture();
		secondLoad.resolve(activeTexture);
		await flushMicrotasks();

		expect(instance.starts.length).toBe(1);

		destroy();
	});

	it('ignores stale async init() resolution after component destroy and disposes the late texture', async () => {
		const pendingLoad = createDeferred<THREE.Texture<HTMLImageElement>>();
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockReturnValue(pendingLoad.promise);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/late.png"
					[options]="{ numberOfFrames: 4 }"
					(started)="starts.push($event)"
					(frame)="frames.push($event)"
					(ended)="ends.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class DestroyWhileLoadingScene {
			starts: NgtsSpriteAnimatorEvent[] = [];
			frames: NgtsSpriteAnimatorEvent[] = [];
			ends: NgtsSpriteAnimatorEvent[] = [];
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(DestroyWhileLoadingScene);
		const instance = getInstance<DestroyWhileLoadingScene>(sceneGraphComponentRef);

		destroy();

		const lateTexture = createMockTexture();
		const lateDisposeSpy = vi.spyOn(lateTexture, 'dispose');
		pendingLoad.resolve(lateTexture);
		await flushMicrotasks();

		expect(instance.starts.length).toBe(0);
		expect(instance.frames.length).toBe(0);
		expect(instance.ends.length).toBe(0);
		expect(lateDisposeSpy).toHaveBeenCalledTimes(1);
	});

	it('emits started, frame, and loopEnded for a looping strip and ended for a non-looping strip', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/strip.png"
					[options]="options()"
					(started)="starts.push($event)"
					(frame)="frames.push($event)"
					(loopEnded)="loopEnds.push($event)"
					(ended)="ends.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class PlaybackScene {
			options = signal<NgtsSpriteAnimatorOptions>({ numberOfFrames: 4, fps: 10, loop: true });
			starts: NgtsSpriteAnimatorEvent[] = [];
			frames: NgtsSpriteAnimatorEvent[] = [];
			loopEnds: NgtsSpriteAnimatorEvent[] = [];
			ends: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(PlaybackScene);
		const instance = getInstance<PlaybackScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		expect(instance.starts).toEqual([{ currentFrameName: undefined, currentFrame: 0 }]);

		// fps = 10 => fpsInterval = 100ms; step > 100ms per frame to advance through frames 0, 1, 2, 3 -> wrap at 5th step
		for (let i = 0; i < 5; i++) {
			now += 110;
			await advance(1, 0.11);
		}

		expect(instance.frames.length).toBeGreaterThanOrEqual(5);
		expect(instance.frames[0]).toEqual({ currentFrameName: '', currentFrame: 1 });
		expect(instance.loopEnds).toEqual([{ currentFrameName: undefined, currentFrame: 0 }]);
		expect(instance.ends.length).toBe(0);

		// Switch to non-looping strip
		instance.starts = [];
		instance.frames = [];
		instance.loopEnds = [];
		instance.ends = [];
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: false });
		fixture.detectChanges();
		TestBed.flushEffects();
		await flushMicrotasks();

		expect(instance.starts).toEqual([{ currentFrameName: undefined, currentFrame: 0 }]);

		for (let i = 0; i < 6; i++) {
			now += 110;
			await advance(1, 0.11);
		}

		expect(instance.ends).toEqual([{ currentFrameName: undefined, currentFrame: 0 }]);
		expect(instance.loopEnds.length).toBe(0);

		const framesAfterEnd = instance.frames.length;
		now += 110;
		await advance(2, 0.11);
		expect(instance.frames.length).toBe(framesAfterEnd);

		destroy();
	});

	it('recreates and restarts cleanly when play() or restart() is called after ended', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					#anim="spriteAnimator"
					textureImageURL="/sprites/once.png"
					[options]="{ numberOfFrames: 2, fps: 10, loop: false }"
					(started)="starts.push($event)"
					(ended)="ends.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class RestartScene {
			animator = viewChild.required<NgtsSpriteAnimator>('anim');
			starts: NgtsSpriteAnimatorEvent[] = [];
			ends: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(RestartScene);
		const instance = getInstance<RestartScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		const firstAnimator = instance.animator().animator();
		expect(instance.starts.length).toBe(1);

		// Advance until ended (2 frames => 3 ticks)
		for (let i = 0; i < 3; i++) {
			now += 110;
			await advance(1, 0.11);
		}
		expect(instance.ends.length).toBe(1);

		// Calling play() after ended should recreate and restart
		instance.animator().play();
		fixture.detectChanges();
		TestBed.flushEffects();
		await flushMicrotasks();

		const secondAnimator = instance.animator().animator();
		expect(secondAnimator).not.toBe(firstAnimator);
		expect(instance.starts.length).toBe(2);

		for (let i = 0; i < 3; i++) {
			now += 110;
			await advance(1, 0.11);
		}
		expect(instance.ends.length).toBe(2);

		// Calling restart() after ended should also recreate and restart
		instance.animator().restart();
		fixture.detectChanges();
		TestBed.flushEffects();
		await flushMicrotasks();

		const thirdAnimator = instance.animator().animator();
		expect(thirdAnimator).not.toBe(secondAnimator);
		expect(instance.starts.length).toBe(3);

		for (let i = 0; i < 3; i++) {
			now += 110;
			await advance(1, 0.11);
		}
		expect(instance.ends.length).toBe(3);

		destroy();
	});

	it('emits loadError when init() rejects', async () => {
		const loadFailure = new Error('Texture failed to load');
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockRejectedValue(loadFailure);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/missing.png"
					[options]="{ numberOfFrames: 4 }"
					(loadError)="errors.push($event)"
					(started)="starts.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class ErrorScene {
			errors: unknown[] = [];
			starts: NgtsSpriteAnimatorEvent[] = [];
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(ErrorScene);
		const instance = getInstance<ErrorScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		expect(instance.errors).toEqual([loadFailure]);
		expect(instance.starts.length).toBe(0);

		destroy();
	});

	it('disposes texture and material on destroy without disposing shared THREE.Sprite geometry when asSprite is true', async () => {
		const loadedTexture = createMockTexture(256, 64);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(loadedTexture);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/sprite.png"
					[options]="{ numberOfFrames: 4, asSprite: true }"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class SpriteModeScene {
			animator = viewChild.required(NgtsSpriteAnimator);
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(SpriteModeScene);
		await flushMicrotasks();

		const activeAnimator = getInstance<SpriteModeScene>(sceneGraphComponentRef).animator().animator();
		if (!activeAnimator) throw new Error('Expected active animator');
		const group = activeAnimator.group;
		const sprite = group.children.find((child): child is THREE.Sprite => child instanceof THREE.Sprite);
		expect(sprite).toBeDefined();
		if (!sprite) throw new Error('Expected THREE.Sprite child');

		const textureDisposeSpy = vi.spyOn(loadedTexture, 'dispose');
		const materialDisposeSpy = vi.spyOn(sprite.material, 'dispose');
		const sharedGeometryDisposeSpy = vi.spyOn(sprite.geometry, 'dispose');

		destroy();

		expect(textureDisposeSpy).toHaveBeenCalledTimes(1);
		expect(materialDisposeSpy).toHaveBeenCalledTimes(1);
		expect(sharedGeometryDisposeSpy).not.toHaveBeenCalled();
	});

	it('disposes PlaneGeometry, texture, and material on destroy when asSprite is false', async () => {
		const loadedTexture = createMockTexture(256, 64);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockResolvedValue(loadedTexture);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/plane.png"
					[options]="{ numberOfFrames: 4, asSprite: false }"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class PlaneModeScene {
			animator = viewChild.required(NgtsSpriteAnimator);
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(PlaneModeScene);
		await flushMicrotasks();

		const activeAnimator = getInstance<PlaneModeScene>(sceneGraphComponentRef).animator().animator();
		if (!activeAnimator) throw new Error('Expected active animator');
		const group = activeAnimator.group;
		const mesh = group.children.find((child): child is THREE.Mesh => child instanceof THREE.Mesh);
		expect(mesh).toBeDefined();
		if (!mesh) throw new Error('Expected THREE.Mesh child');
		expect(mesh.geometry).toBeInstanceOf(THREE.PlaneGeometry);

		const geometryDisposeSpy = vi.spyOn(mesh.geometry, 'dispose');
		const textureDisposeSpy = vi.spyOn(loadedTexture, 'dispose');
		const materialDisposeSpy = vi.spyOn(mesh.material as THREE.Material, 'dispose');

		destroy();

		expect(geometryDisposeSpy).toHaveBeenCalledTimes(1);
		expect(textureDisposeSpy).toHaveBeenCalledTimes(1);
		expect(materialDisposeSpy).toHaveBeenCalledTimes(1);
	});

	it('loads JSON hash atlas with default initial frameName and switches frameName in-place without reloading', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => (now += 110));

		const atlasJson = {
			frames: {
				'idle_0.png': { frame: { x: 0, y: 0, w: 64, h: 64 }, sourceSize: { w: 64, h: 64 } },
				'run_0.png': { frame: { x: 64, y: 0, w: 64, h: 64 }, sourceSize: { w: 64, h: 64 } },
			},
			meta: { version: '1.0', size: { w: 128, h: 64 }, scale: '1' },
		};

		const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			json: async () => atlasJson,
		} as Response);

		const atlasTexture = createMockTexture(128, 64);
		const loadSpy = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoad) => {
			onLoad?.(atlasTexture);
			return atlasTexture;
		});

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/atlas.png"
					[options]="options()"
					(started)="starts.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class JsonAtlasScene {
			options = signal<NgtsSpriteAnimatorOptions>({
				textureDataURL: '/sprites/atlas.json',
				animationNames: ['idle', 'run'],
				fps: 10,
			});
			animator = viewChild.required(NgtsSpriteAnimator);
			starts: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(JsonAtlasScene);
		const instance = getInstance<JsonAtlasScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(loadSpy).toHaveBeenCalledTimes(1);
		expect(instance.starts).toEqual([{ currentFrameName: 'idle', currentFrame: 0 }]);

		await expect(advance(2)).resolves.toBeUndefined();

		const initialAnimator = instance.animator().animator();
		if (!initialAnimator) throw new Error('Expected initial animator');
		const setFrameNameSpy = vi.spyOn(initialAnimator as unknown as SpyableSpriteAnimator, 'setFrameName');

		instance.options.set({
			textureDataURL: '/sprites/atlas.json',
			animationNames: ['idle', 'run'],
			fps: 10,
			frameName: 'run',
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(loadSpy).toHaveBeenCalledTimes(1);
		expect(setFrameNameSpy).toHaveBeenCalledWith('run');

		await expect(advance(2)).resolves.toBeUndefined();

		destroy();
	});

	it('falls back and ignores empty or unknown frameName values without throwing when advancing frames', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => (now += 110));

		const atlasJson = {
			frames: {
				'idle_0.png': { frame: { x: 0, y: 0, w: 64, h: 64 }, sourceSize: { w: 64, h: 64 } },
				'run_0.png': { frame: { x: 64, y: 0, w: 64, h: 64 }, sourceSize: { w: 64, h: 64 } },
			},
			meta: { version: '1.0', size: { w: 128, h: 64 }, scale: '1' },
		};

		vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			json: async () => atlasJson,
		} as Response);

		const atlasTexture = createMockTexture(128, 64);
		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoad) => {
			onLoad?.(atlasTexture);
			return atlasTexture;
		});

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/atlas.png"
					[options]="options()"
					(started)="starts.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class InvalidFrameNameScene {
			options = signal<NgtsSpriteAnimatorOptions>({
				textureDataURL: '/sprites/atlas.json',
				animationNames: ['idle', 'run'],
				frameName: 'does-not-exist',
				fps: 10,
			});
			animator = viewChild.required(NgtsSpriteAnimator);
			starts: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(InvalidFrameNameScene);
		const instance = getInstance<InvalidFrameNameScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		expect(instance.starts).toEqual([{ currentFrameName: 'idle', currentFrame: 0 }]);
		await expect(advance(2)).resolves.toBeUndefined();

		const activeAnimator = instance.animator().animator();
		if (!activeAnimator) throw new Error('Expected active animator');
		const setFrameNameSpy = vi.spyOn(activeAnimator as unknown as SpyableSpriteAnimator, 'setFrameName');

		// Reactive empty string and unknown frameName should be ignored
		instance.options.set({
			textureDataURL: '/sprites/atlas.json',
			animationNames: ['idle', 'run'],
			frameName: '',
			fps: 10,
		});
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(setFrameNameSpy).not.toHaveBeenCalled();
		await expect(advance(2)).resolves.toBeUndefined();

		instance.options.set({
			textureDataURL: '/sprites/atlas.json',
			animationNames: ['idle', 'run'],
			frameName: 'does-not-exist',
			fps: 10,
		});
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(setFrameNameSpy).not.toHaveBeenCalled();
		await expect(advance(2)).resolves.toBeUndefined();

		// Imperative empty string and unknown frameName should also be ignored
		instance.animator().setFrameName('');
		instance.animator().setFrameName('does-not-exist');
		expect(setFrameNameSpy).not.toHaveBeenCalled();
		await expect(advance(2)).resolves.toBeUndefined();

		destroy();
	});

	it('pauses and resumes reactively on pause true -> false and pauses on play true -> false without recreating animator', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/reactive.png"
					[options]="options()"
					(frame)="frames.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class ReactivePlaybackScene {
			options = signal<NgtsSpriteAnimatorOptions>({ numberOfFrames: 4, fps: 10, loop: true });
			animator = viewChild.required(NgtsSpriteAnimator);
			frames: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(ReactivePlaybackScene);
		const instance = getInstance<ReactivePlaybackScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		const initialAnimator = instance.animator().animator();
		expect(initialAnimator).not.toBeNull();

		// Playing initially via autoPlay
		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(1);

		// pause: true pauses playback without recreating animator
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, pause: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		now += 110;
		await advance(2, 0.11);
		expect(instance.frames.length).toBe(1);

		// pause: false resumes playback without recreating animator
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, pause: false });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(2);

		// play: true -> false pauses playback without recreating animator
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, play: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(3);

		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, play: false });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		now += 110;
		await advance(2, 0.11);
		expect(instance.frames.length).toBe(3);

		destroy();
	});

	it('normalizes explicit undefined options to defaults (autoPlay: true, fps: 30)', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/defaults.png"
					[options]="{ numberOfFrames: 4, autoPlay: undefined, fps: undefined }"
					(frame)="frames.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class UndefinedDefaultsScene {
			frames: NgtsSpriteAnimatorEvent[] = [];
		}

		const { sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(UndefinedDefaultsScene);
		const instance = getInstance<UndefinedDefaultsScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		// At 30fps (fpsInterval = 33.33ms), 20ms emits a frame at index 0 (proving autoPlay: true) without stepping yet.
		now += 20;
		await advance(1, 0.02);
		expect(instance.frames.length).toBe(1);
		expect(instance.frames[0].currentFrame).toBe(0);

		// Another 20ms (total 40ms > 33.33ms) steps to frame 1 (proving default fps: 30).
		now += 20;
		await advance(1, 0.02);
		expect(instance.frames.length).toBe(2);
		expect(instance.frames[1].currentFrame).toBe(1);

		destroy();
	});

	it('invalidates the store when async init() finishes and on setFrameName()', async () => {
		const deferred = createDeferred<THREE.Texture<HTMLImageElement>>();
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockReturnValue(deferred.promise);

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/demand.png"
					[options]="{ numberOfFrames: 4, animationNames: ['idle', 'run'] }"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class DemandInvalidationScene {
			animator = viewChild.required(NgtsSpriteAnimator);
		}

		const { store, sceneGraphComponentRef, destroy } = NgtTestBed.create(DemandInvalidationScene);
		const instance = getInstance<DemandInvalidationScene>(sceneGraphComponentRef);
		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		invalidateSpy.mockClear();

		deferred.resolve(createMockTexture(256, 64));
		await flushMicrotasks();

		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		invalidateSpy.mockClear();
		instance.animator().setFrameName('run');
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		destroy();
	});

	it('skips leading empty animationNames entry and catches missing atlas sequence errors in beforeRender', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => (now += 110));

		const atlasJson = {
			frames: {
				'idle_0.png': { frame: { x: 0, y: 0, w: 64, h: 64 }, sourceSize: { w: 64, h: 64 } },
			},
			meta: { version: '1.0', size: { w: 64, h: 64 }, scale: '1' },
		};

		vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			json: async () => atlasJson,
		} as Response);

		const atlasTexture = createMockTexture(64, 64);
		vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((_url, onLoad) => {
			onLoad?.(atlasTexture);
			return atlasTexture;
		});

		@Component({
			template: `
				<ngts-sprite-animator
					textureImageURL="/sprites/atlas.png"
					[options]="options()"
					(started)="starts.push($event)"
					(loadError)="errors.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class EmptyAndMissingSequenceScene {
			options = signal<NgtsSpriteAnimatorOptions>({
				textureDataURL: '/sprites/atlas.json',
				animationNames: ['', 'idle', 'gone'],
				fps: 10,
			});
			starts: NgtsSpriteAnimatorEvent[] = [];
			errors: unknown[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(EmptyAndMissingSequenceScene);
		const instance = getInstance<EmptyAndMissingSequenceScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		// Initial fallback skips '' and picks 'idle'
		expect(instance.starts).toEqual([{ currentFrameName: 'idle', currentFrame: 0 }]);
		await expect(advance(1, 0.11)).resolves.toBeUndefined();
		expect(instance.errors.length).toBe(0);

		// Switching to 'gone' (0 matching frames in atlas) emits loadError instead of crashing beforeRender
		instance.options.set({
			textureDataURL: '/sprites/atlas.json',
			animationNames: ['', 'idle', 'gone'],
			frameName: 'gone',
			fps: 10,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		await expect(advance(1, 0.11)).resolves.toBeUndefined();
		expect(instance.errors.length).toBe(1);

		// Subsequent frames stay stopped without emitting additional errors or throwing
		await expect(advance(2, 0.11)).resolves.toBeUndefined();
		expect(instance.errors.length).toBe(1);

		destroy();
	});

	it('preserves imperative play() across reactive pause true -> false when autoPlay is false', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					#anim="spriteAnimator"
					textureImageURL="/sprites/imperative.png"
					[options]="options()"
					(frame)="frames.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class ImperativePauseResumeScene {
			options = signal<NgtsSpriteAnimatorOptions>({ numberOfFrames: 4, fps: 10, loop: true, autoPlay: false });
			animator = viewChild.required<NgtsSpriteAnimator>('anim');
			frames: NgtsSpriteAnimatorEvent[] = [];
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(ImperativePauseResumeScene);
		const instance = getInstance<ImperativePauseResumeScene>(sceneGraphComponentRef);
		await flushMicrotasks();

		const initialAnimator = instance.animator().animator();
		expect(initialAnimator).not.toBeNull();

		// Does not play initially because autoPlay is false
		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(0);

		// Start imperatively via play()
		instance.animator().play();
		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(1);

		// Reactive pause: true pauses playback without recreating animator
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, autoPlay: false, pause: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		now += 110;
		await advance(2, 0.11);
		expect(instance.frames.length).toBe(1);

		// Reactive pause: false resumes imperative playback without recreating animator
		instance.options.set({ numberOfFrames: 4, fps: 10, loop: true, autoPlay: false, pause: false });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.animator().animator()).toBe(initialAnimator);
		now += 110;
		await advance(1, 0.11);
		expect(instance.frames.length).toBe(2);

		destroy();
	});

	it('invalidates each active frame in demand frameloop and stops invalidating when paused or ended', async () => {
		let now = 1000;
		vi.spyOn(window.performance, 'now').mockImplementation(() => now);
		vi.spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => createMockTexture(256, 64));

		@Component({
			template: `
				<ngts-sprite-animator
					#anim="spriteAnimator"
					textureImageURL="/sprites/demand-loop.png"
					[options]="{ numberOfFrames: 2, fps: 10, loop: false }"
					(ended)="ends.push($event)"
				/>
			`,
			imports: [NgtsSpriteAnimator],
		})
		class DemandFrameloopScene {
			animator = viewChild.required<NgtsSpriteAnimator>('anim');
			ends: NgtsSpriteAnimatorEvent[] = [];
		}

		const { store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(DemandFrameloopScene);
		const instance = getInstance<DemandFrameloopScene>(sceneGraphComponentRef);
		store.snapshot.setFrameloop('demand');
		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate').mockImplementation(() => undefined);
		await flushMicrotasks();

		invalidateSpy.mockClear();

		// Active frame during playback calls invalidate()
		now += 110;
		await advance(1, 0.11);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		// Paused frames do not call invalidate()
		instance.animator().pause();
		invalidateSpy.mockClear();
		now += 110;
		await advance(2, 0.11);
		expect(invalidateSpy).not.toHaveBeenCalled();

		// Resuming calls invalidate() while active, then stops once ended
		instance.animator().play();
		invalidateSpy.mockClear();

		now += 110;
		await advance(1, 0.11);
		expect(instance.ends.length).toBe(0);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		// Final tick triggers onEnd -> no further invalidate()
		invalidateSpy.mockClear();
		now += 110;
		await advance(1, 0.11);
		expect(instance.ends.length).toBe(1);
		expect(invalidateSpy).not.toHaveBeenCalled();

		now += 110;
		await advance(2, 0.11);
		expect(invalidateSpy).not.toHaveBeenCalled();

		destroy();
	});
});
