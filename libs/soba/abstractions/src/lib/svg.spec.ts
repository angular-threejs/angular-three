import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtsSVGSource, svgResource } from 'angular-three-soba/loaders';
import { type NgtInstanceNode } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { SVGLoader, SVGResult } from 'three-stdlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NgtsSVG, type NgtsSVGOptions } from './svg';

const FILL_AND_STROKE_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect x="2" y="2" width="10" height="10" fill="#ff0000" stroke="#00ff00" stroke-width="2" /></svg>';

const MULTI_LAYER_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30"><rect x="0" y="0" width="10" height="10" fill="#ff0000" stroke="#00ff00" stroke-width="2" /><rect x="5" y="5" width="10" height="10" fill="#0000ff" stroke="#ffff00" stroke-width="2" /></svg>';

const CIRCLE_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#123456" /></svg>';

describe(NgtsSVG.name, () => {
	afterEach(() => {
		vi.restoreAllMocks();
		svgResource.clear();
	});

	it('renders planar ShapeGeometry fills and pointsToStroke strokes from inline { svg } with Y-flipped inner group and DoubleSide materials', async () => {
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync');

		@Component({
			template: `
				<ngts-svg [src]="src()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class InlineSvgScene {
			src = signal<NgtsSVGSource | SVGResult>({ svg: FILL_AND_STROKE_SVG });
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(InlineSvgScene);
		const instance = sceneGraphComponentRef.instance as unknown as InlineSvgScene;

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(instance.svg().meshes().length).toBe(2);
		});
		TestBed.flushEffects();

		expect(loadAsyncSpy).not.toHaveBeenCalled();

		const svgCmp = instance.svg();
		const outerGroup = svgCmp.groupRef().nativeElement;
		expect(outerGroup).toBeInstanceOf(THREE.Group);
		expect(outerGroup.children.length).toBe(1);

		const innerGroup = outerGroup.children[0] as THREE.Group;
		expect(innerGroup).toBeInstanceOf(THREE.Group);
		expect(innerGroup.scale.y).toBe(-1);
		expect(innerGroup.children.length).toBe(2);

		const [fillMesh, strokeMesh] = svgCmp.meshes();
		expect(fillMesh.geometry).toBeInstanceOf(THREE.ShapeGeometry);
		expect(strokeMesh.geometry).toBeInstanceOf(THREE.BufferGeometry);
		expect(strokeMesh.geometry).not.toBeInstanceOf(THREE.ShapeGeometry);

		const fillMat = fillMesh.material as THREE.MeshBasicMaterial;
		const strokeMat = strokeMesh.material as THREE.MeshBasicMaterial;
		expect(fillMat).toBeInstanceOf(THREE.MeshBasicMaterial);
		expect(strokeMat).toBeInstanceOf(THREE.MeshBasicMaterial);
		expect(fillMat.side).toBe(THREE.DoubleSide);
		expect(strokeMat.side).toBe(THREE.DoubleSide);

		// stroke color MUST come from style.stroke (#00ff00), distinct from fill (#ff0000)
		const expectedFill = new THREE.Color().setStyle('#ff0000', THREE.SRGBColorSpace);
		const expectedStroke = new THREE.Color().setStyle('#00ff00', THREE.SRGBColorSpace);
		expect(fillMat.color.equals(expectedFill)).toBe(true);
		expect(strokeMat.color.equals(expectedStroke)).toBe(true);
		expect(fillMat.color.equals(strokeMat.color)).toBe(false);

		destroy();
	});

	it('renders pre-parsed SVGResult synchronously without invoking SVGLoader.loadAsync or SVGLoader.parse', () => {
		const parsed = new SVGLoader().parse(FILL_AND_STROKE_SVG);
		const loadAsyncSpy = vi.spyOn(SVGLoader.prototype, 'loadAsync');
		const parseSpy = vi.spyOn(SVGLoader.prototype, 'parse');

		@Component({
			template: `
				<ngts-svg [src]="src" [options]="options()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class PreParsedScene {
			src = parsed;
			options = signal<Partial<NgtsSVGOptions>>({ position: [1, 2, 3] });
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(PreParsedScene);
		const instance = sceneGraphComponentRef.instance as unknown as PreParsedScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const initialMeshes = svgCmp.meshes();
		expect(initialMeshes.length).toBe(2);
		expect(svgCmp.groupRef().nativeElement.position.toArray()).toEqual([1, 2, 3]);
		expect(loadAsyncSpy).not.toHaveBeenCalled();
		expect(parseSpy).not.toHaveBeenCalled();

		// transform-only option updates must not rebuild meshes
		instance.options.set({ position: [4, 5, 6] });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(svgCmp.meshes()).toBe(initialMeshes);
		expect(svgCmp.groupRef().nativeElement.position.toArray()).toEqual([4, 5, 6]);

		destroy();
	});

	it('skips null geometries returned by SVGLoader.pointsToStroke without throwing', () => {
		const parsed = new SVGLoader().parse(MULTI_LAYER_SVG);
		const realPointsToStroke = SVGLoader.pointsToStroke.bind(SVGLoader);
		let strokeCall = 0;

		vi.spyOn(SVGLoader, 'pointsToStroke').mockImplementation((points, style, arcDivisions, minDistance) => {
			strokeCall++;
			if (strokeCall === 1) {
				return null as unknown as THREE.BufferGeometry;
			}
			return realPointsToStroke(points, style, arcDivisions, minDistance);
		});

		@Component({
			template: `
				<ngts-svg [src]="src" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class NullStrokeScene {
			src = parsed;
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(NullStrokeScene);
		const instance = sceneGraphComponentRef.instance as unknown as NullStrokeScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		// 2 fills + 1 non-null stroke = 3 meshes; first stroke was skipped cleanly
		const meshes = instance.svg().meshes();
		expect(strokeCall).toBe(2);
		expect(meshes.length).toBe(3);
		expect(meshes.map((m) => m.renderOrder)).toEqual([0, 1, 2]);

		destroy();
	});

	it('keeps outer #group mounted while an async URL src is pending and renders once resolved', async () => {
		const parsed = new SVGLoader().parse(FILL_AND_STROKE_SVG);
		let resolveLoad!: (value: SVGResult) => void;
		const pendingPromise = new Promise<SVGResult>((resolve) => {
			resolveLoad = resolve;
		});

		vi.spyOn(SVGLoader.prototype, 'loadAsync').mockReturnValue(pendingPromise);

		@Component({
			template: `
				<ngts-svg [src]="src()" (click)="clicks = clicks + 1" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class AsyncUrlScene {
			src = signal<NgtsSVGSource | SVGResult>('/assets/pending-logo.svg');
			clicks = 0;
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, fireEvent, destroy } = NgtTestBed.create(AsyncUrlScene);
		const instance = sceneGraphComponentRef.instance as unknown as AsyncUrlScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const outerGroup = svgCmp.groupRef().nativeElement;
		expect(outerGroup).toBeInstanceOf(THREE.Group);
		expect(svgCmp.meshes().length).toBe(0);

		resolveLoad(parsed);

		await vi.waitFor(() => {
			fixture.detectChanges();
			expect(svgCmp.meshes().length).toBe(2);
		});
		TestBed.flushEffects();

		// same outer group instance remains mounted
		expect(svgCmp.groupRef().nativeElement).toBe(outerGroup);

		await fireEvent(outerGroup as unknown as NgtInstanceNode, 'click');
		expect(instance.clicks).toBe(1);

		destroy();
	});

	it('applies renderOrder depth mode vs offset depth mode accurately', () => {
		const parsed = new SVGLoader().parse(MULTI_LAYER_SVG);

		@Component({
			template: `
				<ngts-svg [src]="src" [options]="options()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DepthModeScene {
			src = parsed;
			options = signal<Partial<NgtsSVGOptions>>({ depth: 'renderOrder' });
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DepthModeScene);
		const instance = sceneGraphComponentRef.instance as unknown as DepthModeScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const renderOrderMeshes = svgCmp.meshes();
		expect(renderOrderMeshes.length).toBe(4);
		expect(renderOrderMeshes.map((m) => m.renderOrder)).toEqual([0, 1, 2, 3]);
		expect(renderOrderMeshes.map((m) => m.position.z)).toEqual([0, 0, 0, 0]);
		for (const mesh of renderOrderMeshes) {
			const mat = mesh.material as THREE.MeshBasicMaterial;
			expect(mat.depthWrite).toBe(false);
			expect(mat.transparent).toBe(true);
		}

		instance.options.set({ depth: 'offset' });
		fixture.detectChanges();
		TestBed.flushEffects();

		const offsetMeshes = svgCmp.meshes();
		expect(offsetMeshes.length).toBe(4);
		expect(offsetMeshes.map((m) => m.renderOrder)).toEqual([0, 0, 0, 0]);
		offsetMeshes.forEach((mesh, index) => {
			const mat = mesh.material as THREE.MeshBasicMaterial;
			expect(mesh.position.z).toBeCloseTo(index * 0.001, 6);
			expect(mat.depthWrite).toBe(true);
			expect(mat.transparent).toBe(false);
		});

		destroy();
	});

	it('respects skipFills, skipStrokes, fillOpacity, strokeOpacity, and curveSegments', () => {
		const fillStrokeParsed = new SVGLoader().parse(FILL_AND_STROKE_SVG);
		const circleParsed = new SVGLoader().parse(CIRCLE_SVG);

		@Component({
			template: `
				<ngts-svg [src]="src()" [options]="options()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OptionsScene {
			src = signal<NgtsSVGSource | SVGResult>(fillStrokeParsed);
			options = signal<Partial<NgtsSVGOptions>>({
				fillOpacity: 0.4,
				strokeOpacity: 0.75,
			});
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(OptionsScene);
		const instance = sceneGraphComponentRef.instance as unknown as OptionsScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const [fillMesh, strokeMesh] = svgCmp.meshes();
		const fillMat = fillMesh.material as THREE.MeshBasicMaterial;
		const strokeMat = strokeMesh.material as THREE.MeshBasicMaterial;

		expect(fillMat.opacity).toBeCloseTo(0.4);
		expect(fillMat.transparent).toBe(true);
		expect(strokeMat.opacity).toBeCloseTo(0.75);
		expect(strokeMat.transparent).toBe(true);

		// skipFills leaves only stroke mesh
		instance.options.set({ skipFills: true });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(svgCmp.meshes().length).toBe(1);
		expect(svgCmp.meshes()[0].geometry).not.toBeInstanceOf(THREE.ShapeGeometry);

		// skipStrokes leaves only fill mesh
		instance.options.set({ skipStrokes: true });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(svgCmp.meshes().length).toBe(1);
		expect(svgCmp.meshes()[0].geometry).toBeInstanceOf(THREE.ShapeGeometry);

		// curveSegments affects tessellation density of curved ShapeGeometry
		instance.src.set(circleParsed);
		instance.options.set({ curveSegments: 4 });
		fixture.detectChanges();
		TestBed.flushEffects();
		const lowSegCount = svgCmp.meshes()[0].geometry.attributes['position'].count;

		instance.options.set({ curveSegments: 24 });
		fixture.detectChanges();
		TestBed.flushEffects();
		const highSegCount = svgCmp.meshes()[0].geometry.attributes['position'].count;

		expect(highSegCount).toBeGreaterThan(lowSegCount);

		destroy();
	});

	it('disposes internally created geometries and materials on src change, options change, and destroy without mutating or disposing caller materials', () => {
		const parsedA = new SVGLoader().parse(FILL_AND_STROKE_SVG);
		const parsedB = new SVGLoader().parse(MULTI_LAYER_SVG);

		const callerFillMat = new THREE.MeshStandardMaterial({
			color: '#abcdef',
			opacity: 0.9,
			transparent: true,
			side: THREE.FrontSide,
			depthWrite: true,
		});
		const callerStrokeMat = new THREE.MeshStandardMaterial({
			color: '#654321',
			opacity: 0.6,
			transparent: true,
			side: THREE.BackSide,
			depthWrite: true,
		});
		const callerFillDisposeSpy = vi.spyOn(callerFillMat, 'dispose');
		const callerStrokeDisposeSpy = vi.spyOn(callerStrokeMat, 'dispose');

		@Component({
			template: `
				<ngts-svg [src]="src()" [options]="options()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class DisposalScene {
			src = signal<NgtsSVGSource | SVGResult>(parsedA);
			options = signal<Partial<NgtsSVGOptions>>({});
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(DisposalScene);
		const instance = sceneGraphComponentRef.instance as unknown as DisposalScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const build1Meshes = svgCmp.meshes();
		const build1GeoSpies = build1Meshes.map((m) => vi.spyOn(m.geometry, 'dispose'));
		const build1MatSpies = build1Meshes.map((m) => vi.spyOn(m.material as THREE.Material, 'dispose'));

		// 1. options change disposes build 1 internal geometries & materials
		instance.options.set({ fillOpacity: 0.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		for (const spy of build1GeoSpies) expect(spy).toHaveBeenCalledTimes(1);
		for (const spy of build1MatSpies) expect(spy).toHaveBeenCalledTimes(1);

		const build2Meshes = svgCmp.meshes();
		const build2GeoSpies = build2Meshes.map((m) => vi.spyOn(m.geometry, 'dispose'));
		const build2MatSpies = build2Meshes.map((m) => vi.spyOn(m.material as THREE.Material, 'dispose'));

		// 2. src change disposes build 2 internal geometries & materials
		instance.src.set(parsedB);
		fixture.detectChanges();
		TestBed.flushEffects();

		for (const spy of build2GeoSpies) expect(spy).toHaveBeenCalledTimes(1);
		for (const spy of build2MatSpies) expect(spy).toHaveBeenCalledTimes(1);

		// 3. switch to caller-owned materials under renderOrder mode — must NEVER mutate or dispose them
		instance.options.set({
			depth: 'renderOrder',
			fillOpacity: 0.2,
			strokeOpacity: 0.3,
			fillMaterial: callerFillMat,
			strokeMaterial: callerStrokeMat,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		const callerBuildMeshes = svgCmp.meshes();
		expect(callerBuildMeshes.length).toBe(4);
		expect(callerBuildMeshes[0].material).toBe(callerFillMat);
		expect(callerBuildMeshes[1].material).toBe(callerStrokeMat);
		expect(callerBuildMeshes[2].material).toBe(callerFillMat);
		expect(callerBuildMeshes[3].material).toBe(callerStrokeMat);

		// verify caller materials were never mutated in-place
		expect(callerFillMat.depthWrite).toBe(true);
		expect(callerFillMat.opacity).toBe(0.9);
		expect(callerFillMat.side).toBe(THREE.FrontSide);
		expect(callerStrokeMat.depthWrite).toBe(true);
		expect(callerStrokeMat.opacity).toBe(0.6);
		expect(callerStrokeMat.side).toBe(THREE.BackSide);

		const callerBuildGeoSpies = callerBuildMeshes.map((m) => vi.spyOn(m.geometry, 'dispose'));

		// 4. destroy disposes remaining generated geometries, NEVER caller materials
		destroy();

		for (const spy of callerBuildGeoSpies) expect(spy).toHaveBeenCalledTimes(1);
		expect(callerFillDisposeSpy).not.toHaveBeenCalled();
		expect(callerStrokeDisposeSpy).not.toHaveBeenCalled();

		callerFillDisposeSpy.mockRestore();
		callerStrokeDisposeSpy.mockRestore();
		callerFillMat.dispose();
		callerStrokeMat.dispose();
	});

	it('combines general SVG opacity multiplicatively with fill-opacity and keeps mixed-opacity layers in the transparent renderOrder queue', () => {
		const opacitySvg = new SVGLoader().parse(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 30">' +
				'<rect x="0" y="0" width="10" height="10" fill="#ff0000" />' +
				'<rect x="5" y="5" width="10" height="10" opacity="0.5" fill="#00ff00" />' +
				'<rect x="10" y="10" width="10" height="10" opacity="0.5" fill-opacity="0.5" fill="#0000ff" />' +
				'</svg>',
		);

		@Component({
			template: `
				<ngts-svg [src]="src" [options]="options()" />
			`,
			imports: [NgtsSVG],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OpacityScene {
			src = opacitySvg;
			options = signal<Partial<NgtsSVGOptions>>({ depth: 'renderOrder' });
			svg = viewChild.required(NgtsSVG);
		}

		const { fixture, sceneGraphComponentRef, destroy } = NgtTestBed.create(OpacityScene);
		const instance = sceneGraphComponentRef.instance as unknown as OpacityScene;
		fixture.detectChanges();
		TestBed.flushEffects();

		const svgCmp = instance.svg();
		const renderOrderMeshes = svgCmp.meshes();
		expect(renderOrderMeshes.length).toBe(3);
		expect(renderOrderMeshes.map((m) => m.renderOrder)).toEqual([0, 1, 2]);

		const [opaqueMat, halfMat, quarterMat] = renderOrderMeshes.map((m) => m.material as THREE.MeshBasicMaterial);
		expect(opaqueMat.opacity).toBeCloseTo(1);
		expect(halfMat.opacity).toBeCloseTo(0.5);
		expect(quarterMat.opacity).toBeCloseTo(0.25);

		// in renderOrder mode, both opaque and translucent internal layers share the transparent queue
		expect(opaqueMat.transparent).toBe(true);
		expect(opaqueMat.depthWrite).toBe(false);
		expect(halfMat.transparent).toBe(true);
		expect(halfMat.depthWrite).toBe(false);
		expect(quarterMat.transparent).toBe(true);
		expect(quarterMat.depthWrite).toBe(false);

		// in offset mode, opaque layer stays non-transparent while translucent layers stay transparent
		instance.options.set({ depth: 'offset' });
		fixture.detectChanges();
		TestBed.flushEffects();

		const [offsetOpaqueMat, offsetHalfMat, offsetQuarterMat] = svgCmp
			.meshes()
			.map((m) => m.material as THREE.MeshBasicMaterial);
		expect(offsetOpaqueMat.opacity).toBeCloseTo(1);
		expect(offsetOpaqueMat.transparent).toBe(false);
		expect(offsetOpaqueMat.depthWrite).toBe(true);
		expect(offsetHalfMat.opacity).toBeCloseTo(0.5);
		expect(offsetHalfMat.transparent).toBe(true);
		expect(offsetHalfMat.depthWrite).toBe(true);
		expect(offsetQuarterMat.opacity).toBeCloseTo(0.25);
		expect(offsetQuarterMat.transparent).toBe(true);
		expect(offsetQuarterMat.depthWrite).toBe(true);

		destroy();
	});
});
