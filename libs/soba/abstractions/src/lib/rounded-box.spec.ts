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
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { ExtrudeGeometry, Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsRoundedBox, NgtsRoundedBoxGeometry, type NgtsRoundedBoxGeometryOptions } from './rounded-box';

describe(NgtsRoundedBox.name, () => {
	it('should render properly', async () => {
		const { scene, fixture, toGraph } = NgtTestBed.create(NgtsRoundedBox);
		fixture.detectChanges();

		expect(scene.children.length).toEqual(1);
		const mesh = scene.children[0] as Mesh<ExtrudeGeometry>;
		expect(mesh.geometry).toBeInstanceOf(ExtrudeGeometry);
		expect(toGraph()).toMatchSnapshot();
	});

	it('forwards geometryRef to the underlying ExtrudeGeometry', () => {
		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(NgtsRoundedBox);
		fixture.detectChanges();
		TestBed.flushEffects();

		const box = sceneGraphComponentRef.instance;
		expect(box.geometryRef()?.nativeElement).toBe(box.meshRef().nativeElement.geometry);

		destroy();
	});
});

describe(NgtsRoundedBoxGeometry.name, () => {
	it('attaches centered rounded ExtrudeGeometry to a parent mesh and clamps excessive radius safely', () => {
		@Component({
			template: `
				<ngt-mesh #mesh>
					<ngts-rounded-box-geometry [options]="options()" />
					<ngt-mesh-basic-material />
				</ngt-mesh>
			`,
			imports: [NgtsRoundedBoxGeometry],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class GeometryScene {
			options = signal<Partial<NgtsRoundedBoxGeometryOptions>>({
				width: 2,
				height: 1,
				depth: 1,
				radius: 5, // exceeds min(2, 1, 1) / 2 = 0.5
			});
			meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
			geoCmp = viewChild.required(NgtsRoundedBoxGeometry);

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(GeometryScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const mesh = sceneGraphComponentRef.instance.meshRef().nativeElement;
		const geo = sceneGraphComponentRef.instance.geoCmp().geometryRef()?.nativeElement;

		expect(geo).toBeInstanceOf(THREE.ExtrudeGeometry);
		expect(mesh.geometry).toBe(geo);

		geo!.computeBoundingBox();
		const box = geo!.boundingBox!;
		const center = box.getCenter(new THREE.Vector3());
		const size = box.getSize(new THREE.Vector3());

		expect(center.x).toBeCloseTo(0, 4);
		expect(center.y).toBeCloseTo(0, 4);
		expect(center.z).toBeCloseTo(0, 4);
		expect(size.x).toBeCloseTo(2, 2);
		expect(size.y).toBeCloseTo(1, 2);
		expect(size.z).toBeCloseTo(1, 2);
		expect((geo!.attributes['position'].array as Float32Array).every(Number.isFinite)).toBe(true);

		destroy();
	});

	it('extrudes a sharp un-beveled box when radius is 0 or negative', () => {
		@Component({
			template: `
				<ngt-mesh #mesh>
					<ngts-rounded-box-geometry [options]="options()" />
					<ngt-mesh-basic-material />
				</ngt-mesh>
			`,
			imports: [NgtsRoundedBoxGeometry],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SharpBoxScene {
			options = signal<Partial<NgtsRoundedBoxGeometryOptions>>({
				width: 3,
				height: 2,
				depth: 4,
				radius: 0,
			});
			meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(SharpBoxScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const mesh = sceneGraphComponentRef.instance.meshRef().nativeElement;
		const zeroGeo = mesh.geometry as THREE.ExtrudeGeometry;
		zeroGeo.computeBoundingBox();
		const size = zeroGeo.boundingBox!.getSize(new THREE.Vector3());
		const center = zeroGeo.boundingBox!.getCenter(new THREE.Vector3());

		expect(size.x).toBeCloseTo(3, 4);
		expect(size.y).toBeCloseTo(2, 4);
		expect(size.z).toBeCloseTo(4, 4);
		expect(center.length()).toBeCloseTo(0, 4);
		expect((zeroGeo.attributes['position'].array as Float32Array).every(Number.isFinite)).toBe(true);

		// negative radius also clamps safely to sharp un-beveled box
		sceneGraphComponentRef.instance.options.set({ width: 3, height: 2, depth: 4, radius: -0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const negGeo = mesh.geometry as THREE.ExtrudeGeometry;
		negGeo.computeBoundingBox();
		const negSize = negGeo.boundingBox!.getSize(new THREE.Vector3());
		expect(negSize.x).toBeCloseTo(3, 4);
		expect(negSize.y).toBeCloseTo(2, 4);
		expect(negSize.z).toBeCloseTo(4, 4);

		destroy();
	});

	it('reactively updates bevelSegments, steps, and creaseAngle', () => {
		@Component({
			template: `
				<ngt-mesh #mesh>
					<ngts-rounded-box-geometry [options]="options()" />
					<ngt-mesh-basic-material />
				</ngt-mesh>
			`,
			imports: [NgtsRoundedBoxGeometry],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class ReactiveScene {
			options = signal<Partial<NgtsRoundedBoxGeometryOptions>>({
				width: 1,
				height: 1,
				depth: 1,
				radius: 0.1,
				bevelSegments: 1,
				steps: 1,
				creaseAngle: 0.01,
			});
			meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(ReactiveScene);
		fixture.detectChanges();
		TestBed.flushEffects();

		const mesh = sceneGraphComponentRef.instance.meshRef().nativeElement;
		const initialGeo = mesh.geometry as THREE.ExtrudeGeometry;
		const initialVertexCount = initialGeo.attributes['position'].count;

		// updating bevelSegments increases geometry vertex count
		sceneGraphComponentRef.instance.options.update((o) => ({ ...o, bevelSegments: 6 }));
		fixture.detectChanges();
		TestBed.flushEffects();

		const moreBevelGeo = mesh.geometry as THREE.ExtrudeGeometry;
		expect(moreBevelGeo).not.toBe(initialGeo);
		expect(moreBevelGeo.attributes['position'].count).toBeGreaterThan(initialVertexCount);

		const bevelVertexCount = moreBevelGeo.attributes['position'].count;

		// updating steps increases geometry vertex count
		sceneGraphComponentRef.instance.options.update((o) => ({ ...o, steps: 4 }));
		fixture.detectChanges();
		TestBed.flushEffects();

		const moreStepsGeo = mesh.geometry as THREE.ExtrudeGeometry;
		expect(moreStepsGeo).not.toBe(moreBevelGeo);
		expect(moreStepsGeo.attributes['position'].count).toBeGreaterThan(bevelVertexCount);

		// updating creaseAngle recomputes normals reactively
		const sharpNormals = Array.from(moreStepsGeo.attributes['normal'].array as Float32Array);
		sceneGraphComponentRef.instance.options.update((o) => ({ ...o, creaseAngle: Math.PI }));
		fixture.detectChanges();
		TestBed.flushEffects();

		const smoothNormals = Array.from(
			(mesh.geometry as THREE.ExtrudeGeometry).attributes['normal'].array as Float32Array,
		);
		expect(smoothNormals).not.toEqual(sharpNormals);

		destroy();
	});

	it('invalidates the store in demand mode when creaseAngle changes', () => {
		@Component({
			template: `
				<ngt-mesh>
					<ngts-rounded-box-geometry [options]="options()" />
					<ngt-mesh-basic-material />
				</ngt-mesh>
			`,
			imports: [NgtsRoundedBoxGeometry],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DemandCreaseScene {
			options = signal<Partial<NgtsRoundedBoxGeometryOptions>>({ creaseAngle: 0.2 });

			constructor() {
				extend({ Mesh: THREE.Mesh, MeshBasicMaterial: THREE.MeshBasicMaterial });
			}
		}

		const { fixture, store, sceneGraphComponentRef, destroy } = NgtTestBed.create(DemandCreaseScene);
		store.snapshot.setFrameloop('demand');
		fixture.detectChanges();
		TestBed.flushEffects();

		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
		invalidateSpy.mockClear();

		sceneGraphComponentRef.instance.options.set({ creaseAngle: 1.2 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		destroy();
	});
});
