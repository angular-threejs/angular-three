import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { SVGLoader } from 'three-stdlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NgtsSVGSource, svgResource } from './svg-resource';

const SAMPLE_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000" /></svg>';

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe('svgResource', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
		svgResource.clear();
	});

	it('stays idle for null, undefined, empty string, and empty inline svg', async () => {
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync');
		const parseSpy = vi.spyOn(SVGLoader.prototype, 'parse');
		const source = signal<NgtsSVGSource>(null);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = svgResource(source);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		for (const emptySource of [null, undefined, '', { svg: '' }] as NgtsSVGSource[]) {
			source.set(emptySource);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(instance.resource.status()).toBe('idle');
			expect(instance.resource.value()).toBeUndefined();
		}

		expect(loadAsyncSpy).not.toHaveBeenCalled();
		expect(parseSpy).not.toHaveBeenCalled();
	});

	it('stays idle on server platform or when DOMParser is unavailable', () => {
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync');
		const parseSpy = vi.spyOn(SVGLoader.prototype, 'parse');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class ServerHost {
			resource = svgResource(() => '/server-icon.svg');
		}

		TestBed.configureTestingModule({
			providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
		});

		const serverFixture = TestBed.createComponent(ServerHost);
		serverFixture.detectChanges();
		TestBed.flushEffects();

		expect(serverFixture.componentInstance.resource.status()).toBe('idle');
		expect(serverFixture.componentInstance.resource.value()).toBeUndefined();
		expect(loadAsyncSpy).not.toHaveBeenCalled();
		expect(parseSpy).not.toHaveBeenCalled();

		TestBed.resetTestingModule();
		vi.stubGlobal('DOMParser', undefined);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class NoDomParserHost {
			resource = svgResource(() => ({ svg: SAMPLE_SVG }));
		}

		const noDomFixture = TestBed.createComponent(NoDomParserHost);
		noDomFixture.detectChanges();
		TestBed.flushEffects();

		expect(noDomFixture.componentInstance.resource.status()).toBe('idle');
		expect(noDomFixture.componentInstance.resource.value()).toBeUndefined();
		expect(parseSpy).not.toHaveBeenCalled();
	});

	it('parses inline SVG markup including null/undefined IDs without caching in URL map', async () => {
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync');
		const parseSpy = vi.spyOn(SVGLoader.prototype, 'parse');

		const markupWithNullAndUndefinedIds =
			'<svg id="null" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="undefined"><rect width="10" height="10" fill="#ff0000" /></g></svg>';

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			first = svgResource(() => ({ svg: markupWithNullAndUndefinedIds }));
			second = svgResource(() => ({ svg: markupWithNullAndUndefinedIds }));
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.first.status()).toBe('resolved');
			expect(instance.second.status()).toBe('resolved');
		});

		const firstResult = instance.first.value();
		const secondResult = instance.second.value();

		expect(firstResult).toBeDefined();
		expect(firstResult?.paths.length).toBeGreaterThan(0);
		expect(firstResult?.paths[0]?.color.getHexString()).toBe('ff0000');
		expect(secondResult).toBeDefined();
		expect(secondResult).not.toBe(firstResult);
		expect(parseSpy).toHaveBeenCalledTimes(2);
		expect(loadAsyncSpy).not.toHaveBeenCalled();
	});

	it('loads URLs via SVGLoader.loadAsync and caches results across consumers', async () => {
		const parsed = new SVGLoader().parse(SAMPLE_SVG);
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync').mockResolvedValue(parsed);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			first = svgResource(() => '/assets/cached-icon.svg');
			second = svgResource(() => '/assets/cached-icon.svg');
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.first.value()).toBe(parsed);
			expect(instance.second.value()).toBe(parsed);
		});

		expect(loadAsyncSpy).toHaveBeenCalledTimes(1);
		expect(loadAsyncSpy).toHaveBeenCalledWith('/assets/cached-icon.svg');
	});

	it('evicts failed URL promises from cache so reload() retries cleanly', async () => {
		const parsed = new SVGLoader().parse(SAMPLE_SVG);
		const loadAsyncSpy = vi
			.spyOn(SVGLoader.prototype, 'loadAsync')
			.mockRejectedValueOnce(new Error('network failure'))
			.mockResolvedValueOnce(parsed);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = svgResource(() => '/assets/flaky-icon.svg');
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.status()).toBe('error');
		});

		expect(instance.resource.error()).toBeInstanceOf(Error);
		expect(loadAsyncSpy).toHaveBeenCalledTimes(1);

		// reload should miss the evicted failed entry and succeed on the retry
		instance.resource.reload();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.status()).toBe('resolved');
			expect(instance.resource.value()).toBe(parsed);
		});

		expect(loadAsyncSpy).toHaveBeenCalledTimes(2);
	});

	it('preloads URLs into cache and swallows preload errors', async () => {
		const parsed = new SVGLoader().parse(SAMPLE_SVG);
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync').mockImplementation((url) => {
			if (url === '/assets/broken-preload.svg') {
				return Promise.reject(new Error('preload failed'));
			}
			return Promise.resolve(parsed);
		});

		// failed preload must swallow rejection and evict itself
		svgResource.preload('/assets/broken-preload.svg');
		await Promise.resolve();
		await Promise.resolve();

		// successful preload warms cache before consumer mounts
		svgResource.preload('/assets/preloaded.svg');
		expect(loadAsyncSpy).toHaveBeenCalledWith('/assets/preloaded.svg');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			resource = svgResource(() => '/assets/preloaded.svg');
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.resource.value()).toBe(parsed);
		});

		// preloaded URL was fetched only once (during preload)
		expect(loadAsyncSpy.mock.calls.filter(([url]) => url === '/assets/preloaded.svg')).toHaveLength(1);
	});

	it('evicts single or all entries via clear(url) and clear()', async () => {
		let counter = 0;
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync').mockImplementation(async () => {
			counter += 1;
			return new SVGLoader().parse(SAMPLE_SVG);
		});

		const urlA = signal<NgtsSVGSource>('/assets/a.svg');
		const urlB = signal<NgtsSVGSource>('/assets/b.svg');

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			a = svgResource(urlA);
			b = svgResource(urlB);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(Scene);
		const instance = getInstance<Scene>(sceneGraphComponentRef);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.a.status()).toBe('resolved');
			expect(instance.b.status()).toBe('resolved');
		});

		const initialA = instance.a.value();
		const initialB = instance.b.value();
		expect(loadAsyncSpy).toHaveBeenCalledTimes(2);

		// clear only a.svg: reloading a fetches again, reloading b reuses cache
		svgResource.clear('/assets/a.svg');
		instance.a.reload();
		instance.b.reload();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.a.status()).toBe('resolved');
			expect(instance.b.status()).toBe('resolved');
			expect(instance.a.value()).toBeDefined();
			expect(instance.a.value()).not.toBe(initialA);
			expect(instance.b.value()).toBe(initialB);
		});

		expect(counter).toBe(3);

		// clear() evicts everything: reloading b now fetches again
		svgResource.clear();
		instance.b.reload();
		fixture.detectChanges();

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.b.status()).toBe('resolved');
			expect(instance.b.value()).toBeDefined();
			expect(instance.b.value()).not.toBe(initialB);
		});

		expect(counter).toBe(4);
	});
});
