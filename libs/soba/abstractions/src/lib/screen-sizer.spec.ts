import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { extend } from 'angular-three';
import { calculateScaleFactor } from 'angular-three-soba/misc';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsScreenSizer, type NgtsScreenSizerOptions } from './screen-sizer';

describe(NgtsScreenSizer.name, () => {
	it('applies calculateScaleFactor once per frame and reacts to camera distance and scale option', async () => {
		@Component({
			template: `
				<ngts-screen-sizer [options]="options()">
					<ngt-mesh />
				</ngts-screen-sizer>
			`,
			imports: [NgtsScreenSizer],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class PerspectiveScene {
			options = signal<Partial<NgtsScreenSizerOptions>>({ scale: 50, position: [0, 0, 0] });
			sizer = viewChild.required(NgtsScreenSizer);

			constructor() {
				extend({ Mesh: THREE.Mesh });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(PerspectiveScene);
		fixture.detectChanges();

		const camera = store.snapshot.camera as THREE.PerspectiveCamera;
		camera.position.set(0, 0, 10);
		camera.updateMatrixWorld(true);

		await advance(1);

		const group = sceneGraphComponentRef.instance.sizer().groupRef().nativeElement;
		const expected10 = calculateScaleFactor(new THREE.Vector3(0, 0, 0), 50, camera, store.snapshot.size);

		expect(group.scale.x).toBeCloseTo(expected10, 5);
		expect(group.scale.y).toBeCloseTo(expected10, 5);
		expect(group.scale.z).toBeCloseTo(expected10, 5);

		// moving camera twice as far doubles world scale factor
		camera.position.set(0, 0, 20);
		camera.updateMatrixWorld(true);
		await advance(1);

		expect(group.scale.x).toBeCloseTo(expected10 * 2, 4);

		// halving scale option halves group scale (applied once, not squared)
		sceneGraphComponentRef.instance.options.set({ scale: 25, position: [0, 0, 0] });
		fixture.detectChanges();
		await advance(1);

		expect(group.scale.x).toBeCloseTo(expected10, 4);

		destroy();
	});

	it('supports OrthographicCamera with zoom', async () => {
		@Component({
			template: `
				<ngts-screen-sizer [options]="{ scale: 20 }" />
			`,
			imports: [NgtsScreenSizer],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OrthoScene {
			sizer = viewChild.required(NgtsScreenSizer);
		}

		const ortho = new THREE.OrthographicCamera(-640, 640, 400, -400, 0.1, 1000);
		ortho.position.set(0, 0, 10);
		ortho.zoom = 2;
		ortho.updateProjectionMatrix();

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(OrthoScene, {
			canvasConfiguration: { camera: ortho, orthographic: true },
		});
		fixture.detectChanges();

		await advance(1);

		const group = sceneGraphComponentRef.instance.sizer().groupRef().nativeElement;
		const expected = calculateScaleFactor(new THREE.Vector3(0, 0, 0), 20, ortho, store.snapshot.size);
		expect(group.scale.x).toBeCloseTo(expected, 5);

		ortho.zoom = 4;
		ortho.updateProjectionMatrix();
		await advance(1);

		expect(group.scale.x).toBeCloseTo(expected / 2, 5);

		destroy();
	});

	it('compensates for inherited non-uniform parent scale and skips invalid viewport sizes', async () => {
		@Component({
			template: `
				<ngt-group #parent [scale]="parentScale()">
					<ngts-screen-sizer [options]="{ scale: 30 }" />
				</ngt-group>
			`,
			imports: [NgtsScreenSizer],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ScaledParentScene {
			parentScale = signal<[number, number, number]>([2, 4, 0.5]);
			parentRef = viewChild.required<ElementRef<THREE.Group>>('parent');
			sizer = viewChild.required(NgtsScreenSizer);

			constructor() {
				extend({ Group: THREE.Group });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(ScaledParentScene);
		fixture.detectChanges();

		const camera = store.snapshot.camera;
		camera.position.set(0, 0, 10);
		camera.updateMatrixWorld(true);

		await advance(1);

		const group = sceneGraphComponentRef.instance.sizer().groupRef().nativeElement;
		const sf = calculateScaleFactor(new THREE.Vector3(0, 0, 0), 30, camera, store.snapshot.size);

		expect(group.scale.x).toBeCloseTo(sf / 2, 5);
		expect(group.scale.y).toBeCloseTo(sf / 4, 5);
		expect(group.scale.z).toBeCloseTo(sf / 0.5, 5);

		group.updateWorldMatrix(true, false);
		const worldScale = new THREE.Vector3();
		group.getWorldScale(worldScale);
		expect(worldScale.x).toBeCloseTo(sf, 4);
		expect(worldScale.y).toBeCloseTo(sf, 4);
		expect(worldScale.z).toBeCloseTo(sf, 4);

		// zero viewport size should skip without corrupting scale
		const prevScale = group.scale.clone();
		store.snapshot.setSize(0, 0);
		await advance(1);
		expect(group.scale.toArray()).toEqual(prevScale.toArray());

		// zero parent scale axis falls back safely without Infinity/NaN
		store.snapshot.setSize(1280, 800);
		sceneGraphComponentRef.instance.parentScale.set([0, 2, 2]);
		fixture.detectChanges();
		await advance(1);

		expect(group.scale.toArray().every(Number.isFinite)).toBe(true);
		expect(group.scale.x).toBeCloseTo(sf, 4);

		destroy();
	});

	it('compensates for non-uniform parent scale under local rotation and projects to exact screen pixels', async () => {
		const targetPixels = 40;

		@Component({
			template: `
				<ngt-group [scale]="[2, 4, 1]">
					<ngts-screen-sizer [options]="{ scale: targetPixels, rotation: [0, 0, Math.PI / 2] }" />
				</ngt-group>
			`,
			imports: [NgtsScreenSizer],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class RotatedScaledParentScene {
			protected readonly Math = Math;
			protected readonly targetPixels = targetPixels;
			sizer = viewChild.required(NgtsScreenSizer);

			constructor() {
				extend({ Group: THREE.Group });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } =
			NgtTestBed.create(RotatedScaledParentScene);
		fixture.detectChanges();

		const camera = store.snapshot.camera as THREE.PerspectiveCamera;
		camera.position.set(0, 0, 10);
		camera.lookAt(0, 0, 0);
		camera.updateMatrixWorld(true);
		camera.updateProjectionMatrix();

		await advance(1);

		const group = sceneGraphComponentRef.instance.sizer().groupRef().nativeElement;
		group.updateWorldMatrix(true, false);

		const sf = calculateScaleFactor(new THREE.Vector3(0, 0, 0), targetPixels, camera, store.snapshot.size);

		// local X rotated +90deg around Z aligns with parent Y (scale 4); local Y aligns with parent -X (scale 2)
		const origin = new THREE.Vector3(0, 0, 0).applyMatrix4(group.matrixWorld);
		const localXWorld = new THREE.Vector3(1, 0, 0).applyMatrix4(group.matrixWorld);
		const localYWorld = new THREE.Vector3(0, 1, 0).applyMatrix4(group.matrixWorld);

		expect(localXWorld.distanceTo(origin)).toBeCloseTo(sf, 4);
		expect(localYWorld.distanceTo(origin)).toBeCloseTo(sf, 4);

		// independent screen-space pixel projection check (without relying solely on calculateScaleFactor)
		const { width, height } = store.snapshot.size;
		const toPixels = (v: THREE.Vector3) => {
			const ndc = v.clone().project(camera);
			return [(ndc.x + 1) * 0.5 * width, (1 - ndc.y) * 0.5 * height] as const;
		};
		const [ox, oy] = toPixels(origin);
		const [xx, xy] = toPixels(localXWorld);
		const [yx, yy] = toPixels(localYWorld);

		expect(Math.hypot(xx - ox, xy - oy)).toBeCloseTo(targetPixels, 3);
		expect(Math.hypot(yx - ox, yy - oy)).toBeCloseTo(targetPixels, 3);

		destroy();
	});

	it('invalidates the store in demand mode when scale option changes', () => {
		@Component({
			template: `
				<ngts-screen-sizer [options]="options()" />
			`,
			imports: [NgtsScreenSizer],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DemandScene {
			options = signal<Partial<NgtsScreenSizerOptions>>({ scale: 20 });
		}

		const { fixture, store, sceneGraphComponentRef, destroy } = NgtTestBed.create(DemandScene);
		store.snapshot.setFrameloop('demand');
		fixture.detectChanges();
		TestBed.flushEffects();

		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		invalidateSpy.mockClear();

		sceneGraphComponentRef.instance.options.set({ scale: 60 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		destroy();
	});
});
