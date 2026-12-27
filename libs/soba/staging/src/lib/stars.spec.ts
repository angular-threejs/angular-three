import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsStars, NgtsStarsOptions } from './stars';

vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/Stars.cjs.js'),
);

@Component({
	template: `
		<ngts-stars [options]="options()" />
	`,
	imports: [NgtsStars],
})
class SceneGraph {
	options = signal<NgtsStarsOptions>({});
	starsComp = viewChild.required(NgtsStars);
}

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

describe(NgtsStars.name, () => {
	it('renders Stars in scene with defaults and forwards ngt-points parameters', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ name: 'starfield', position: [1, 2, 3] });
		fixture.detectChanges();
		TestBed.flushEffects();

		const stars = instance.starsComp().stars();
		expect(scene.children).toContain(stars);
		expect(stars.name).toBe('starfield');
		expect(stars.position.toArray()).toEqual([1, 2, 3]);
		expect(stars.geometry.getAttribute('position').count).toBe(5000);
		expect(stars.speed).toBe(1);
		expect((stars.material as THREE.ShaderMaterial).uniforms['fade'].value).toBe(false);
	});

	it('preserves initial speed option instead of resetting to 1', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ count: 100, speed: 2.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const stars = instance.starsComp().stars();
		expect(stars.speed).toBe(2.5);
	});

	it('updates speed and fade in-place without recreating Stars or re-randomizing positions', () => {
		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ count: 50, speed: 1, fade: false });
		fixture.detectChanges();
		TestBed.flushEffects();

		const comp = instance.starsComp();
		const initialStars = comp.stars();
		const initialPositionAttr = initialStars.geometry.getAttribute('position');

		instance.options.set({ count: 50, speed: 3.5, fade: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		const updatedStars = comp.stars();
		expect(updatedStars).toBe(initialStars);
		expect(updatedStars.geometry.getAttribute('position')).toBe(initialPositionAttr);
		expect(updatedStars.speed).toBe(3.5);
		expect((updatedStars.material as THREE.ShaderMaterial).uniforms['fade'].value).toBe(true);
	});

	it('recreates Stars and disposes previous geometry and material when structural options change', () => {
		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ count: 50, radius: 50 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const comp = instance.starsComp();
		const firstStars = comp.stars();
		const firstGeoDispose = vi.spyOn(firstStars.geometry, 'dispose');
		const firstMatDispose = vi.spyOn(firstStars.material as THREE.Material, 'dispose');

		instance.options.set({ count: 120, radius: 80 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const secondStars = comp.stars();
		expect(secondStars).not.toBe(firstStars);
		expect(secondStars.geometry.getAttribute('position').count).toBe(120);
		expect(firstGeoDispose).toHaveBeenCalledTimes(1);
		expect(firstMatDispose).toHaveBeenCalledTimes(1);
		expect(scene.children).not.toContain(firstStars);
		expect(scene.children).toContain(secondStars);
	});

	it('advances time uniform according to speed on frame advance', () => {
		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ count: 50, speed: 2.5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const stars = instance.starsComp().stars();
		store.snapshot.advance(2000);

		expect((stars.material as THREE.ShaderMaterial).uniforms['time'].value).toBeCloseTo(5);
	});

	it('disposes active geometry and material on component destroy', () => {
		const { destroy, fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = getInstance<SceneGraph>(sceneGraphComponentRef);
		instance.options.set({ count: 50 });
		fixture.detectChanges();
		TestBed.flushEffects();

		const stars = instance.starsComp().stars();
		const geoDispose = vi.spyOn(stars.geometry, 'dispose');
		const matDispose = vi.spyOn(stars.material as THREE.Material, 'dispose');

		destroy();

		expect(geoDispose).toHaveBeenCalledTimes(1);
		expect(matDispose).toHaveBeenCalledTimes(1);
		expect(scene.children).not.toContain(stars);
	});
});
