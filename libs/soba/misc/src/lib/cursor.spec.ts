import {
	ChangeDetectionStrategy,
	Component,
	createEnvironmentInjector,
	CUSTOM_ELEMENTS_SCHEMA,
	DOCUMENT,
	EnvironmentInjector,
	signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { describe, expect, it, vi } from 'vitest';
import { cursor } from './cursor';

describe('cursor', () => {
	it('falls back to gl.domElement when store.events.connected is false', () => {
		const hovered = signal(false);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hovered);
			}
		}

		const { store, canvas, fixture } = NgtTestBed.create(Scene);
		expect(store.snapshot.events.connected).toBe(false);
		expect(canvas.style.cursor).toBe('');

		hovered.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(canvas.style.cursor).toBe('pointer');

		hovered.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(canvas.style.cursor).toBe('');
	});

	it('prefers explicit static or getter container over store elements', () => {
		const hoveredA = signal(false);
		const hoveredB = signal(false);
		const staticEl = document.createElement('div');
		const dynamicEl = signal<HTMLElement | null>(document.createElement('div'));

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hoveredA, { container: staticEl, pointer: 'grab' });
				cursor(hoveredB, { container: dynamicEl, pointer: 'crosshair' });
			}
		}

		const { canvas, fixture } = NgtTestBed.create(Scene);

		hoveredA.set(true);
		hoveredB.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(staticEl.style.cursor).toBe('grab');
		expect(dynamicEl()!.style.cursor).toBe('crosshair');
		expect(canvas.style.cursor).toBe('');
	});

	it('updates reactive pointer in place without inverting LIFO order', () => {
		const el = document.createElement('div');
		const hoveredA = signal(false);
		const pointerA = signal('grab');
		const hoveredB = signal(false);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hoveredA, { container: el, pointer: pointerA });
				cursor(hoveredB, { container: el, pointer: 'pointer' });
			}
		}

		const { fixture } = NgtTestBed.create(Scene);

		// consumer A pushes first, then B pushes on top
		hoveredA.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('grab');

		hoveredB.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('pointer');

		// consumer A mutates its cursor while beneath B: B must remain active
		pointerA.set('grabbing');
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('pointer');

		// once B releases, A's updated cursor takes effect
		hoveredB.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('grabbing');

		// updating A while on top applies immediately
		pointerA.set('move');
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('move');
	});

	it('restores overlapping multi-consumer claims in LIFO order', () => {
		const el = document.createElement('div');
		el.style.cursor = 'text';

		const hoveredA = signal(false);
		const hoveredB = signal(false);
		const hoveredC = signal(false);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hoveredA, { container: el, pointer: 'grab' });
				cursor(hoveredB, { container: el, pointer: 'pointer' });
				cursor(hoveredC, { container: el, pointer: 'zoom-in' });
			}
		}

		const { fixture } = NgtTestBed.create(Scene);

		hoveredA.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('grab');

		hoveredB.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('pointer');

		hoveredC.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('zoom-in');

		// releasing middle consumer keeps top consumer active
		hoveredB.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('zoom-in');

		// releasing top consumer falls back to remaining consumer
		hoveredC.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('grab');

		// releasing final consumer restores original inline cursor
		hoveredA.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el.style.cursor).toBe('text');
	});

	it('restores prior inline cursor with priority or applies explicit auto fallback', () => {
		const restoreEl = document.createElement('div');
		restoreEl.style.cursor = 'crosshair';
		vi.spyOn(restoreEl.style, 'getPropertyPriority').mockReturnValue('important');
		const setPropertySpy = vi.spyOn(restoreEl.style, 'setProperty');

		const autoEl = document.createElement('div');
		autoEl.style.cursor = 'crosshair';

		const hoveredRestore = signal(false);
		const hoveredAuto = signal(false);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hoveredRestore, { container: restoreEl, pointer: 'pointer' });
				cursor(hoveredAuto, { container: autoEl, pointer: 'pointer', auto: 'default' });
			}
		}

		const { fixture } = NgtTestBed.create(Scene);

		hoveredRestore.set(true);
		hoveredAuto.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(restoreEl.style.cursor).toBe('pointer');
		expect(autoEl.style.cursor).toBe('pointer');

		hoveredRestore.set(false);
		hoveredAuto.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(setPropertySpy).toHaveBeenCalledWith('cursor', 'crosshair', 'important');
		expect(restoreEl.style.cursor).toBe('crosshair');
		expect(autoEl.style.cursor).toBe('default');
	});

	it('releases old target when retargeting container while hovered', () => {
		const el1 = document.createElement('div');
		const el2 = document.createElement('div');
		el1.style.cursor = 'help';

		const hovered = signal(true);
		const container = signal<HTMLElement | null>(el1);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hovered, { container, pointer: 'grab' });
			}
		}

		const { canvas, fixture } = NgtTestBed.create(Scene);
		expect(el1.style.cursor).toBe('grab');
		expect(el2.style.cursor).toBe('');

		container.set(el2);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(el1.style.cursor).toBe('help');
		expect(el2.style.cursor).toBe('grab');

		// retargeting to null releases el2 and falls back to canvas
		container.set(null);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(el2.style.cursor).toBe('');
		expect(canvas.style.cursor).toBe('grab');
	});

	it('releases active cursor on DestroyRef cleanup', () => {
		const el = document.createElement('div');
		el.style.cursor = 'cell';
		const hovered = signal(true);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			constructor() {
				cursor(hovered, { container: el, pointer: 'pointer' });
			}
		}

		const { destroy } = NgtTestBed.create(Scene);
		expect(el.style.cursor).toBe('pointer');

		destroy();
		expect(el.style.cursor).toBe('cell');
	});

	it('no-ops cleanly when no target element is available', () => {
		const hovered = signal(true);
		const parentInjector = TestBed.inject(EnvironmentInjector);
		const ssrInjector = createEnvironmentInjector([{ provide: DOCUMENT, useValue: null }], parentInjector);

		expect(() => {
			cursor(hovered, { container: () => null, injector: ssrInjector });
			TestBed.flushEffects();
			hovered.set(false);
			TestBed.flushEffects();
			ssrInjector.destroy();
		}).not.toThrow();
	});
});
