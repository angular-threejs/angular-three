import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
	BlendFunction,
	DepthOfFieldEffect,
	Effect,
	EffectPass,
	GlitchEffect,
	GlitchMode,
	GodRaysEffect,
	GridEffect,
	KernelSize,
	LUT3DEffect,
	MaskFunction,
	NoiseTexture,
	OutlineEffect,
	PixelationEffect,
	Resolution,
	SSAOEffect,
	SelectiveBloomEffect,
	TextureEffect,
} from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpEffectComposer } from '../effect-composer';
import { createPostprocessingTestBed } from '../test-utils';
import { AutofocusOptions, NgtpAutofocus } from './autofocus';
import { DepthOfFieldOptions, NgtpDepthOfField } from './depth-of-field';
import { GlitchOptions, NgtpGlitch } from './glitch';
import { GodRaysOptions, NgtpGodRays } from './god-rays';
import { GridOptions, NgtpGrid } from './grid';
import { LUTOptions, NgtpLUT } from './lut';
import { NgtpOutline, NgtpOutlineOptions } from './outline';
import { NgtpPixelation, PixelationOptions } from './pixelation';
import { NgtpSelectiveBloom, SelectiveBloomOptions } from './selective-bloom';
import { NgtpSSAO, SSAOOptions } from './ssao';
import { NgtpTexture, TextureOptions } from './texture';

function getPassEffects(pass: EffectPass): readonly Effect[] {
	return (pass as unknown as { effects: readonly Effect[] }).effects;
}

function createLut3DTexture(): THREE.Data3DTexture {
	const size = 2;
	const data = new Uint8Array(size * size * size * 4);
	data.fill(255);
	const tex = new THREE.Data3DTexture(data, size, size, size);
	tex.needsUpdate = true;
	return tex;
}

function createPlainTexture(): THREE.DataTexture {
	const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
	tex.needsUpdate = true;
	return tex;
}

describe('Wave 3 primitive wrappers', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('NgtpLUT', () => {
		it('defers primitive mount until lut arrives, updates lut/interpolation/colorSpace/blend/opacity in place, and applies lut before tetrahedralInterpolation without warnings', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
			const lutA = createLut3DTexture();
			const lutB = createLut3DTexture();

			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-lut #lut [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLUT],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<LUTOptions>({ lut: undefined as unknown as THREE.Texture });
				composer = viewChild.required<NgtpEffectComposer>('composer');
				lut = viewChild.required<NgtpLUT>('lut');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const getMountedEffects = () =>
				host
					.composer()
					.effectComposer()
					.passes.filter((p): p is EffectPass => p instanceof EffectPass)
					.flatMap((p) => getPassEffects(p));

			// effect() is non-null without throwing, but <ngt-primitive> is NOT mounted into composer until lut resolves
			const effect = host.lut().effect();
			expect(effect).toBeInstanceOf(LUT3DEffect);
			expect(getMountedEffects()).not.toContain(effect);

			// clear any unrelated setup warnings (e.g. THREE.Clock deprecation) before asserting zero LUT warnings
			warnSpy.mockClear();

			// set lutA AND tetrahedralInterpolation simultaneously -> lut applies before tetrahedralInterpolation with zero warnings
			host.options.set({
				lut: lutA,
				tetrahedralInterpolation: true,
				inputColorSpace: THREE.LinearSRGBColorSpace,
				blendFunction: BlendFunction.ALPHA,
				opacity: 0.6,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.lut().effect()).toBe(effect);
			expect(getMountedEffects()).toContain(effect);
			expect(effect.lut).toBe(lutA);
			expect(effect.tetrahedralInterpolation).toBe(true);
			expect(effect.inputColorSpace).toBe(THREE.LinearSRGBColorSpace);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ALPHA);
			expect(effect.blendMode.opacity.value).toBe(0.6);
			expect(warnSpy).not.toHaveBeenCalled();

			// live swap lutA -> lutB and toggle tetrahedralInterpolation true -> false in place
			host.options.set({
				lut: lutB,
				tetrahedralInterpolation: false,
				inputColorSpace: THREE.SRGBColorSpace,
				blendFunction: BlendFunction.SRC,
				opacity: 0.9,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.lut().effect()).toBe(effect);
			expect(effect.lut).toBe(lutB);
			expect(effect.tetrahedralInterpolation).toBe(false);
			expect(effect.inputColorSpace).toBe(THREE.SRGBColorSpace);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SRC);
			expect(effect.blendMode.opacity.value).toBe(0.9);
			expect(warnSpy).not.toHaveBeenCalled();

			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
			lutA.dispose();
			lutB.dispose();
		});
	});

	describe('NgtpSSAO', () => {
		it('updates live params, clamped radius without needsUpdate thrash, coupled cutoffs, and resolutionScale fallback while preserving effect and renderTarget identity', () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ enableNormalPass: true, resolutionScale: 0.75 }">
						<ngtp-ssao #ssao [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSSAO],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<SSAOOptions>({});
				ssao = viewChild.required<NgtpSSAO>('ssao');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ssao().effect();
			expect(effect).toBeInstanceOf(SSAOEffect);
			if (!effect) throw new Error('Expected SSAOEffect instance');

			const initialRenderTarget = (effect as unknown as { renderTarget: THREE.WebGLRenderTarget }).renderTarget;
			expect(initialRenderTarget).toBeInstanceOf(THREE.WebGLRenderTarget);
			expect(effect.resolution.scale).toBe(0.75);

			// live prop updates including color, resolution override, and radius clamped to 1
			host.options.set({
				intensity: 2.2,
				luminanceInfluence: 0.5,
				depthAwareUpsampling: false,
				color: '#ff0000',
				opacity: 0.8,
				radius: 20,
				distanceThreshold: 0.6,
				distanceFalloff: 0.2,
				rangeThreshold: 0.3,
				rangeFalloff: 0.05,
				resolutionScale: 0.4,
				resolutionX: 320,
				resolutionY: 180,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ssao().effect()).toBe(effect);
			expect((effect as unknown as { renderTarget: THREE.WebGLRenderTarget }).renderTarget).toBe(
				initialRenderTarget,
			);
			expect(effect.intensity).toBe(2.2);
			expect(effect.luminanceInfluence).toBe(0.5);
			expect(effect.depthAwareUpsampling).toBe(false);
			expect(effect.color.getHex()).toBe(0xff0000);
			expect(effect.defines.has('COLORIZE')).toBe(true);
			expect(effect.blendMode.opacity.value).toBe(0.8);
			expect(effect.ssaoMaterial.radius).toBe(1);
			expect(effect.ssaoMaterial.distanceThreshold).toBeCloseTo(0.6, 5);
			expect(effect.ssaoMaterial.distanceFalloff).toBeCloseTo(0.2, 5);
			expect(effect.ssaoMaterial.proximityThreshold).toBeCloseTo(0.3, 5);
			expect(effect.ssaoMaterial.proximityFalloff).toBeCloseTo(0.05, 5);
			expect(effect.resolution.scale).toBe(0.4);
			expect(effect.resolution.preferredWidth).toBe(320);
			expect(effect.resolution.preferredHeight).toBe(180);

			// passing radius: 20 again with an unrelated SSAOEffect prop does not thrash ssaoMaterial.needsUpdate (version)
			const versionBefore = effect.ssaoMaterial.version;
			host.options.set({
				intensity: 1.5,
				luminanceInfluence: 0.5,
				depthAwareUpsampling: false,
				color: '#ff0000',
				opacity: 0.8,
				radius: 20,
				distanceThreshold: 0.6,
				distanceFalloff: 0.2,
				rangeThreshold: 0.3,
				rangeFalloff: 0.05,
				resolutionScale: 0.4,
				resolutionX: 320,
				resolutionY: 180,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ssao().effect()).toBe(effect);
			expect(effect.intensity).toBe(1.5);
			expect(effect.ssaoMaterial.radius).toBe(1);
			expect(effect.ssaoMaterial.version).toBe(versionBefore);

			// clear color to null (removes COLORIZE define), set world cutoffs, and omit resolutionScale to fall back to composer
			host.options.set({
				intensity: 1.5,
				radius: 20,
				color: null,
				worldDistanceThreshold: 50,
				worldProximityThreshold: 2,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ssao().effect()).toBe(effect);
			expect((effect as unknown as { renderTarget: THREE.WebGLRenderTarget }).renderTarget).toBe(
				initialRenderTarget,
			);
			expect(effect.color).toBeNull();
			expect(effect.defines.has('COLORIZE')).toBe(false);
			expect(effect.ssaoMaterial.worldDistanceThreshold).toBeCloseTo(50, 3);
			expect(effect.ssaoMaterial.worldProximityThreshold).toBeCloseTo(2, 3);
			// omitting resolutionScale falls back to effectComposer.resolutionScale() (0.75) and AUTO_SIZE
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(Resolution.AUTO_SIZE);
			expect(effect.resolution.preferredHeight).toBe(Resolution.AUTO_SIZE);

			// set color back with hex number and clear coupled cutoffs to restore defaults
			host.options.set({ color: 0x00ff00 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ssao().effect()).toBe(effect);
			expect((effect as unknown as { renderTarget: THREE.WebGLRenderTarget }).renderTarget).toBe(
				initialRenderTarget,
			);
			expect(effect.color.getHex()).toBe(0x00ff00);
			expect(effect.defines.has('COLORIZE')).toBe(true);
			expect(effect.ssaoMaterial.distanceThreshold).toBeCloseTo(1.0, 5);
			expect(effect.ssaoMaterial.distanceFalloff).toBeCloseTo(0.0, 5);
			expect(effect.ssaoMaterial.proximityThreshold).toBeCloseTo(0.5, 5);
			expect(effect.ssaoMaterial.proximityFalloff).toBeCloseTo(0.1, 5);

			// explicit normalDepthBuffer: null falls back to composer downSamplingPass when active
			host.options.set({ normalDepthBuffer: null });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.ssao().effect()).not.toBeNull();
			expect(host.ssao().effect()?.defines.has('NORMAL_DEPTH')).toBe(true);

			// single disposal on destroy
			const finalEffect = host.ssao().effect();
			expect(finalEffect).not.toBeNull();
			const disposeSpy = finalEffect ? vi.spyOn(finalEffect, 'dispose') : vi.fn();
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('returns null and logs console.error when normalPass and downSamplingPass are both disabled', () => {
			const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ enableNormalPass: false }">
						<ngtp-ssao #ssao />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSSAO],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				ssao = viewChild.required<NgtpSSAO>('ssao');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			expect(sceneGraphComponentRef.instance.ssao().effect()).toBeNull();
			expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('NormalPass'));
			destroy();
		});

		it('accepts explicit normalDepthBuffer without enableNormalPass and reconstructs cleanly when changed', () => {
			const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
			const ndbA = createPlainTexture();
			const ndbB = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ enableNormalPass: false }">
						<ngtp-ssao #ssao [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSSAO],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<SSAOOptions>({ normalDepthBuffer: ndbA });
				ssao = viewChild.required<NgtpSSAO>('ssao');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const first = host.ssao().effect();
			expect(first).toBeInstanceOf(SSAOEffect);
			if (!first) throw new Error('Expected SSAOEffect instance with custom normalDepthBuffer');
			expect(first.ssaoMaterial.uniforms['normalDepthBuffer']?.value).toBe(ndbA);
			expect(errorSpy).not.toHaveBeenCalled();

			const firstDisposeSpy = vi.spyOn(first, 'dispose');
			host.options.set({ normalDepthBuffer: ndbB });
			fixture.detectChanges();
			TestBed.flushEffects();

			const second = host.ssao().effect();
			expect(second).toBeInstanceOf(SSAOEffect);
			expect(second).not.toBe(first);
			if (!second) throw new Error('Expected reconstructed SSAOEffect instance');
			expect(second.ssaoMaterial.uniforms['normalDepthBuffer']?.value).toBe(ndbB);
			expect(firstDisposeSpy).toHaveBeenCalledTimes(1);

			const secondDisposeSpy = vi.spyOn(second, 'dispose');
			destroy();
			expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
			ndbA.dispose();
			ndbB.dispose();
		});
	});

	describe('NgtpGodRays', () => {
		it('defers creation until sun resolves, warns once when autoClear !== false, updates live options and resolution in place, and disposes once', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
			const sunA = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
			const sunB = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ autoClear: true }">
						<ngtp-god-rays #rays [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGodRays],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<GodRaysOptions>({ sun: undefined as unknown as THREE.Mesh });
				rays = viewChild.required<NgtpGodRays>('rays');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const getAutoClearWarnings = () =>
				warnSpy.mock.calls.filter(([msg]) => String(msg).includes('autoClear to be false'));

			expect(host.rays().effect()).toBeNull();
			expect(getAutoClearWarnings()).toHaveLength(1);

			host.options.set({
				sun: sunA,
				samples: 40,
				density: 0.9,
				decay: 0.92,
				weight: 0.5,
				exposure: 0.7,
				clampMax: 0.85,
				blur: false,
				kernelSize: KernelSize.MEDIUM,
				blendFunction: BlendFunction.ADD,
				opacity: 0.65,
				resolutionScale: 0.75,
				resolutionX: 256,
				resolutionY: 144,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const effect = host.rays().effect();
			expect(effect).toBeInstanceOf(GodRaysEffect);
			if (!effect) throw new Error('Expected GodRaysEffect instance');

			expect(effect.lightSource).toBe(sunA);
			expect(effect.godRaysMaterial.samples).toBe(40);
			expect(effect.godRaysMaterial.density).toBe(0.9);
			expect(effect.godRaysMaterial.decay).toBe(0.92);
			expect(effect.godRaysMaterial.weight).toBe(0.5);
			expect(effect.godRaysMaterial.exposure).toBe(0.7);
			expect(effect.godRaysMaterial.maxIntensity).toBe(0.85);
			expect(effect.blurPass.enabled).toBe(false);
			expect(effect.blurPass.kernelSize).toBe(KernelSize.MEDIUM);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);
			expect(effect.blendMode.opacity.value).toBe(0.65);
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(256);
			expect(effect.resolution.preferredHeight).toBe(144);

			// swap sunA -> sunB and update resolutionScale while preserving resolutionX/resolutionY
			host.options.set({
				sun: sunB,
				blur: true,
				kernelSize: KernelSize.LARGE,
				resolutionScale: 0.25,
				resolutionX: 256,
				resolutionY: 144,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.rays().effect()).toBe(effect);
			expect(effect.lightSource).toBe(sunB);
			expect(effect.blurPass.enabled).toBe(true);
			expect(effect.blurPass.kernelSize).toBe(KernelSize.LARGE);
			expect(effect.resolution.scale).toBe(0.25);
			expect(effect.resolution.preferredWidth).toBe(256);
			expect(effect.resolution.preferredHeight).toBe(144);
			expect(getAutoClearWarnings()).toHaveLength(1);

			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
			sunA.geometry.dispose();
			sunA.material.dispose();
			sunB.geometry.dispose();
			sunB.material.dispose();
		});
	});

	describe('NgtpGrid', () => {
		it('updates scale, lineWidth, blendFunction, and opacity in place, calls setSize + invalidate on size update, and disposes once', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-grid #grid [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGrid],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<GridOptions>({});
				grid = viewChild.required<NgtpGrid>('grid');
			}

			const { fixture, sceneGraphComponentRef, store, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.grid().effect();
			expect(effect).toBeInstanceOf(GridEffect);

			const setSizeSpy = vi.spyOn(effect, 'setSize');
			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');

			host.options.set({
				scale: 2.5,
				lineWidth: 0.4,
				blendFunction: BlendFunction.SCREEN,
				opacity: 0.55,
				size: { width: 320, height: 240 },
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.grid().effect()).toBe(effect);
			expect(effect.scale).toBe(2.5);
			expect(effect.lineWidth).toBe(0.4);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(effect.blendMode.opacity.value).toBe(0.55);
			expect(setSizeSpy).toHaveBeenCalledWith(320, 240);
			expect(invalidateSpy).toHaveBeenCalled();

			// clearing size restores composer viewport dimensions and calls invalidate()
			setSizeSpy.mockClear();
			invalidateSpy.mockClear();
			host.options.set({
				scale: 2.5,
				lineWidth: 0.4,
				blendFunction: BlendFunction.SCREEN,
				opacity: 0.55,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const { width, height } = store.snapshot.size;
			const dpr = store.snapshot.viewport.dpr;
			expect(host.grid().effect()).toBe(effect);
			expect(setSizeSpy).toHaveBeenCalledWith(width * dpr, height * dpr);
			expect(invalidateSpy).toHaveBeenCalled();

			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpPixelation', () => {
		it('defaults granularity to 5, updates live in place, restores 5 on undefined, and disposes once', () => {
			// PixelationEffect rounds odd granularity up to the next even integer (5 -> 6, default constructor -> 30)
			const expectedDefaultGranularity = new PixelationEffect(5).granularity;

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-pixelation #pix [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpPixelation],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Partial<PixelationOptions>>({});
				pix = viewChild.required<NgtpPixelation>('pix');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.pix().effect();
			expect(effect).toBeInstanceOf(PixelationEffect);

			expect(host.pix().options().granularity).toBe(5);
			expect(effect.granularity).toBe(expectedDefaultGranularity);
			expect(effect.granularity).not.toBe(30);

			host.options.set({ granularity: 14 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.pix().effect()).toBe(effect);
			expect(effect.granularity).toBe(14);

			host.options.set({ granularity: undefined });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.pix().effect()).toBe(effect);
			expect(effect.granularity).toBe(expectedDefaultGranularity);
			expect(effect.granularity).not.toBe(30);

			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpGlitch', () => {
		it('updates live options including chromaticAberrationOffset forms in place and recreates cleanly on dtSize and perturbationMap changes', () => {
			const customMap = createPlainTexture();
			const vecRef = new THREE.Vector2(0.03, -0.04);

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-glitch #glitch [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGlitch],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<GlitchOptions>({});
				glitch = viewChild.required<NgtpGlitch>('glitch');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const initialEffect = host.glitch().effect();
			expect(initialEffect).toBeInstanceOf(GlitchEffect);

			// Vector2 reference preserved when assigning from null
			host.options.set({
				delay: [0.5, 1.5],
				duration: [0.2, 0.4],
				strength: [0.1, 0.8],
				chromaticAberrationOffset: vecRef,
				columns: 0.1,
				ratio: 0.7,
				mode: GlitchMode.CONSTANT_MILD,
				active: true,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.glitch().effect()).toBe(initialEffect);
			expect(initialEffect.delay.toArray()).toEqual([0.5, 1.5]);
			expect(initialEffect.duration.toArray()).toEqual([0.2, 0.4]);
			expect(initialEffect.strength.toArray()).toEqual([0.1, 0.8]);
			expect(initialEffect.chromaticAberrationOffset).toBe(vecRef);
			expect(initialEffect.columns).toBe(0.1);
			expect(initialEffect.ratio).toBe(0.7);
			expect(initialEffect.mode).toBe(GlitchMode.CONSTANT_MILD);

			// replacing chromaticAberrationOffset vecA -> vecB changes reference to vecB without mutating vecA
			const vecRefB = new THREE.Vector2(0.05, 0.06);
			host.options.set({ chromaticAberrationOffset: vecRefB, active: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.glitch().effect()).toBe(initialEffect);
			expect(initialEffect.chromaticAberrationOffset).toBe(vecRefB);
			expect(vecRef.toArray()).toEqual([0.03, -0.04]);

			// null clears chromaticAberrationOffset and active: false switches to DISABLED
			host.options.set({ chromaticAberrationOffset: null, active: false });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.glitch().effect()).toBe(initialEffect);
			expect(initialEffect.chromaticAberrationOffset).toBeNull();
			expect(initialEffect.mode).toBe(GlitchMode.DISABLED);

			// tuple chromaticAberrationOffset coerced to Vector2
			host.options.set({ chromaticAberrationOffset: [0.01, 0.02], active: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.glitch().effect()).toBe(initialEffect);
			expect(initialEffect.chromaticAberrationOffset).toBeInstanceOf(THREE.Vector2);
			expect(initialEffect.chromaticAberrationOffset.toArray()).toEqual([0.01, 0.02]);

			// structural dtSize change recreates GlitchEffect and disposes prior instance once
			const firstDisposeSpy = vi.spyOn(initialEffect, 'dispose');
			host.options.set({ dtSize: 32 });
			fixture.detectChanges();
			TestBed.flushEffects();

			const secondEffect = host.glitch().effect();
			expect(secondEffect).not.toBe(initialEffect);
			expect(firstDisposeSpy).toHaveBeenCalledTimes(1);

			// structural perturbationMap change recreates GlitchEffect with custom map
			const secondDisposeSpy = vi.spyOn(secondEffect, 'dispose');
			host.options.set({ dtSize: 32, perturbationMap: customMap });
			fixture.detectChanges();
			TestBed.flushEffects();

			const thirdEffect = host.glitch().effect();
			expect(thirdEffect).not.toBe(secondEffect);
			expect(secondDisposeSpy).toHaveBeenCalledTimes(1);
			expect(thirdEffect.perturbationMap).toBe(customMap);

			// clearing perturbationMap back to undefined recreates with a fresh NoiseTexture
			const thirdDisposeSpy = vi.spyOn(thirdEffect, 'dispose');
			host.options.set({ dtSize: 32, perturbationMap: undefined });
			fixture.detectChanges();
			TestBed.flushEffects();

			const fourthEffect = host.glitch().effect();
			expect(fourthEffect).not.toBe(thirdEffect);
			expect(thirdDisposeSpy).toHaveBeenCalledTimes(1);
			expect(fourthEffect.perturbationMap).toBeInstanceOf(NoiseTexture);

			const fourthDisposeSpy = vi.spyOn(fourthEffect, 'dispose');
			destroy();
			expect(fourthDisposeSpy).toHaveBeenCalledTimes(1);
			customMap.dispose();
		});

		it('resamples initial breakPoint to respect initial delay and duration options', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-glitch #immediate [options]="{ delay: [0, 0], duration: [1, 1] }" />
						<ngtp-glitch #delayed [options]="{ delay: [60, 60], duration: [1, 1] }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGlitch],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				immediate = viewChild.required<NgtpGlitch>('immediate');
				delayed = viewChild.required<NgtpGlitch>('delayed');
			}

			const { sceneGraphComponentRef, store, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const immediateEffect = host.immediate().effect();
			const delayedEffect = host.delayed().effect();

			immediateEffect.update(store.snapshot.gl, null as unknown as THREE.WebGLRenderTarget, 0.1);
			expect(immediateEffect.active).toBe(true);

			delayedEffect.update(store.snapshot.gl, null as unknown as THREE.WebGLRenderTarget, 3.5);
			expect(delayedEffect.active).toBe(false);

			destroy();
		});
	});

	describe('NgtpOutline', () => {
		it('updates all live options, color coercions, patternTexture, and ordered resolution in place', () => {
			const mesh = new THREE.Mesh();
			const patternTex = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ autoClear: false }">
						<ngtp-outline #outline [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpOutline],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Partial<NgtpOutlineOptions>>({ selection: [mesh] });
				outline = viewChild.required<NgtpOutline>('outline');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.outline().effect();
			expect(effect).toBeInstanceOf(OutlineEffect);

			host.options.set({
				selection: [mesh],
				edgeStrength: 4.5,
				pulseSpeed: 1.25,
				patternScale: 2.5,
				visibleEdgeColor: '#00ff88',
				hiddenEdgeColor: 0x334455,
				blur: true,
				kernelSize: KernelSize.LARGE,
				xRay: false,
				multisampling: 4,
				patternTexture: patternTex,
				opacity: 0.7,
				blendFunction: BlendFunction.ALPHA,
				resolutionScale: 0.75,
				resolutionX: 512,
				resolutionY: 256,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.outline().effect()).toBe(effect);
			expect(effect.edgeStrength).toBe(4.5);
			expect(effect.pulseSpeed).toBe(1.25);
			expect(effect.patternScale).toBe(2.5);
			expect(effect.visibleEdgeColor.getHex()).toBe(0x00ff88);
			expect(effect.hiddenEdgeColor.getHex()).toBe(0x334455);
			expect(effect.blurPass.enabled).toBe(true);
			expect(effect.blurPass.kernelSize).toBe(KernelSize.LARGE);
			expect(effect.xRay).toBe(false);
			expect(effect.multisampling).toBe(4);
			expect(effect.patternTexture).toBe(patternTex);
			expect(effect.blendMode.opacity.value).toBe(0.7);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ALPHA);
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(512);
			expect(effect.resolution.preferredHeight).toBe(256);

			// changing resolutionScale preserves explicit resolutionX/resolutionY
			host.options.set({
				selection: [mesh],
				resolutionScale: 0.25,
				resolutionX: 512,
				resolutionY: 256,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.outline().effect()).toBe(effect);
			expect(effect.resolution.scale).toBe(0.25);
			expect(effect.resolution.preferredWidth).toBe(512);
			expect(effect.resolution.preferredHeight).toBe(256);

			destroy();
			patternTex.dispose();
		});
	});

	describe('NgtpSelectiveBloom', () => {
		it('updates all live bloom and selection options and ordered resolution in place without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-selective-bloom #bloom [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSelectiveBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Partial<SelectiveBloomOptions>>({});
				bloom = viewChild.required<NgtpSelectiveBloom>('bloom');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.bloom().effect();
			expect(effect).toBeInstanceOf(SelectiveBloomEffect);

			host.options.set({
				intensity: 2.8,
				luminanceThreshold: 0.3,
				luminanceSmoothing: 0.15,
				radius: 0.7,
				levels: 6,
				inverted: true,
				ignoreBackground: true,
				opacity: 0.85,
				blendFunction: BlendFunction.SCREEN,
				resolutionScale: 0.8,
				resolutionX: 300,
				resolutionY: 200,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effect()).toBe(effect);
			expect(effect.intensity).toBe(2.8);
			expect(effect.luminanceMaterial.threshold).toBe(0.3);
			expect(effect.luminanceMaterial.smoothing).toBe(0.15);
			expect(effect.mipmapBlurPass.radius).toBe(0.7);
			expect(effect.mipmapBlurPass.levels).toBe(6);
			expect(effect.inverted).toBe(true);
			expect(effect.ignoreBackground).toBe(true);
			expect(effect.blendMode.opacity.value).toBe(0.85);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(effect.resolution.scale).toBe(0.8);
			expect(effect.resolution.preferredWidth).toBe(300);
			expect(effect.resolution.preferredHeight).toBe(200);

			// changing resolutionScale preserves explicit resolutionX/resolutionY
			host.options.set({
				resolutionScale: 0.4,
				resolutionX: 300,
				resolutionY: 200,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effect()).toBe(effect);
			expect(effect.resolution.scale).toBe(0.4);
			expect(effect.resolution.preferredWidth).toBe(300);
			expect(effect.resolution.preferredHeight).toBe(200);

			destroy();
		});
	});

	describe('NgtpDepthOfField & NgtpAutofocus', () => {
		it('updates live DOF props and applies resolution to both dofEffect.resolution and blurPass.resolution on NgtpDepthOfField', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-depth-of-field #dof [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthOfField],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<DepthOfFieldOptions>({});
				dof = viewChild.required<NgtpDepthOfField>('dof');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.dof().effect();
			expect(effect).toBeInstanceOf(DepthOfFieldEffect);

			host.options.set({
				bokehScale: 4.5,
				focusDistance: 0.35,
				focusRange: 0.12,
				maskFunction: MaskFunction.MULTIPLY,
				opacity: 0.75,
				blendFunction: BlendFunction.ALPHA,
				resolutionScale: 0.75,
				resolutionX: 480,
				resolutionY: 270,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(effect);
			expect(effect.bokehScale).toBe(4.5);
			expect(effect.cocMaterial.focusDistance).toBe(0.35);
			expect(effect.cocMaterial.focusRange).toBe(0.12);
			expect(effect.defines.get('MASK_FUNCTION')).toBe(MaskFunction.MULTIPLY.toFixed(0));
			expect(effect.blendMode.opacity.value).toBe(0.75);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ALPHA);
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(480);
			expect(effect.resolution.preferredHeight).toBe(270);
			expect(effect.blurPass.resolution.scale).toBe(0.75);
			expect(effect.blurPass.resolution.preferredWidth).toBe(480);
			expect(effect.blurPass.resolution.preferredHeight).toBe(270);

			// worldFocusDistance / worldFocusRange / focalLength aliases and resolutionScale update preserving X/Y
			host.options.set({
				worldFocusDistance: 12,
				worldFocusRange: 4,
				resolutionScale: 0.25,
				resolutionX: 480,
				resolutionY: 270,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(effect);
			expect(effect.cocMaterial.focusDistance).toBe(12);
			expect(effect.cocMaterial.focusRange).toBe(4);
			expect(effect.resolution.scale).toBe(0.25);
			expect(effect.resolution.preferredWidth).toBe(480);
			expect(effect.resolution.preferredHeight).toBe(270);
			expect(effect.blurPass.resolution.scale).toBe(0.25);
			expect(effect.blurPass.resolution.preferredWidth).toBe(480);
			expect(effect.blurPass.resolution.preferredHeight).toBe(270);

			host.options.set({ focalLength: 0.08 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.dof().effect()).toBe(effect);
			expect(effect.cocMaterial.focusRange).toBe(0.08);
			expect(effect.resolution.preferredWidth).toBe(Resolution.AUTO_SIZE);
			expect(effect.blurPass.resolution.preferredWidth).toBe(Resolution.AUTO_SIZE);
			// omitting maskFunction restores MASK_FUNCTION define to MULTIPLY_RGB_SET_ALPHA
			expect(effect.defines.get('MASK_FUNCTION')).toBe(MaskFunction.MULTIPLY_RGB_SET_ALPHA.toFixed(0));

			// unrelated option updates must NOT trigger spurious EffectPass recompile via maskFunction
			const changeSpy = vi.fn();
			effect.addEventListener('change', changeSpy);
			host.options.set({ bokehScale: 2.5 });
			fixture.detectChanges();
			TestBed.flushEffects();
			host.options.set({ bokehScale: 3.5 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(changeSpy).not.toHaveBeenCalled();

			// focus restoration sequence: target active -> peer updates focusDistance to 10 -> explicit focusDistance 8 -> clear both restores default 3
			host.options.set({ target: [0, 0, -10] });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(effect.target?.toArray()).toEqual([0, 0, -10]);
			effect.cocMaterial.focusDistance = 10;

			host.options.set({ target: [0, 0, -10], focusDistance: 8 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(effect.target?.toArray()).toEqual([0, 0, -10]);
			expect(effect.cocMaterial.focusDistance).toBe(10);

			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(effect.target).toBeNull();
			expect(effect.cocMaterial.focusDistance).toBe(3);

			destroy();
		});

		it('updates live DOF props and both resolution objects in place on NgtpAutofocus', () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-autofocus #af [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<AutofocusOptions>({ manual: true });
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const dof = host.af().dofEffect();
			expect(dof).toBeInstanceOf(DepthOfFieldEffect);

			host.options.set({
				manual: true,
				bokehScale: 3.5,
				focusDistance: 0.4,
				focalLength: 0.05,
				opacity: 0.6,
				blendFunction: BlendFunction.SCREEN,
				resolutionScale: 0.6,
				resolutionX: 320,
				resolutionY: 240,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.af().dofEffect()).toBe(dof);
			expect(dof.bokehScale).toBe(3.5);
			expect(dof.cocMaterial.focusDistance).toBe(0.4);
			expect(dof.cocMaterial.focusRange).toBe(0.05);
			expect(dof.blendMode.opacity.value).toBe(0.6);
			expect(dof.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(dof.resolution.scale).toBe(0.6);
			expect(dof.resolution.preferredWidth).toBe(320);
			expect(dof.resolution.preferredHeight).toBe(240);
			expect(dof.blurPass.resolution.scale).toBe(0.6);
			expect(dof.blurPass.resolution.preferredWidth).toBe(320);
			expect(dof.blurPass.resolution.preferredHeight).toBe(240);

			// changing resolutionScale preserves X/Y on both main and blurPass resolutions and omitting focusDistance restores default 3
			host.options.set({
				manual: true,
				resolutionScale: 0.3,
				resolutionX: 320,
				resolutionY: 240,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.af().dofEffect()).toBe(dof);
			expect(dof.cocMaterial.focusDistance).toBe(3);
			expect(dof.resolution.scale).toBe(0.3);
			expect(dof.resolution.preferredWidth).toBe(320);
			expect(dof.resolution.preferredHeight).toBe(240);
			expect(dof.blurPass.resolution.scale).toBe(0.3);
			expect(dof.blurPass.resolution.preferredWidth).toBe(320);
			expect(dof.blurPass.resolution.preferredHeight).toBe(240);

			destroy();
		});
	});

	describe('NgtpTexture', () => {
		it('swaps texture and updates aspectCorrection, blendFunction, and opacity in place, and disposes once', () => {
			const texA = createPlainTexture();
			const texB = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-texture #tex [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTexture],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<TextureOptions>({ texture: texA });
				tex = viewChild.required<NgtpTexture>('tex');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.tex().effect();
			expect(effect).toBeInstanceOf(TextureEffect);
			if (!effect) throw new Error('Expected TextureEffect instance');

			expect(effect.texture).toBe(texA);

			host.options.set({
				texture: texB,
				aspectCorrection: true,
				blendFunction: BlendFunction.MULTIPLY,
				opacity: 0.4,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.tex().effect()).toBe(effect);
			expect(effect.texture).toBe(texB);
			expect(effect.aspectCorrection).toBe(true);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);
			expect(effect.blendMode.opacity.value).toBe(0.4);

			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
			texA.dispose();
			texB.dispose();
		});
	});
});
