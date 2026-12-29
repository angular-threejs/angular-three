import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, signal, viewChild } from '@angular/core';
import { extend, NgtArgs } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { BoxGeometry, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { vi } from 'vitest';
import { NgtsResize, NgtsResizeOptions, NgtsResizeState } from './resize';

describe(NgtsResize.name, () => {
	it('fits content into unit bounds by default (4x2x1 -> 0.25)', () => {
		const emissions: NgtsResizeState[] = [];

		@Component({
			template: `
				<ngts-resize (resize)="onResize($event)">
					<ngt-mesh>
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const resize = sceneGraphComponentRef.instance.resize();
		const middle = resize.middleRef().nativeElement;

		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(middle.scale.y).toBeCloseTo(0.25);
		expect(middle.scale.z).toBeCloseTo(0.25);
		expect(middle.position.toArray()).toEqual([0, 0, 0]);

		const latest = emissions.at(-1);
		expect(latest).toBeDefined();
		expect(latest?.scale).toBeCloseTo(0.25);
		expect(latest?.size.toArray()).toEqual([4, 2, 1]);
		expect(latest?.bounds.min.toArray()).toEqual([-2, -1, -0.5]);
		expect(latest?.bounds.max.toArray()).toEqual([2, 1, 0.5]);
	});

	it('fits along a single selected axis when width/height/depth is set', () => {
		@Component({
			template: `
				<ngts-resize [options]="options()">
					<ngt-mesh>
						<ngt-box-geometry *args="[2, 4, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			options = signal<Partial<NgtsResizeOptions>>({ width: true });
			resize = viewChild.required(NgtsResize);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		// width is 2, target is 1 -> scale 0.5 (ignoring height 4)
		expect(middle.scale.x).toBeCloseTo(0.5);

		sceneGraphComponentRef.instance.options.set({ height: true });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(0.25);

		sceneGraphComponentRef.instance.options.set({ depth: true });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(1);
	});

	it('supports into as scalar, tuple, Vector3, Box3, and scaled Object3D (size-only, preserving outer position)', () => {
		const targetMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
		targetMesh.scale.set(8, 6, 2);
		targetMesh.position.set(50, 60, 70);

		const targetBox = new THREE.Box3(new THREE.Vector3(10, 10, 10), new THREE.Vector3(12, 18, 14));

		@Component({
			template: `
				<ngts-resize [options]="options()">
					<ngt-mesh>
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			options = signal<Partial<NgtsResizeOptions>>({ into: 2, position: [1, 2, 3] });
			resize = viewChild.required(NgtsResize);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const resize = sceneGraphComponentRef.instance.resize();
		const group = resize.groupRef().nativeElement;
		const middle = resize.middleRef().nativeElement;

		// scalar: min(2/4, 2/2, 2/1) = 0.5
		expect(middle.scale.x).toBeCloseTo(0.5);
		expect(group.position.toArray()).toEqual([1, 2, 3]);

		// tuple: min(8/4, 2/2, 4/1) = 1
		sceneGraphComponentRef.instance.options.set({ into: [8, 2, 4], position: [1, 2, 3] });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(1);

		// vector3: min(2/4, 6/2, 4/1) = 0.5
		sceneGraphComponentRef.instance.options.set({ into: new THREE.Vector3(2, 6, 4), position: [1, 2, 3] });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(0.5);

		// box3 (size 2x8x4 at offset 10..12): min(2/4, 8/2, 4/1) = 0.5, position preserved
		sceneGraphComponentRef.instance.options.set({ into: targetBox, position: [1, 2, 3] });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(0.5);
		expect(group.position.toArray()).toEqual([1, 2, 3]);
		expect(middle.position.toArray()).toEqual([0, 0, 0]);

		// scaled Object3D (world size 8x6x2 at position 50,60,70): min(8/4, 6/2, 2/1) = 2, outer position preserved
		sceneGraphComponentRef.instance.options.set({ into: targetMesh, position: [1, 2, 3] });
		fixture.detectChanges();
		expect(middle.scale.x).toBeCloseTo(2);
		expect(group.position.toArray()).toEqual([1, 2, 3]);
		expect(middle.position.toArray()).toEqual([0, 0, 0]);
	});

	it('uses sourceBounds override even when inner has no children', () => {
		const emissions: NgtsResizeState[] = [];
		const explicitBounds = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 2, 1));

		@Component({
			template: `
				<ngts-resize [options]="{ sourceBounds: bounds, into: 1, center: true }" (resize)="onResize($event)" />
			`,
			imports: [NgtsResize],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			bounds = explicitBounds;
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);
		}

		const { sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(middle.position.x).toBeCloseTo(-0.5);
		expect(middle.position.y).toBeCloseTo(-0.25);
		expect(middle.position.z).toBeCloseTo(-0.125);

		const latest = emissions.at(-1);
		expect(latest?.scale).toBeCloseTo(0.25);
		expect(latest?.size.toArray()).toEqual([4, 2, 1]);
	});

	it('handles degenerate zero-size axes without producing Infinity or NaN', () => {
		const emissions: NgtsResizeState[] = [];

		@Component({
			template: `
				<ngts-resize [options]="options()" (resize)="onResize($event)">
					<ngt-mesh>
						<ngt-plane-geometry *args="[4, 2]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			options = signal<Partial<NgtsResizeOptions>>({});
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);

			constructor() {
				extend({ Mesh, PlaneGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		// 4x2x0 plane skips zero Z axis -> min(1/4, 1/2) = 0.25
		expect(Number.isFinite(middle.scale.x)).toBe(true);
		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(emissions.at(-1)?.scale).toBeCloseTo(0.25);

		// selecting only the zero-size depth axis falls back to scale 1
		sceneGraphComponentRef.instance.options.set({ depth: true });
		fixture.detectChanges();
		expect(Number.isFinite(middle.scale.x)).toBe(true);
		expect(middle.scale.x).toBe(1);
		expect(emissions.at(-1)?.scale).toBe(1);
	});

	it('centers when center is true and resets middle.position to (0, 0, 0) when toggled back to false', () => {
		@Component({
			template: `
				<ngts-resize [options]="{ center: center() }">
					<ngt-mesh [position]="[4, 2, 0]">
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			center = signal(true);
			resize = viewChild.required(NgtsResize);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(middle.position.x).toBeCloseTo(-1);
		expect(middle.position.y).toBeCloseTo(-0.5);
		expect(middle.position.z).toBeCloseTo(0);

		sceneGraphComponentRef.instance.center.set(false);
		fixture.detectChanges();

		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(middle.position.toArray()).toEqual([0, 0, 0]);
	});

	it('re-measures when a deferred *args child geometry attaches', async () => {
		const emissions: NgtsResizeState[] = [];

		@Component({
			template: `
				<ngts-resize (resize)="onResize($event)">
					<ngt-mesh>
						<ngt-box-geometry *args="geometryArgs()" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			geometryArgs = signal<[number, number, number] | null>(null);
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		// default empty BufferGeometry produces empty box -> no emission yet
		expect(emissions).toHaveLength(0);

		sceneGraphComponentRef.instance.geometryArgs.set([4, 2, 1]);
		fixture.detectChanges();
		await Promise.resolve();
		fixture.detectChanges();

		expect(emissions.length).toBeGreaterThanOrEqual(1);
		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(emissions.at(-1)?.size.toArray()).toEqual([4, 2, 1]);
	});

	it('re-measures cleanly on cacheKey change without compounding previous scale', () => {
		const emissions: NgtsResizeState[] = [];

		@Component({
			template: `
				<ngts-resize [options]="{ cacheKey: cacheKey() }" (resize)="onResize($event)">
					<ngt-mesh #mesh>
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			cacheKey = signal(0);
			mesh = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;
		const mesh = sceneGraphComponentRef.instance.mesh().nativeElement;

		expect(middle.scale.x).toBeCloseTo(0.25);

		// bump cacheKey with unchanged geometry: scale must stay 0.25 (not compound to 0.0625)
		const countBefore = emissions.length;
		sceneGraphComponentRef.instance.cacheKey.set(1);
		fixture.detectChanges();

		expect(emissions.length).toBeGreaterThan(countBefore);
		expect(middle.scale.x).toBeCloseTo(0.25);
		expect(emissions.at(-1)?.scale).toBeCloseTo(0.25);

		// mutate child mesh scale imperatively and bump cacheKey: 4*2 = 8 -> scale 0.125
		mesh.scale.set(2, 2, 2);
		sceneGraphComponentRef.instance.cacheKey.set(2);
		fixture.detectChanges();

		expect(middle.scale.x).toBeCloseTo(0.125);
		expect(emissions.at(-1)?.scale).toBeCloseTo(0.125);
	});

	it('falls back to scale 1 when into is an empty Box3 or empty Object3D', () => {
		const emissions: NgtsResizeState[] = [];
		const emptyBox = new THREE.Box3();
		const emptyGroup = new THREE.Group();

		@Component({
			template: `
				<ngts-resize [options]="options()" (resize)="onResize($event)">
					<ngt-mesh>
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			options = signal<Partial<NgtsResizeOptions>>({ into: emptyBox });
			resize = viewChild.required(NgtsResize);
			onResize = (state: NgtsResizeState) => emissions.push(state);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const middle = sceneGraphComponentRef.instance.resize().middleRef().nativeElement;

		// empty Box3 must not shrink content to 0.25; falls back to scale 1
		expect(middle.scale.x).toBe(1);
		expect(middle.scale.y).toBe(1);
		expect(middle.scale.z).toBe(1);
		expect(emissions.at(-1)?.scale).toBe(1);

		// empty Object3D must also fall back to scale 1
		sceneGraphComponentRef.instance.options.set({ into: emptyGroup });
		fixture.detectChanges();

		expect(middle.scale.x).toBe(1);
		expect(middle.scale.y).toBe(1);
		expect(middle.scale.z).toBe(1);
		expect(emissions.at(-1)?.scale).toBe(1);
	});

	it('invalidates demand-mode rendering when into or center changes', () => {
		@Component({
			template: `
				<ngts-resize [options]="options()">
					<ngt-mesh [position]="[2, 0, 0]">
						<ngt-box-geometry *args="[4, 2, 1]" />
						<ngt-mesh-basic-material />
					</ngt-mesh>
				</ngts-resize>
			`,
			imports: [NgtsResize, NgtArgs],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			options = signal<Partial<NgtsResizeOptions>>({ into: 1, center: false });
			resize = viewChild.required(NgtsResize);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, fixture, store } = NgtTestBed.create(SceneGraph);
		store.snapshot.setFrameloop('demand');
		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		invalidateSpy.mockClear();

		sceneGraphComponentRef.instance.options.set({ into: 2, center: false });
		fixture.detectChanges();
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		invalidateSpy.mockClear();

		sceneGraphComponentRef.instance.options.set({ into: 2, center: true });
		fixture.detectChanges();
		expect(invalidateSpy).toHaveBeenCalledTimes(1);
	});
});
