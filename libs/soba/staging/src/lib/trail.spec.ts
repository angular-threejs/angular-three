import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { extend } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { Group, Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsTrail, NgtsTrailOptions } from './trail';

vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/Trail.cjs.js'),
);

@Component({
	template: `
		<ngts-trail [target]="target()" [options]="options()" />
	`,
	imports: [NgtsTrail],
})
class ExplicitTargetScene {
	target = signal<ElementRef<THREE.Object3D | undefined> | THREE.Object3D | null | undefined>(undefined);
	options = signal<NgtsTrailOptions>({});
	trailComp = viewChild.required(NgtsTrail);
}

@Component({
	template: `
		<ngt-group #offsetGroup [position]="[10, 0, 0]">
			<ngts-trail [options]="options()">
				<ngt-mesh #projectedMesh />
			</ngts-trail>
		</ngt-group>
	`,
	imports: [NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class ProjectedChildScene {
	options = signal<NgtsTrailOptions>({});
	offsetGroupRef = viewChild.required<ElementRef<THREE.Group>>('offsetGroup');
	projectedMeshRef = viewChild.required<ElementRef<THREE.Mesh>>('projectedMesh');
	trailComp = viewChild.required(NgtsTrail);

	constructor() {
		extend({ Group, Mesh });
	}
}

@Component({
	template: `
		<ngt-group #parentGroup [position]="[5, 0, 0]">
			<ngt-mesh #targetMesh />
		</ngt-group>
		<ngts-trail [target]="targetMeshRef()" [options]="options()" />
	`,
	imports: [NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class ElementRefTargetScene {
	options = signal<NgtsTrailOptions>({});
	parentGroupRef = viewChild.required<ElementRef<THREE.Group>>('parentGroup');
	targetMeshRef = viewChild<ElementRef<THREE.Mesh>>('targetMesh');
	trailComp = viewChild.required(NgtsTrail);

	constructor() {
		extend({ Group, Mesh });
	}
}

@Component({
	template: `
		<ngts-trail [options]="options()">
			@if (showChild()) {
				<ngt-mesh #projectedMesh />
			}
		</ngts-trail>
	`,
	imports: [NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class ConditionalProjectedChildScene {
	showChild = signal(true);
	options = signal<NgtsTrailOptions>({ local: true });
	projectedMeshRef = viewChild<ElementRef<THREE.Mesh>>('projectedMesh');
	trailComp = viewChild.required(NgtsTrail);

	constructor() {
		extend({ Mesh });
	}
}

@Component({
	template: `
		<ngt-group #offsetGroup [position]="[10, 0, 0]">
			<ngt-mesh #targetMesh [position]="[1, 0, 0]" />
		</ngt-group>
		<ngts-trail [target]="targetMeshRef()" [options]="options()" />
	`,
	imports: [NgtsTrail],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class OffsetLocalSpaceScene {
	options = signal<NgtsTrailOptions>({ local: true });
	offsetGroupRef = viewChild.required<ElementRef<THREE.Group>>('offsetGroup');
	targetMeshRef = viewChild<ElementRef<THREE.Mesh>>('targetMesh');
	trailComp = viewChild.required(NgtsTrail);

	constructor() {
		extend({ Group, Mesh });
	}
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe(NgtsTrail.name, () => {
	it('renders no trail mesh in scene when target is unresolved and no child is projected', () => {
		const { scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const trailComp = instance.trailComp();

		expect(trailComp.trail()).toBeNull();
		// Only the anchor group is mounted in the scene; no Trail object exists.
		expect(scene.children.length).toBe(1);
		expect(scene.children[0]).toBe(trailComp.anchorRef()?.nativeElement);
	});

	it('works with explicit THREE.Object3D target and disposes previous trail on target replacement', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const targetA = new THREE.Mesh();
		const targetB = new THREE.Mesh();
		scene.add(targetA, targetB);

		instance.target.set(targetA);
		fixture.detectChanges();
		TestBed.flushEffects();

		const firstTrail = instance.trailComp().trail();
		expect(firstTrail).not.toBeNull();
		if (!firstTrail) throw new Error('Expected trail to be created');
		expect(firstTrail.trailParams.target).toBe(targetA);
		expect(firstTrail.parent).toBe(scene);

		const geoDispose = vi.spyOn(firstTrail.trailData.geometry, 'dispose');
		const matDispose = vi.spyOn(firstTrail.trailData.material as THREE.Material, 'dispose');

		instance.target.set(targetB);
		fixture.detectChanges();
		TestBed.flushEffects();

		const secondTrail = instance.trailComp().trail();
		expect(secondTrail).not.toBeNull();
		expect(secondTrail).not.toBe(firstTrail);
		expect(secondTrail?.trailParams.target).toBe(targetB);
		expect(secondTrail?.parent).toBe(scene);
		expect(firstTrail.parent).toBeNull();
		expect(geoDispose).toHaveBeenCalledTimes(1);
		expect(matDispose).toHaveBeenCalledTimes(1);
	});

	it('works with ElementRef<THREE.Object3D> target and mounts according to local option', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ElementRefTargetScene);
		const comp = getInstance<ElementRefTargetScene>(sceneGraphComponentRef);

		const trail = comp.trailComp().trail();
		expect(trail).not.toBeNull();
		expect(trail?.trailParams.target).toBe(comp.targetMeshRef()?.nativeElement);
		// local: false (default) mounts on scene to avoid double-transform under offset parentGroup
		expect(trail?.parent).toBe(scene);

		comp.options.set({ local: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(comp.trailComp().trail()).toBe(trail);
		expect(trail?.parent).toBe(comp.parentGroupRef().nativeElement);
	});

	it('auto-resolves a projected child mesh and mounts world-space trail on scene vs local on target.parent', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ProjectedChildScene);
		const comp = getInstance<ProjectedChildScene>(sceneGraphComponentRef);
		const trailComp = comp.trailComp();
		const projectedMesh = comp.projectedMeshRef().nativeElement;

		const trail = trailComp.trail();
		expect(trail).not.toBeNull();
		expect(trail?.trailParams.target).toBe(projectedMesh);
		// World-space trail mounts directly on scene, not inside offsetGroup / anchor
		expect(trail?.parent).toBe(scene);

		comp.options.set({ local: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(trail?.parent).toBe(projectedMesh.parent);
		expect(trail?.parent).toBe(trailComp.anchorRef()?.nativeElement);

		// Recreating trail under an offset group (switching back to world-space with custom geometry) still mounts on scene.
		const geo = new THREE.BoxGeometry();
		const mat = new THREE.MeshBasicMaterial();
		comp.options.set({ local: false, geometry: geo, material: mat });
		fixture.detectChanges();
		TestBed.flushEffects();

		const replacedTrail = trailComp.trail();
		expect(replacedTrail).not.toBeNull();
		expect(replacedTrail).not.toBe(trail);
		expect(replacedTrail?.parent).toBe(scene);

		geo.dispose();
		mat.dispose();
	});

	it('does not select its own Trail as target when a projected child is removed in local mode and recreates cleanly', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(ConditionalProjectedChildScene);
		const comp = getInstance<ConditionalProjectedChildScene>(sceneGraphComponentRef);
		const trailComp = comp.trailComp();

		const firstMesh = comp.projectedMeshRef()?.nativeElement;
		const firstTrail = trailComp.trail();
		expect(firstMesh).toBeDefined();
		expect(firstTrail).not.toBeNull();
		expect(firstTrail?.trailParams.target).toBe(firstMesh);
		expect(firstTrail?.parent).toBe(trailComp.anchorRef()?.nativeElement);

		comp.showChild.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(trailComp.resolvedTarget()).toBeUndefined();
		expect(trailComp.trail()).toBeNull();

		comp.showChild.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		const secondMesh = comp.projectedMeshRef()?.nativeElement;
		const secondTrail = trailComp.trail();
		expect(secondMesh).toBeDefined();
		expect(secondTrail).not.toBeNull();
		expect(secondTrail).not.toBe(firstTrail);
		expect(secondTrail?.trailParams.target).toBe(secondMesh);
		expect(secondTrail?.parent).toBe(trailComp.anchorRef()?.nativeElement);
	});

	it('initializes local-space points from local position and resets history on local/world switches and length changes', async () => {
		const { advance, fixture, sceneGraphComponentRef } = NgtTestBed.create(OffsetLocalSpaceScene);
		const comp = getInstance<OffsetLocalSpaceScene>(sceneGraphComponentRef);
		const trail = comp.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');

		const xValues = (points: Float32Array) => {
			const xs: number[] = [];
			for (let i = 0; i < points.length; i += 3) xs.push(points[i]);
			return xs;
		};

		// Parent is at x=10, target is at local x=1 -> local history must be 1 (not world 11)
		expect(xValues(trail.trailData.points).every((x) => x === 1)).toBe(true);

		await advance(1);
		expect(xValues(trail.trailData.points).every((x) => x === 1)).toBe(true);

		// Changing length while local: true must also stay in local space (x=1)
		comp.options.set({ local: true, length: 2 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(trail.trailData.points.length).toBe(60);
		expect(xValues(trail.trailData.points).every((x) => x === 1)).toBe(true);

		// Switching local: true -> false resets history into world space (x=11)
		comp.options.set({ local: false, length: 2 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(xValues(trail.trailData.points).every((x) => x === 11)).toBe(true);

		// Switching local: false -> true resets history back into local space (x=1)
		comp.options.set({ local: true, length: 2 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(xValues(trail.trailData.points).every((x) => x === 1)).toBe(true);
	});

	it('normalizes non-positive and fractional lengths safely without throwing or producing NaN', async () => {
		const { advance, fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		target.position.set(1, 2, 3);
		scene.add(target);

		instance.target.set(target);
		instance.options.set({ length: 0 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		expect(trail.visible).toBe(false);
		await expect(advance(2)).resolves.toBeUndefined();
		expect(Array.from(trail.trailData.points).some((v) => Number.isNaN(v))).toBe(false);

		instance.options.set({ length: -2 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(trail.visible).toBe(false);
		await expect(advance(2)).resolves.toBeUndefined();
		expect(Array.from(trail.trailData.points).some((v) => Number.isNaN(v))).toBe(false);

		instance.options.set({ length: 0.15 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(trail.visible).toBe(true);
		expect(trail.trailData.points.length).toBe(6);
		expect(trail.trailData.points.length % 3).toBe(0);
		await expect(advance(2)).resolves.toBeUndefined();
		expect(Array.from(trail.trailData.points).some((v) => Number.isNaN(v))).toBe(false);
	});

	it('preserves decay: 0, stride: 0, numeric black color: 0, and clamps interval: 0 to 1', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		instance.target.set(target);
		instance.options.set({
			decay: 0,
			stride: 0,
			color: 0,
			interval: 0,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		expect(trail.trailParams.decay).toBe(0);
		expect(trail.trailParams.stride).toBe(0);
		expect(trail.trailParams.interval).toBe(1);
		expect((trail.trailData.material as unknown as { color: THREE.Color }).color.getHex()).toBe(0);
	});

	it('calls updateSize when viewport size is positive, skips 0x0, and reacts to store size updates', () => {
		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(ExplicitTargetScene, {
			mockCanvasOptions: { width: 0, height: 0 },
		});
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		instance.target.set(target);
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		const resolution = (
			trail.trailData.material as unknown as { uniforms: { resolution: { value: THREE.Vector2 } } }
		).uniforms.resolution.value;
		// Initial 0x0 size is skipped, preserving MeshLineMaterial's initial (1, 1) resolution.
		expect(resolution.toArray()).toEqual([1, 1]);

		const updateSizeSpy = vi.spyOn(trail, 'updateSize');
		store.snapshot.setSize(800, 600);
		TestBed.flushEffects();

		expect(updateSizeSpy).toHaveBeenCalledWith(800, 600);
		expect(resolution.toArray()).toEqual([800, 600]);
	});

	it('invokes trail.update() during beforeRender when advancing frames', async () => {
		const { advance, fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		instance.target.set(target);
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		const updateSpy = vi.spyOn(trail, 'update');

		await advance(2);
		expect(updateSpy).toHaveBeenCalledTimes(2);
	});

	it('supports custom geometry/material InstancedMesh, preserves flags on instanceCount change, and never disposes user resources', () => {
		const { destroy, fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		const customGeometry = new THREE.BoxGeometry(1, 1, 1);
		const customMaterial = new THREE.MeshBasicMaterial({ color: '#ff0000' });
		const geoDispose = vi.spyOn(customGeometry, 'dispose');
		const matDispose = vi.spyOn(customMaterial, 'dispose');

		instance.target.set(target);
		instance.options.set({
			geometry: customGeometry,
			material: customMaterial,
			instanceCount: 5,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		expect(trail.trailData.isUsingCustomGeometry).toBe(true);
		expect(trail.trailData.mesh).toBeInstanceOf(THREE.InstancedMesh);
		const firstMesh = trail.trailData.mesh as THREE.InstancedMesh;
		expect(firstMesh.count).toBe(5);
		expect(firstMesh.frustumCulled).toBe(false);
		expect(firstMesh.instanceMatrix.usage).toBe(THREE.DynamicDrawUsage);

		// Changing instanceCount recreates the InstancedMesh inside rebuildTrail
		instance.options.set({
			geometry: customGeometry,
			material: customMaterial,
			instanceCount: 12,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.trailComp().trail()).toBe(trail);
		const secondMesh = trail.trailData.mesh as THREE.InstancedMesh;
		expect(secondMesh).not.toBe(firstMesh);
		expect(secondMesh.count).toBe(12);
		expect(secondMesh.frustumCulled).toBe(false);
		expect(secondMesh.instanceMatrix.usage).toBe(THREE.DynamicDrawUsage);

		const secondMeshDispose = vi.spyOn(secondMesh, 'dispose');
		destroy();

		expect(secondMeshDispose).toHaveBeenCalledTimes(1);
		expect(geoDispose).not.toHaveBeenCalled();
		expect(matDispose).not.toHaveBeenCalled();

		customGeometry.dispose();
		customMaterial.dispose();
	});

	it('preserves borrowed custom material color when color option is omitted and guards updateSize for non-Vector2 resolution uniforms', () => {
		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		const customGeometry = new THREE.BoxGeometry(1, 1, 1);
		const redMaterial = new THREE.MeshBasicMaterial({ color: '#ff0000' });

		instance.target.set(target);
		instance.options.set({
			geometry: customGeometry,
			material: redMaterial,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(redMaterial.color.getHexString()).toBe('ff0000');

		// Updating unrelated options must also preserve the custom material's color
		instance.options.set({
			geometry: customGeometry,
			material: redMaterial,
			width: 0.5,
			instanceCount: 8,
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(redMaterial.color.getHexString()).toBe('ff0000');

		// Custom ShaderMaterial with a numeric resolution uniform must not throw on creation or resize
		const shaderMaterial = new THREE.ShaderMaterial({
			uniforms: { resolution: { value: 1 } },
		});

		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: shaderMaterial,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
			store.snapshot.setSize(800, 600);
			TestBed.flushEffects();
		}).not.toThrow();

		expect(shaderMaterial.uniforms['resolution'].value).toBe(1);

		customGeometry.dispose();
		redMaterial.dispose();
		shaderMaterial.dispose();
	});

	it('guards updateSize against TypedArray resolution uniforms on custom ShaderMaterial', () => {
		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		const customGeometry = new THREE.BoxGeometry(1, 1, 1);
		const resolutionArray = new Float32Array([2, 2]);
		const shaderMaterial = new THREE.ShaderMaterial({
			uniforms: { resolution: { value: resolutionArray } },
		});

		instance.target.set(target);

		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: shaderMaterial,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
			store.snapshot.setSize(800, 600);
			TestBed.flushEffects();
		}).not.toThrow();

		expect(shaderMaterial.uniforms['resolution'].value).toBe(resolutionArray);
		expect(Array.from(resolutionArray)).toEqual([2, 2]);

		customGeometry.dispose();
		shaderMaterial.dispose();
	});

	it('never touches custom ShaderMaterial color property when color option is omitted', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		const customGeometry = new THREE.BoxGeometry(1, 1, 1);
		const vectorColor = new THREE.Vector3(0.25, 0.5, 0.75);
		const vectorColorMaterial = Object.assign(new THREE.ShaderMaterial(), { color: vectorColor });
		const numericColorMaterial = Object.assign(new THREE.ShaderMaterial(), { color: 0xff00ff });

		instance.target.set(target);

		// (a) Custom ShaderMaterial with a THREE.Vector3 color property retains its exact Vector3 untouched
		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: vectorColorMaterial,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		expect(vectorColorMaterial.color).toBe(vectorColor);
		expect(vectorColorMaterial.color.toArray()).toEqual([0.25, 0.5, 0.75]);

		// Rebuilding with unrelated options also leaves the Vector3 untouched
		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: vectorColorMaterial,
				width: 0.5,
				instanceCount: 8,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		expect(vectorColorMaterial.color).toBe(vectorColor);
		expect(vectorColorMaterial.color.toArray()).toEqual([0.25, 0.5, 0.75]);

		// (b) Custom ShaderMaterial with a numeric color property does not throw on creation or rebuild
		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: numericColorMaterial,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		expect(numericColorMaterial.color).toBe(0xff00ff);

		expect(() => {
			instance.options.set({
				geometry: customGeometry,
				material: numericColorMaterial,
				width: 0.4,
				instanceCount: 6,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		expect(numericColorMaterial.color).toBe(0xff00ff);

		customGeometry.dispose();
		vectorColorMaterial.dispose();
		numericColorMaterial.dispose();
	});

	it('disposes owned default MeshLineGeometry and MeshLineMaterial on destroy', () => {
		const { destroy, fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(ExplicitTargetScene);
		const instance = getInstance<ExplicitTargetScene>(sceneGraphComponentRef);
		const target = new THREE.Mesh();
		scene.add(target);

		instance.target.set(target);
		fixture.detectChanges();
		TestBed.flushEffects();

		const trail = instance.trailComp().trail();
		expect(trail).not.toBeNull();
		if (!trail) throw new Error('Expected trail to be created');
		expect(trail.trailData.isUsingCustomGeometry).toBe(false);
		const geoDispose = vi.spyOn(trail.trailData.geometry, 'dispose');
		const matDispose = vi.spyOn(trail.trailData.material as THREE.Material, 'dispose');

		destroy();

		expect(geoDispose).toHaveBeenCalledTimes(1);
		expect(matDispose).toHaveBeenCalledTimes(1);
		expect(scene.children).not.toContain(trail);
	});

	it('enforces the custom geometry/material discriminated union at the type level', () => {
		const geometry = new THREE.BoxGeometry();
		const material = new THREE.MeshBasicMaterial();

		const validDefault: NgtsTrailOptions = { width: 1 };
		const validCustom: NgtsTrailOptions = { geometry, material };
		// @ts-expect-error geometry requires material
		const invalidGeometryOnly: NgtsTrailOptions = { geometry };
		// @ts-expect-error material requires geometry
		const invalidMaterialOnly: NgtsTrailOptions = { material };

		expect(validDefault).toBeDefined();
		expect(validCustom).toBeDefined();
		expect(invalidGeometryOnly).toBeDefined();
		expect(invalidMaterialOnly).toBeDefined();

		geometry.dispose();
		material.dispose();
	});
});
