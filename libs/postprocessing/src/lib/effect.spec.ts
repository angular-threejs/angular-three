import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { getInstanceState } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import { BlendFunction, BloomEffectOptions, BrightnessContrastEffect, EffectPass } from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpEffect } from './effect';
import { NgtpEffectComposer } from './effect-composer';
import { NgtpBloom } from './effects/bloom';
import { NgtpBrightnessContrast } from './effects/brightness-contrast';
import { NgtpNoise } from './effects/noise';
import { createPostprocessingTestBed } from './test-utils';

describe('effect blend mode', () => {
	afterEach(() => vi.restoreAllMocks());

	it('preserves constructor defaults when blend inputs are undefined', () => {
		const defaults = new BrightnessContrastEffect().blendMode;
		const { sceneGraphComponentRef } = NgtTestBed.create(NgtpBrightnessContrast);
		const effect = sceneGraphComponentRef.instance.effectRef()?.nativeElement;

		expect(effect).toBeDefined();
		if (!effect) throw new Error('Expected BrightnessContrastEffect instance');
		expect(effect.blendMode.blendFunction).toBe(defaults.blendFunction);
		expect(effect.blendMode.opacity.value).toBe(defaults.opacity.value);
	});

	it('updates a live noise blend mode and options in place and recompiles its effect pass', () => {
		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(NgtpNoise, {
			sceneGraphInputs: {
				blendFunction: BlendFunction.OVERLAY,
				opacity: 0.17,
				options: { premultiply: false },
			},
		});
		const hostEffect = sceneGraphComponentRef.injector.get(NgtpEffect);
		const effect = sceneGraphComponentRef.instance.effectRef()?.nativeElement;
		expect(effect).toBeDefined();
		if (!effect) throw new Error('Expected NoiseEffect instance');

		const pass = new EffectPass(store.snapshot.camera, effect);
		pass.recompile();
		const recompile = vi.spyOn(pass, 'recompile');

		expect(hostEffect.blendFunction()).toBe(BlendFunction.OVERLAY);
		expect(hostEffect.opacity()).toBe(0.17);
		expect(
			getInstanceState(effect)
				?.nonObjects()
				.map((node) => node.__ngt_renderer__?.[2]),
		).toEqual([BlendFunction.OVERLAY, 0.17]);
		expect(effect.blendMode.blendFunction).toBe(BlendFunction.OVERLAY);
		expect(effect.blendMode.opacity.value).toBe(0.17);

		sceneGraphComponentRef.setInput('blendFunction', BlendFunction.MULTIPLY);
		sceneGraphComponentRef.setInput('opacity', 0.4);
		fixture.detectChanges();

		expect(sceneGraphComponentRef.instance.effectRef()?.nativeElement).toBe(effect);
		expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);
		expect(effect.blendMode.opacity.value).toBe(0.4);
		expect(recompile).toHaveBeenCalled();

		recompile.mockClear();
		sceneGraphComponentRef.setInput('options', { premultiply: true });
		fixture.detectChanges();

		const updated = sceneGraphComponentRef.instance.effectRef()?.nativeElement;
		expect(updated).toBe(effect);
		expect(effect.premultiply).toBe(true);
		expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);
		expect(effect.blendMode.opacity.value).toBe(0.4);
		expect(recompile).toHaveBeenCalled();
	});

	it('replaces a bloom effect on structural mipmapBlur change while preserving blendFunction, opacity, and nonObjects', () => {
		@Component({
			template: `
				<ngtp-bloom [blendFunction]="blendFunction()" [opacity]="opacity()" [options]="options()" />
			`,
			imports: [NgtpBloom],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			blendFunction = signal(BlendFunction.SCREEN);
			opacity = signal(0.65);
			options = signal<Omit<BloomEffectOptions, 'blendFunction'>>({ mipmapBlur: false });
			bloom = viewChild.required(NgtpBloom);
		}

		const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);
		const host = sceneGraphComponentRef.instance;
		const initial = host.bloom().effectRef()?.nativeElement;
		expect(initial).toBeDefined();
		if (!initial) throw new Error('Expected BloomEffect instance');

		expect(initial.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
		expect(initial.blendMode.opacity.value).toBe(0.65);

		host.options.set({ mipmapBlur: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		const replacement = host.bloom().effectRef()?.nativeElement;
		expect(replacement).toBeDefined();
		expect(replacement).not.toBe(initial);
		expect(replacement?.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
		expect(replacement?.blendMode.opacity.value).toBe(0.65);
		expect(getInstanceState(store.snapshot.scene)?.nonObjects()).toContain(replacement);
		expect(getInstanceState(store.snapshot.scene)?.nonObjects()).not.toContain(initial);
	});
});

describe('NgtpEffect camera resolution', () => {
	afterEach(() => vi.restoreAllMocks());

	it('inherits custom camera from parent NgtpEffectComposer and falls back to store camera when cleared', () => {
		const customCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);

		@Component({
			template: `
				<ngtp-effect-composer [options]="{ camera: camera() }">
					<ngtp-noise #noise />
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpNoise],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			camera = signal<THREE.Camera | undefined>(customCamera);
			noiseEffect = viewChild.required('noise', { read: NgtpEffect });
		}

		const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		expect(host.noiseEffect().camera()).toBe(customCamera);

		host.camera.set(undefined);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(host.noiseEffect().camera()).toBe(store.snapshot.camera);
	});

	it('falls back to store.camera() when mounted outside NgtpEffectComposer', () => {
		const { sceneGraphComponentRef, store } = createPostprocessingTestBed(NgtpNoise);
		const hostEffect = sceneGraphComponentRef.injector.get(NgtpEffect);

		expect(hostEffect.camera()).toBe(store.snapshot.camera);
	});
});
