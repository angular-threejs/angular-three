import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { NgtTestBed } from 'angular-three/testing';
import { describe, expect, it } from 'vitest';
import { aspect } from './aspect';

describe('aspect', () => {
	it('computes cover-fit scale for landscape and portrait viewports', () => {
		const size = signal<[number, number, number?]>([16, 9]);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			scale = aspect(size);
		}

		const { store, sceneGraphComponentRef } = NgtTestBed.create(Scene);
		const updateViewport = (width: number, height: number) => {
			store.update((state) => ({
				viewport: { ...state.viewport, width, height },
			}));
		};

		// landscape viewport wider than 16:9 content (20 / 16 = 1.25 > 10 / 9)
		updateViewport(20, 10);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([20, 11.25, 1]);

		// portrait viewport taller than 16:9 content (18 / 9 = 2 > 10 / 16)
		updateViewport(10, 18);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([32, 18, 1]);

		// portrait content in landscape viewport (20 / 9 > 10 / 16)
		size.set([9, 16]);
		updateViewport(20, 10);
		const [w, h, d] = sceneGraphComponentRef.instance.scale();
		expect(w).toBeCloseTo(20, 5);
		expect(h).toBeCloseTo((16 * 20) / 9, 5);
		expect(d).toBe(1);
	});

	it('applies optional factor scaling and updates reactively on viewport resize', () => {
		const size = signal<[number, number, number?]>([4, 3, 1.5]);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			scale = aspect(size);
		}

		const { store, sceneGraphComponentRef } = NgtTestBed.create(Scene);
		store.update((state) => ({
			viewport: { ...state.viewport, width: 8, height: 6 },
		}));

		expect(sceneGraphComponentRef.instance.scale()).toEqual([12, 9, 1]);

		// resize viewport reactively
		store.update((state) => ({
			viewport: { ...state.viewport, width: 8, height: 12 },
		}));
		expect(sceneGraphComponentRef.instance.scale()).toEqual([24, 18, 1]);

		// update factor reactively
		size.set([4, 3, 0.5]);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([8, 6, 1]);
	});

	it('returns [0, 0, 1] for zero, negative, NaN, or non-finite inputs', () => {
		const size = signal<[number, number, number?]>([16, 9]);

		@Component({
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			scale = aspect(size);
		}

		const { store, sceneGraphComponentRef } = NgtTestBed.create(Scene);
		store.update((state) => ({
			viewport: { ...state.viewport, width: 16, height: 9 },
		}));
		expect(sceneGraphComponentRef.instance.scale()).toEqual([16, 9, 1]);

		size.set([0, 9]);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);

		size.set([16, -4]);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);

		size.set([Number.NaN, 9]);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);

		size.set([16, 9, Number.POSITIVE_INFINITY]);
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);

		size.set([16, 9, 1]);
		store.update((state) => ({
			viewport: { ...state.viewport, width: 0, height: 9 },
		}));
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);

		store.update((state) => ({
			viewport: { ...state.viewport, width: 16, height: Number.NaN },
		}));
		expect(sceneGraphComponentRef.instance.scale()).toEqual([0, 0, 1]);
	});
});
