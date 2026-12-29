import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
	BlendFunction,
	BloomEffect,
	BloomEffectOptions,
	BrightnessContrastEffect,
	ChromaticAberrationEffect,
	ColorAverageEffect,
	ColorDepthEffect,
	DepthEffect,
	DotScreenEffect,
	EdgeDetectionMode,
	FXAAEffect,
	HueSaturationEffect,
	KernelSize,
	NoiseEffect,
	PredicationMode,
	Resolution,
	SMAAEffect,
	SMAAPreset,
	ScanlineEffect,
	SepiaEffect,
	TiltShiftEffect,
	ToneMappingEffect,
	ToneMappingMode,
	VignetteEffect,
	VignetteTechnique,
} from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpEffectComposer } from '../effect-composer';
import { createPostprocessingTestBed } from '../test-utils';
import { NgtpBloom } from './bloom';
import { BrightnessEffectOptions, NgtpBrightnessContrast } from './brightness-contrast';
import { ChromaticAberrationEffectOptions, NgtpChromaticAberration } from './chromatic-aberration';
import { ColorAverageEffectOptions, NgtpColorAverage } from './color-average';
import { ColorDepthEffectOptions, NgtpColorDepth } from './color-depth';
import { DepthEffectOptions, NgtpDepth } from './depth';
import { DotScreenEffectOptions, NgtpDotScreen } from './dot-screen';
import { FXAAEffectOptions, NgtpFXAA } from './fxaa';
import { HueSaturationEffectOptions, NgtpHueSaturation } from './hue-saturation';
import { NgtpNoise, NoiseEffectOptions } from './noise';
import { NgtpScanline, ScanlineEffectOptions } from './scanline';
import { NgtpSepia, SepiaEffectOptions } from './sepia';
import { NgtpSMAA, SMAAEffectOptions } from './smaa';
import { NgtpTiltShift, TiltShiftEffectOptions } from './tilt-shift';
import { NgtpToneMapping, ToneMappingEffectOptions } from './tone-mapping';
import { NgtpVignette, VignetteEffectOptions } from './vignette';

describe('Wave 3 core custom-element effects', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('NgtpBloom', () => {
		it('updates live props and ordered resolution in place, restores defaults on omission, replaces on mipmapBlur toggle, and disposes once', async () => {
			const defaults = new BloomEffect();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-bloom #bloom [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<BloomEffectOptions, 'blendFunction'>>({});
				bloom = viewChild.required<NgtpBloom>('bloom');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.bloom().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(BloomEffect);
			if (!effect) throw new Error('Expected BloomEffect instance');

			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);

			// live prop updates preserve identity
			host.options.set({
				intensity: 2.5,
				luminanceThreshold: 0.4,
				luminanceSmoothing: 0.2,
				radius: 0.65,
				levels: 5,
				kernelSize: KernelSize.SMALL,
				resolutionScale: 0.75,
				resolutionX: 320,
				resolutionY: 180,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effectRef()?.nativeElement).toBe(effect);
			expect(effect.intensity).toBe(2.5);
			expect(effect.luminanceMaterial.threshold).toBe(0.4);
			expect(effect.luminanceMaterial.smoothing).toBe(0.2);
			expect(effect.mipmapBlurPass.radius).toBe(0.65);
			expect(effect.mipmapBlurPass.levels).toBe(5);
			expect(effect.blurPass.kernelSize).toBe(KernelSize.SMALL);
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(320);
			expect(effect.resolution.preferredHeight).toBe(180);

			// changing resolutionScale preserves explicit resolutionX/resolutionY via ordered applyResolution
			host.options.set({
				intensity: 2.5,
				resolutionScale: 0.25,
				resolutionX: 320,
				resolutionY: 180,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effectRef()?.nativeElement).toBe(effect);
			expect(effect.resolution.scale).toBe(0.25);
			expect(effect.resolution.preferredWidth).toBe(320);
			expect(effect.resolution.preferredHeight).toBe(180);

			// toggling luminanceMaterial THRESHOLD define sets needsUpdate (bumps material.version)
			host.options.set({ luminanceThreshold: 0, luminanceSmoothing: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect('THRESHOLD' in effect.luminanceMaterial.defines).toBe(false);
			const versionWithoutThreshold = effect.luminanceMaterial.version;

			host.options.set({ luminanceThreshold: 0.5, luminanceSmoothing: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.bloom().effectRef()?.nativeElement).toBe(effect);
			expect('THRESHOLD' in effect.luminanceMaterial.defines).toBe(true);
			expect(effect.luminanceMaterial.version).toBeGreaterThan(versionWithoutThreshold);

			// omitting live keys restores native defaults and AUTO_SIZE resolution
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effectRef()?.nativeElement).toBe(effect);
			expect(effect.intensity).toBe(defaults.intensity);
			expect(effect.luminanceMaterial.threshold).toBe(defaults.luminanceMaterial.threshold);
			expect(effect.luminanceMaterial.smoothing).toBe(defaults.luminanceMaterial.smoothing);
			expect(effect.mipmapBlurPass.radius).toBe(defaults.mipmapBlurPass.radius);
			expect(effect.mipmapBlurPass.levels).toBe(defaults.mipmapBlurPass.levels);
			expect(effect.blurPass.kernelSize).toBe(defaults.blurPass.kernelSize);
			expect(effect.resolution.scale).toBe(0.5);
			expect(effect.resolution.preferredWidth).toBe(Resolution.AUTO_SIZE);
			expect(effect.resolution.preferredHeight).toBe(Resolution.AUTO_SIZE);

			// toggling structural mipmapBlur replaces BloomEffect and disposes the prior instance
			const firstDisposeSpy = vi.spyOn(effect, 'dispose');
			host.options.set({ mipmapBlur: true, intensity: 1.8 });
			fixture.detectChanges();
			TestBed.flushEffects();

			const replaced = host.bloom().effectRef()?.nativeElement;
			expect(replaced).toBeInstanceOf(BloomEffect);
			expect(replaced).not.toBe(effect);
			if (!replaced) throw new Error('Expected replaced BloomEffect instance');
			expect(replaced.intensity).toBe(1.8);
			await Promise.resolve();
			expect(firstDisposeSpy).toHaveBeenCalledTimes(1);

			// single disposal on destroy
			const replacedDisposeSpy = vi.spyOn(replaced, 'dispose');
			destroy();
			await Promise.resolve();
			expect(replacedDisposeSpy).toHaveBeenCalledTimes(1);
			defaults.dispose();
		});
	});

	describe('NgtpBrightnessContrast', () => {
		it('updates brightness and contrast in place and restores defaults when keys are omitted', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-brightness-contrast #bc [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBrightnessContrast],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<BrightnessEffectOptions, 'blendFunction'>>({});
				bc = viewChild.required<NgtpBrightnessContrast>('bc');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.bc().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(BrightnessContrastEffect);
			if (!effect) throw new Error('Expected BrightnessContrastEffect instance');

			expect(effect.brightness).toBe(0);
			expect(effect.contrast).toBe(0);

			host.options.set({ brightness: 0.35, contrast: -0.25 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bc().effectRef()?.nativeElement).toBe(effect);
			expect(effect.brightness).toBe(0.35);
			expect(effect.contrast).toBe(-0.25);

			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bc().effectRef()?.nativeElement).toBe(effect);
			expect(effect.brightness).toBe(0);
			expect(effect.contrast).toBe(0);

			destroy();
		});
	});

	describe('NgtpChromaticAberration', () => {
		it('coerces offset from tuple, scalar, and Vector2 and updates modulationOffset and radialModulation in place', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-chromatic-aberration #ca [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpChromaticAberration],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<ChromaticAberrationEffectOptions, 'blendFunction'>>({});
				ca = viewChild.required<NgtpChromaticAberration>('ca');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ca().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(ChromaticAberrationEffect);
			if (!effect) throw new Error('Expected ChromaticAberrationEffect instance');

			// tuple offset
			host.options.set({ offset: [0.002, 0.004], modulationOffset: 0.3, radialModulation: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset.x).toBeCloseTo(0.002, 6);
			expect(effect.offset.y).toBeCloseTo(0.004, 6);
			expect(effect.modulationOffset).toBe(0.3);
			expect(effect.radialModulation).toBe(true);
			expect(effect.defines.has('RADIAL_MODULATION')).toBe(true);

			// scalar offset
			host.options.set({ offset: 0.005, modulationOffset: 0.1, radialModulation: false });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset.x).toBeCloseTo(0.005, 6);
			expect(effect.offset.y).toBeCloseTo(0.005, 6);
			expect(effect.modulationOffset).toBe(0.1);
			expect(effect.radialModulation).toBe(false);
			expect(effect.defines.has('RADIAL_MODULATION')).toBe(false);

			// THREE.Vector2 offset preserves reference identity and subsequent tuple update does not mutate sharedVec
			const sharedVec = new THREE.Vector2(0.01, -0.02);
			host.options.set({ offset: sharedVec });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset).toBe(sharedVec);
			expect(effect.offset.x).toBeCloseTo(0.01, 6);
			expect(effect.offset.y).toBeCloseTo(-0.02, 6);

			host.options.set({ offset: [0.03, 0.04] });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset).not.toBe(sharedVec);
			expect(effect.offset.x).toBeCloseTo(0.03, 6);
			expect(effect.offset.y).toBeCloseTo(0.04, 6);
			expect(sharedVec.x).toBeCloseTo(0.01, 6);
			expect(sharedVec.y).toBeCloseTo(-0.02, 6);

			destroy();
		});
	});

	describe('NgtpColorAverage', () => {
		it('enforces single-writer precedence between hostDirective blendFunction/opacity and options.blendFunction without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-color-average
							#ca
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpColorAverage],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<ColorAverageEffectOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				ca = viewChild.required<NgtpColorAverage>('ca');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ca().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(ColorAverageEffect);
			if (!effect) throw new Error('Expected ColorAverageEffect instance');

			// default when both omitted
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.NORMAL);

			// legacy options.blendFunction fallback
			host.options.set({ blendFunction: BlendFunction.MULTIPLY });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);

			// explicit [blendFunction] takes precedence over options.blendFunction, and [opacity] updates
			host.blendFunction.set(BlendFunction.SCREEN);
			host.opacity.set(0.45);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(effect.blendMode.opacity.value).toBe(0.45);

			// clearing [blendFunction] falls back cleanly to options.blendFunction
			host.blendFunction.set(undefined);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);

			// clearing options.blendFunction restores BlendFunction.NORMAL
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ca().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.NORMAL);

			destroy();
		});
	});

	describe('NgtpColorDepth', () => {
		it('maps live bits to effect.bitDepth without reconstruction and restores default 16 when omitted', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-color-depth #cd [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpColorDepth],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<ColorDepthEffectOptions, 'blendFunction'>>({});
				cd = viewChild.required<NgtpColorDepth>('cd');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.cd().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(ColorDepthEffect);
			if (!effect) throw new Error('Expected ColorDepthEffect instance');

			expect(effect.bitDepth).toBe(16);

			host.options.set({ bits: 4 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.cd().effectRef()?.nativeElement).toBe(effect);
			expect(effect.bitDepth).toBe(4);
			expect(effect.uniforms.get('factor')?.value).toBeCloseTo(Math.pow(2, 4 / 3), 6);

			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.cd().effectRef()?.nativeElement).toBe(effect);
			expect(effect.bitDepth).toBe(16);
			expect(effect.uniforms.get('factor')?.value).toBeCloseTo(Math.pow(2, 16 / 3), 6);

			destroy();
		});
	});

	describe('NgtpDepth', () => {
		it('updates define-changing inverted option in place without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-depth #depth [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepth],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<DepthEffectOptions, 'blendFunction'>>({});
				depth = viewChild.required<NgtpDepth>('depth');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.depth().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(DepthEffect);
			if (!effect) throw new Error('Expected DepthEffect instance');

			expect(effect.inverted).toBe(false);
			expect(effect.defines.has('INVERTED')).toBe(false);

			host.options.set({ inverted: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.depth().effectRef()?.nativeElement).toBe(effect);
			expect(effect.inverted).toBe(true);
			expect(effect.defines.has('INVERTED')).toBe(true);

			host.options.set({ inverted: false });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.depth().effectRef()?.nativeElement).toBe(effect);
			expect(effect.inverted).toBe(false);
			expect(effect.defines.has('INVERTED')).toBe(false);

			destroy();
		});
	});

	describe('NgtpDotScreen', () => {
		it('updates angle and scale in place without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-dot-screen #dot [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDotScreen],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<DotScreenEffectOptions, 'blendFunction'>>({});
				dot = viewChild.required<NgtpDotScreen>('dot');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.dot().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(DotScreenEffect);
			if (!effect) throw new Error('Expected DotScreenEffect instance');

			host.options.set({ angle: Math.PI / 4, scale: 2.5 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dot().effectRef()?.nativeElement).toBe(effect);
			expect(effect.angle).toBeCloseTo(Math.PI / 4, 6);
			expect(effect.scale).toBe(2.5);

			// signed angle flip updates underlying sin/cos shader uniform
			const angleUniform = effect.uniforms.get('angle')?.value as THREE.Vector2;
			host.options.set({ angle: -Math.PI / 2, scale: 2.5 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(angleUniform.x).toBeCloseTo(-1, 6);

			host.options.set({ angle: Math.PI / 2, scale: 2.5 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.dot().effectRef()?.nativeElement).toBe(effect);
			expect(angleUniform.x).toBeCloseTo(1, 6);

			destroy();
		});
	});

	describe('NgtpFXAA', () => {
		it('updates define-changing threshold, subpixelQuality, and samples options without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-fxaa #fxaa [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpFXAA],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<FXAAEffectOptions, 'blendFunction'>>({});
				fxaa = viewChild.required<NgtpFXAA>('fxaa');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.fxaa().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(FXAAEffect);
			if (!effect) throw new Error('Expected FXAAEffect instance');

			host.options.set({
				minEdgeThreshold: 0.05,
				maxEdgeThreshold: 0.2,
				subpixelQuality: 0.85,
				samples: 16,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.fxaa().effectRef()?.nativeElement).toBe(effect);
			expect(effect.minEdgeThreshold).toBeCloseTo(0.05, 6);
			expect(effect.maxEdgeThreshold).toBeCloseTo(0.2, 6);
			expect(effect.subpixelQuality).toBeCloseTo(0.85, 6);
			expect(effect.samples).toBe(16);
			expect(Number(effect.defines.get('EDGE_THRESHOLD_MIN'))).toBeCloseTo(0.05, 6);
			expect(Number(effect.defines.get('EDGE_THRESHOLD_MAX'))).toBeCloseTo(0.2, 6);
			expect(Number(effect.defines.get('SUBPIXEL_QUALITY'))).toBeCloseTo(0.85, 6);
			expect(effect.defines.get('SAMPLES')).toBe('16');

			destroy();
		});
	});

	describe('NgtpHueSaturation', () => {
		it('updates hue and saturation in place without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-hue-saturation #hs [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpHueSaturation],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<HueSaturationEffectOptions, 'blendFunction'>>({});
				hs = viewChild.required<NgtpHueSaturation>('hs');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.hs().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(HueSaturationEffect);
			if (!effect) throw new Error('Expected HueSaturationEffect instance');

			host.options.set({ hue: 0.75, saturation: -0.4 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.hs().effectRef()?.nativeElement).toBe(effect);
			expect(effect.hue).toBeCloseTo(0.75, 6);
			expect(effect.saturation).toBeCloseTo(-0.4, 6);

			// signed hue flip updates underlying shader uniform even though Math.acos getter returns identical magnitude
			const hueUniform = effect.uniforms.get('hue')?.value as THREE.Vector3;
			host.options.set({ hue: -Math.PI / 2, saturation: -0.4 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(hueUniform.y).toBeGreaterThan(0);
			expect(hueUniform.z).toBeLessThan(0);

			host.options.set({ hue: Math.PI / 2, saturation: -0.4 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.hs().effectRef()?.nativeElement).toBe(effect);
			expect(hueUniform.y).toBeLessThan(0);
			expect(hueUniform.z).toBeGreaterThan(0);

			destroy();
		});
	});

	describe('NgtpNoise', () => {
		it('updates define-changing premultiply in place and preserves BlendFunction.COLOR_DODGE default', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-noise #noise [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpNoise],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<NoiseEffectOptions, 'blendFunction'>>({});
				noise = viewChild.required<NgtpNoise>('noise');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.noise().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(NoiseEffect);
			if (!effect) throw new Error('Expected NoiseEffect instance');

			expect(effect.blendMode.blendFunction).toBe(BlendFunction.COLOR_DODGE);
			expect(effect.premultiply).toBe(false);
			expect(effect.defines.has('PREMULTIPLY')).toBe(false);

			host.options.set({ premultiply: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.noise().effectRef()?.nativeElement).toBe(effect);
			expect(effect.premultiply).toBe(true);
			expect(effect.defines.has('PREMULTIPLY')).toBe(true);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.COLOR_DODGE);

			host.options.set({ premultiply: false });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.noise().effectRef()?.nativeElement).toBe(effect);
			expect(effect.premultiply).toBe(false);
			expect(effect.defines.has('PREMULTIPLY')).toBe(false);

			destroy();
		});
	});

	describe('NgtpScanline', () => {
		it('defaults density to 1.25 and BlendFunction.OVERLAY, and updates density and scrollSpeed define in place', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-scanline #scanline [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpScanline],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<ScanlineEffectOptions, 'blendFunction'>>({});
				scanline = viewChild.required<NgtpScanline>('scanline');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.scanline().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(ScanlineEffect);
			if (!effect) throw new Error('Expected ScanlineEffect instance');

			expect(effect.density).toBe(1.25);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.OVERLAY);
			expect(effect.defines.has('SCROLL')).toBe(false);

			host.options.set({ density: 2.5, scrollSpeed: 0.5 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.scanline().effectRef()?.nativeElement).toBe(effect);
			expect(effect.density).toBe(2.5);
			expect(effect.scrollSpeed).toBe(0.5);
			expect(effect.defines.has('SCROLL')).toBe(true);

			host.options.set({ density: 1.5, scrollSpeed: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.scanline().effectRef()?.nativeElement).toBe(effect);
			expect(effect.density).toBe(1.5);
			expect(effect.scrollSpeed).toBe(0);
			expect(effect.defines.has('SCROLL')).toBe(false);

			destroy();
		});
	});

	describe('NgtpSepia', () => {
		it('updates blendMode.opacity from options.intensity with [opacity] precedence (including 0) and restores 1 when both clear', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-sepia #sepia [options]="options()" [opacity]="opacity()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSepia],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<SepiaEffectOptions, 'blendFunction'>>({ intensity: 0.5 });
				opacity = signal<number | undefined>(undefined);
				sepia = viewChild.required<NgtpSepia>('sepia');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.sepia().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(SepiaEffect);
			if (!effect) throw new Error('Expected SepiaEffect instance');

			expect(effect.blendMode.opacity.value).toBe(0.5);

			// [opacity]="0" takes precedence over options.intensity
			host.opacity.set(0);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.sepia().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.opacity.value).toBe(0);

			// clearing [opacity] falls back cleanly to options.intensity
			host.opacity.set(undefined);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.sepia().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.opacity.value).toBe(0.5);

			// clearing both restores default 1
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.sepia().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.opacity.value).toBe(1);

			destroy();
		});
	});

	describe('NgtpSMAA', () => {
		it('updates edgeDetectionMode and predicationMode in place, avoids spurious applyPreset on default mount, and applies/resets preset cleanly', () => {
			const applyPresetSpy = vi.spyOn(SMAAEffect.prototype, 'applyPreset');

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-smaa #smaa [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSMAA],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<SMAAEffectOptions, 'blendFunction'>>({});
				smaa = viewChild.required<NgtpSMAA>('smaa');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.smaa().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(SMAAEffect);
			if (!effect) throw new Error('Expected SMAAEffect instance');

			// SMAAEffect constructor calls applyPreset once internally; NgtpSMAA effect should not call it again for default MEDIUM
			expect(applyPresetSpy).toHaveBeenCalledTimes(1);
			applyPresetSpy.mockClear();

			host.options.set({
				edgeDetectionMode: EdgeDetectionMode.LUMA,
				predicationMode: PredicationMode.DEPTH,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.smaa().effectRef()?.nativeElement).toBe(effect);
			expect(effect.edgeDetectionMaterial.edgeDetectionMode).toBe(EdgeDetectionMode.LUMA);
			expect(effect.edgeDetectionMaterial.predicationMode).toBe(PredicationMode.DEPTH);
			expect(applyPresetSpy).not.toHaveBeenCalled();

			// changing preset calls applyPreset without recreating SMAAEffect
			host.options.set({
				edgeDetectionMode: EdgeDetectionMode.LUMA,
				predicationMode: PredicationMode.DEPTH,
				preset: SMAAPreset.ULTRA,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.smaa().effectRef()?.nativeElement).toBe(effect);
			expect(applyPresetSpy).toHaveBeenCalledTimes(1);
			expect(applyPresetSpy).toHaveBeenCalledWith(SMAAPreset.ULTRA);

			// clearing preset resets back to SMAAPreset.MEDIUM
			applyPresetSpy.mockClear();
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.smaa().effectRef()?.nativeElement).toBe(effect);
			expect(applyPresetSpy).toHaveBeenCalledTimes(1);
			expect(applyPresetSpy).toHaveBeenCalledWith(SMAAPreset.MEDIUM);

			destroy();
		});
	});

	describe('NgtpTiltShift', () => {
		it('updates live scalar/kernelSize params and ordered resolution without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-tilt-shift #ts [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTiltShift],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<TiltShiftEffectOptions, 'blendFunction'>>({});
				ts = viewChild.required<NgtpTiltShift>('ts');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ts().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(TiltShiftEffect);
			if (!effect) throw new Error('Expected TiltShiftEffect instance');

			host.options.set({
				offset: 0.25,
				rotation: 0.5,
				focusArea: 0.6,
				feather: 0.3,
				kernelSize: KernelSize.LARGE,
				resolutionScale: 0.75,
				resolutionX: 400,
				resolutionY: 300,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ts().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset).toBe(0.25);
			expect(effect.rotation).toBeCloseTo(0.5, 6);
			expect(effect.focusArea).toBe(0.6);
			expect(effect.feather).toBe(0.3);
			expect(effect.blurPass.kernelSize).toBe(KernelSize.LARGE);
			expect(effect.resolution.scale).toBe(0.75);
			expect(effect.resolution.preferredWidth).toBe(400);
			expect(effect.resolution.preferredHeight).toBe(300);

			// changing resolutionScale preserves explicit resolutionX/resolutionY
			host.options.set({
				resolutionScale: 0.5,
				resolutionX: 400,
				resolutionY: 300,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ts().effectRef()?.nativeElement).toBe(effect);
			expect(effect.resolution.scale).toBe(0.5);
			expect(effect.resolution.preferredWidth).toBe(400);
			expect(effect.resolution.preferredHeight).toBe(300);

			// signed rotation flip updates underlying shader uniform
			const rotUniform = effect.uniforms.get('rotation')?.value as THREE.Vector2;
			host.options.set({ rotation: -Math.PI / 2 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(rotUniform.y).toBeCloseTo(-1, 6);

			host.options.set({ rotation: Math.PI / 2 });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.ts().effectRef()?.nativeElement).toBe(effect);
			expect(rotUniform.y).toBeCloseTo(1, 6);

			destroy();
		});
	});

	describe('NgtpToneMapping', () => {
		it('updates live params, normalizes adaptive/maxLuminance safely without switching AGX to REINHARD2, and never reconstructs', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-tone-mapping #tm [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpToneMapping],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<ToneMappingEffectOptions, 'blendFunction'>>({});
				tm = viewChild.required<NgtpToneMapping>('tm');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.tm().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(ToneMappingEffect);
			if (!effect) throw new Error('Expected ToneMappingEffect instance');

			expect(effect.mode).toBe(ToneMappingMode.AGX);

			// adaptive: true maps to REINHARD2_ADAPTIVE; maxLuminance normalizes to whitePoint
			host.options.set({
				adaptive: true,
				maxLuminance: 8,
				middleGrey: 0.45,
				averageLuminance: 1.5,
				resolution: 128,
				minLuminance: 0.05,
				adaptationRate: 2.5,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.tm().effectRef()?.nativeElement).toBe(effect);
			expect(effect.mode).toBe(ToneMappingMode.REINHARD2_ADAPTIVE);
			expect(effect.whitePoint).toBe(8);
			expect(effect.middleGrey).toBe(0.45);
			expect(effect.averageLuminance).toBe(1.5);
			expect(effect.resolution).toBe(128);
			expect(effect.adaptiveLuminanceMaterial.minLuminance).toBe(0.05);
			expect(effect.adaptiveLuminanceMaterial.adaptationRate).toBe(2.5);

			// adaptive: false restores default AGX (NOT REINHARD2!) and explicit whitePoint overrides
			host.options.set({ adaptive: false, whitePoint: 12 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.tm().effectRef()?.nativeElement).toBe(effect);
			expect(effect.mode).toBe(ToneMappingMode.AGX);
			expect(effect.whitePoint).toBe(12);

			// explicit mode works live
			host.options.set({ mode: ToneMappingMode.ACES_FILMIC });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.tm().effectRef()?.nativeElement).toBe(effect);
			expect(effect.mode).toBe(ToneMappingMode.ACES_FILMIC);

			destroy();
		});
	});

	describe('NgtpVignette', () => {
		it('updates offset, darkness, and define-changing technique/eskil in place without reconstruction', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-vignette #vignette [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<VignetteEffectOptions, 'blendFunction'>>({});
				vignette = viewChild.required<NgtpVignette>('vignette');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.vignette().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(VignetteEffect);
			if (!effect) throw new Error('Expected VignetteEffect instance');

			host.options.set({
				offset: 0.3,
				darkness: 0.75,
				technique: VignetteTechnique.ESKIL,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.vignette().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset).toBe(0.3);
			expect(effect.darkness).toBe(0.75);
			expect(effect.technique).toBe(VignetteTechnique.ESKIL);
			expect(effect.eskil).toBe(true);

			// switching from technique: ESKIL to eskil: true keeps VignetteTechnique.ESKIL
			host.options.set({ eskil: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.vignette().effectRef()?.nativeElement).toBe(effect);
			expect(effect.technique).toBe(VignetteTechnique.ESKIL);
			expect(effect.eskil).toBe(true);

			host.options.set({
				offset: 0.5,
				darkness: 0.5,
				eskil: false,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.vignette().effectRef()?.nativeElement).toBe(effect);
			expect(effect.offset).toBe(0.5);
			expect(effect.darkness).toBe(0.5);
			expect(effect.eskil).toBe(false);
			expect(effect.technique).toBe(VignetteTechnique.DEFAULT);

			destroy();
		});
	});
});
