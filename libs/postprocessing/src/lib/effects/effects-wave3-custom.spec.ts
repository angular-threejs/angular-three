import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_CATALOGUE } from 'angular-three';
import {
	BlendFunction,
	BloomEffect,
	BrightnessContrastEffect,
	ChromaticAberrationEffect,
	ColorAverageEffect,
	ColorDepthEffect,
	DepthEffect,
	DotScreenEffect,
	FXAAEffect,
	HueSaturationEffect,
	NoiseEffect,
	SMAAEffect,
	ScanlineEffect,
	SepiaEffect,
	TiltShiftEffect,
	ToneMappingEffect,
	VignetteEffect,
} from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpEffectComposer } from '../effect-composer';
import { createPostprocessingTestBed } from '../test-utils';
import { ASCIIEffect, ASCIIEffectOptions, NgtpASCII } from './ascii';
import { NgtpBloom } from './bloom';
import { NgtpBrightnessContrast } from './brightness-contrast';
import { NgtpChromaticAberration } from './chromatic-aberration';
import { NgtpColorAverage } from './color-average';
import { NgtpColorDepth } from './color-depth';
import { NgtpDepth } from './depth';
import { NgtpDotScreen } from './dot-screen';
import { NgtpFXAA } from './fxaa';
import { NgtpHueSaturation } from './hue-saturation';
import { LensFlareEffect, LensFlareOptions, NgtpLensFlare } from './lens-flare';
import { NgtpNoise } from './noise';
import { NgtpRamp, RampEffect, RampEffectOptions, RampType } from './ramp';
import { NgtpScanline } from './scanline';
import { NgtpSepia } from './sepia';
import { NgtpSMAA } from './smaa';
import { NgtpTiltShift } from './tilt-shift';
import { NgtpTiltShift2, TiltShift2Effect, TiltShift2EffectOptions } from './tilt-shift-2';
import { NgtpToneMapping } from './tone-mapping';
import { NgtpVignette } from './vignette';
import { NgtpWater, WaterEffect, WaterEffectOptions } from './water';

function mockCanvas2DContext() {
	const ctx2d = {
		clearRect: vi.fn(),
		fillText: vi.fn(),
		font: '',
		textAlign: 'center',
		textBaseline: 'middle',
		fillStyle: '#fff',
	};
	const originalGetContext = HTMLCanvasElement.prototype.getContext;
	const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
		this: HTMLCanvasElement,
		contextId: string,
		options?: unknown,
	) {
		if (contextId === '2d') {
			return ctx2d as unknown as CanvasRenderingContext2D;
		}
		return originalGetContext.call(this, contextId as 'webgl2', options as WebGLContextAttributes);
	} as HTMLCanvasElement['getContext']);
	return { ctx2d, spy };
}

describe('Wave 3 custom shader effects and sideEffects hygiene', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('sideEffects: false hygiene', () => {
		it('registers none of the Wave 3 custom-element classes before mount and registers all of them inside constructors on mount', () => {
			const catalogueBefore = TestBed.inject(NGT_CATALOGUE);
			const expectedKeys = [
				'BloomEffect',
				'BrightnessContrastEffect',
				'ChromaticAberrationEffect',
				'ColorAverageEffect',
				'ColorDepthEffect',
				'DepthEffect',
				'DotScreenEffect',
				'FXAAEffect',
				'HueSaturationEffect',
				'NoiseEffect',
				'RampEffect',
				'ScanlineEffect',
				'SepiaEffect',
				'SMAAEffect',
				'TiltShiftEffect',
				'TiltShift2Effect',
				'ToneMappingEffect',
				'VignetteEffect',
				'WaterEffect',
			] as const;

			for (const key of expectedKeys) {
				expect(catalogueBefore[key]).toBeUndefined();
			}
			TestBed.resetTestingModule();

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-bloom />
						<ngtp-brightness-contrast />
						<ngtp-chromatic-aberration />
						<ngtp-color-average />
						<ngtp-color-depth />
						<ngtp-depth />
						<ngtp-dot-screen />
						<ngtp-fxaa />
						<ngtp-hue-saturation />
						<ngtp-noise />
						<ngtp-ramp />
						<ngtp-scanline />
						<ngtp-sepia />
						<ngtp-smaa />
						<ngtp-tilt-shift />
						<ngtp-tilt-shift2 />
						<ngtp-tone-mapping />
						<ngtp-vignette />
						<ngtp-water />
					</ngtp-effect-composer>
				`,
				imports: [
					NgtpEffectComposer,
					NgtpBloom,
					NgtpBrightnessContrast,
					NgtpChromaticAberration,
					NgtpColorAverage,
					NgtpColorDepth,
					NgtpDepth,
					NgtpDotScreen,
					NgtpFXAA,
					NgtpHueSaturation,
					NgtpNoise,
					NgtpRamp,
					NgtpScanline,
					NgtpSepia,
					NgtpSMAA,
					NgtpTiltShift,
					NgtpTiltShift2,
					NgtpToneMapping,
					NgtpVignette,
					NgtpWater,
				],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {}

			const { destroy } = createPostprocessingTestBed(HostScene);

			const catalogueAfter = TestBed.inject(NGT_CATALOGUE);
			expect(catalogueAfter['BloomEffect']).toBe(BloomEffect);
			expect(catalogueAfter['BrightnessContrastEffect']).toBe(BrightnessContrastEffect);
			expect(catalogueAfter['ChromaticAberrationEffect']).toBe(ChromaticAberrationEffect);
			expect(catalogueAfter['ColorAverageEffect']).toBe(ColorAverageEffect);
			expect(catalogueAfter['ColorDepthEffect']).toBe(ColorDepthEffect);
			expect(catalogueAfter['DepthEffect']).toBe(DepthEffect);
			expect(catalogueAfter['DotScreenEffect']).toBe(DotScreenEffect);
			expect(catalogueAfter['FXAAEffect']).toBe(FXAAEffect);
			expect(catalogueAfter['HueSaturationEffect']).toBe(HueSaturationEffect);
			expect(catalogueAfter['NoiseEffect']).toBe(NoiseEffect);
			expect(catalogueAfter['RampEffect']).toBe(RampEffect);
			expect(catalogueAfter['ScanlineEffect']).toBe(ScanlineEffect);
			expect(catalogueAfter['SepiaEffect']).toBe(SepiaEffect);
			expect(catalogueAfter['SMAAEffect']).toBe(SMAAEffect);
			expect(catalogueAfter['TiltShiftEffect']).toBe(TiltShiftEffect);
			expect(catalogueAfter['TiltShift2Effect']).toBe(TiltShift2Effect);
			expect(catalogueAfter['ToneMappingEffect']).toBe(ToneMappingEffect);
			expect(catalogueAfter['VignetteEffect']).toBe(VignetteEffect);
			expect(catalogueAfter['WaterEffect']).toBe(WaterEffect);

			destroy();
		});
	});

	describe('ASCIIEffect & NgtpASCII', () => {
		it('allocates CanvasTexture directly once in constructor, exposes all 6 accessors with no-op guards, and disposes cleanly without double-dispose', () => {
			const { spy: getContextSpy } = mockCanvas2DContext();
			const ascii = new ASCIIEffect();

			// constructor builds CanvasTexture directly once with no dummy Texture allocation
			const initialTex = ascii.uniforms.get('uCharacters')?.value;
			expect(initialTex).toBeInstanceOf(THREE.CanvasTexture);
			expect(getContextSpy.mock.calls.filter(([id]) => id === '2d')).toHaveLength(1);

			// cellSize, invert, color accessors
			ascii.cellSize = 24;
			expect(ascii.cellSize).toBe(24);
			expect(ascii.uniforms.get('uCellSize')?.value).toBe(24);

			ascii.invert = true;
			expect(ascii.invert).toBe(true);
			expect(ascii.uniforms.get('uInvert')?.value).toBe(true);

			const colorInstance = ascii.color;
			ascii.color = '#00ff00';
			expect(ascii.color).toBe(colorInstance);
			expect(ascii.color.getHex()).toBe(0x00ff00);

			ascii.color = 0x112233;
			expect(ascii.color.getHex()).toBe(0x112233);

			ascii.color = new THREE.Color(0x445566);
			expect(ascii.color.getHex()).toBe(0x445566);

			const createTexSpy = vi.spyOn(ascii, 'createCharactersTexture');

			// setting identical values is a no-op
			const currentCharacters = ascii.characters;
			const currentFont = ascii.font;
			const currentFontSize = ascii.fontSize;
			ascii.characters = currentCharacters;
			ascii.font = currentFont;
			ascii.fontSize = currentFontSize;
			expect(createTexSpy).not.toHaveBeenCalled();

			// characters setter updates uCharactersCount, creates new CanvasTexture, and disposes old once
			const firstTexDispose = vi.spyOn(initialTex as THREE.CanvasTexture, 'dispose');
			ascii.characters = ' .:-=+*#%@';
			const secondTex = ascii.uniforms.get('uCharacters')?.value;
			expect(ascii.characters).toBe(' .:-=+*#%@');
			expect(ascii.uniforms.get('uCharactersCount')?.value).toBe(10);
			expect(secondTex).toBeInstanceOf(THREE.CanvasTexture);
			expect(secondTex).not.toBe(initialTex);
			expect(firstTexDispose).toHaveBeenCalledTimes(1);

			// font setter rebuilds and disposes previous texture
			const secondTexDispose = vi.spyOn(secondTex as THREE.CanvasTexture, 'dispose');
			ascii.font = 'monospace';
			const thirdTex = ascii.uniforms.get('uCharacters')?.value;
			expect(ascii.font).toBe('monospace');
			expect(thirdTex).toBeInstanceOf(THREE.CanvasTexture);
			expect(thirdTex).not.toBe(secondTex);
			expect(secondTexDispose).toHaveBeenCalledTimes(1);

			// fontSize setter rebuilds and disposes previous texture
			const thirdTexDispose = vi.spyOn(thirdTex as THREE.CanvasTexture, 'dispose');
			ascii.fontSize = 32;
			const fourthTex = ascii.uniforms.get('uCharacters')?.value;
			expect(ascii.fontSize).toBe(32);
			expect(fourthTex).toBeInstanceOf(THREE.CanvasTexture);
			expect(fourthTex).not.toBe(thirdTex);
			expect(thirdTexDispose).toHaveBeenCalledTimes(1);

			// dispose() disposes owned CanvasTexture once and nulls uniform; calling twice is safe
			const fourthTexDispose = vi.spyOn(fourthTex as THREE.CanvasTexture, 'dispose');
			ascii.dispose();
			expect(fourthTexDispose).toHaveBeenCalledTimes(1);
			expect(ascii.uniforms.get('uCharacters')?.value).toBeNull();

			ascii.dispose();
			expect(fourthTexDispose).toHaveBeenCalledTimes(1);
		});

		it('updates NgtpASCII live options and blend/opacity single-writer precedence in place, recreates on structural changes, and disposes once', () => {
			mockCanvas2DContext();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-ascii
							#ascii
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpASCII],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<ASCIIEffectOptions>({
					cellSize: 16,
					color: '#ffffff',
					invert: false,
					blendFunction: BlendFunction.MULTIPLY,
					opacity: 0.7,
				});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				ascii = viewChild.required<NgtpASCII>('ascii');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const initialEffect = host.ascii().effect();

			expect(initialEffect).toBeInstanceOf(ASCIIEffect);
			expect(initialEffect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);
			expect(initialEffect.blendMode.opacity.value).toBe(0.7);

			// live updates + hostDirective precedence preserve effect identity
			host.options.set({
				cellSize: 10,
				color: '#00ff00',
				invert: true,
				blendFunction: BlendFunction.MULTIPLY,
				opacity: 0.7,
			});
			host.blendFunction.set(BlendFunction.SCREEN);
			host.opacity.set(0.25);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ascii().effect()).toBe(initialEffect);
			expect(initialEffect.cellSize).toBe(10);
			expect(initialEffect.color.getHex()).toBe(0x00ff00);
			expect(initialEffect.invert).toBe(true);
			expect(initialEffect.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(initialEffect.blendMode.opacity.value).toBe(0.25);

			// structural change (characters/font/fontSize) recreates ASCIIEffect and disposes old effect + CanvasTexture once
			const initialTex = initialEffect.uniforms.get('uCharacters')?.value as THREE.CanvasTexture;
			const effectDisposeSpy = vi.spyOn(initialEffect, 'dispose');
			const texDisposeSpy = vi.spyOn(initialTex, 'dispose');

			host.options.set({
				characters: ' .:#@',
				font: 'courier',
				fontSize: 40,
				cellSize: 12,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const replaced = host.ascii().effect();
			expect(replaced).not.toBe(initialEffect);
			expect(replaced.characters).toBe(' .:#@');
			expect(replaced.font).toBe('courier');
			expect(replaced.fontSize).toBe(40);
			expect(replaced.cellSize).toBe(12);
			expect(effectDisposeSpy).toHaveBeenCalledTimes(1);
			expect(texDisposeSpy).toHaveBeenCalledTimes(1);

			// single disposal on destroy
			const replacedDisposeSpy = vi.spyOn(replaced, 'dispose');
			destroy();
			expect(replacedDisposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('LensFlareEffect & NgtpLensFlare', () => {
		it('exposes all 18 non-time uniform getters and setters imperatively', () => {
			const dirtTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
			const effect = new LensFlareEffect();

			effect.enabled = false;
			expect(effect.enabled).toBe(false);

			effect.glareSize = 0.45;
			expect(effect.glareSize).toBe(0.45);

			effect.lensPosition = [0.2, -0.3];
			expect(effect.lensPosition.toArray()).toEqual([0.2, -0.3]);
			effect.lensPosition = 0.5;
			expect(effect.lensPosition.toArray()).toEqual([0.5, 0.5]);
			effect.lensPosition = new THREE.Vector2(-0.1, 0.4);
			expect(effect.lensPosition.toArray()).toEqual([-0.1, 0.4]);

			effect.screenRes = [1920, 1080];
			expect(effect.screenRes.toArray()).toEqual([1920, 1080]);
			effect.screenRes = 512;
			expect(effect.screenRes.toArray()).toEqual([512, 512]);
			effect.screenRes = new THREE.Vector2(800, 600);
			expect(effect.screenRes.toArray()).toEqual([800, 600]);

			effect.starPoints = 10;
			expect(effect.starPoints).toBe(10);

			effect.flareSize = 0.08;
			expect(effect.flareSize).toBe(0.08);

			effect.flareSpeed = 0.25;
			expect(effect.flareSpeed).toBe(0.25);

			effect.flareShape = 0.35;
			expect(effect.flareShape).toBe(0.35);

			effect.animated = false;
			expect(effect.animated).toBe(false);

			effect.anamorphic = true;
			expect(effect.anamorphic).toBe(true);

			effect.colorGain = '#ff8800';
			expect(effect.colorGain.getHex()).toBe(0xff8800);
			effect.colorGain = 0x123456;
			expect(effect.colorGain.getHex()).toBe(0x123456);
			effect.colorGain = new THREE.Color(10, 20, 30);
			expect(effect.colorGain.toArray()).toEqual([10, 20, 30]);

			effect.lensDirtTexture = dirtTex;
			expect(effect.lensDirtTexture).toBe(dirtTex);

			effect.haloScale = 0.9;
			expect(effect.haloScale).toBe(0.9);

			effect.secondaryGhosts = false;
			expect(effect.secondaryGhosts).toBe(false);

			effect.aditionalStreaks = false;
			expect(effect.aditionalStreaks).toBe(false);

			effect.ghostScale = 0.4;
			expect(effect.ghostScale).toBe(0.4);

			effect.starBurst = true;
			expect(effect.starBurst).toBe(true);

			effect.opacity = 0.3;
			expect(effect.opacity).toBe(0.3);

			effect.dispose();
			dirtTex.dispose();
		});

		it('updates NgtpLensFlare live options in place, restores defaults on omission, and does not clobber beforeRender opacity or setSize screenRes', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-lens-flare #lf [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensFlare],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Partial<LensFlareOptions>>({
					followMouse: true,
					smoothTime: 0.2,
				});
				lf = viewChild.required<NgtpLensFlare>('lf');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			vi.spyOn(store.snapshot.gl, 'render').mockImplementation(() => undefined);
			vi.spyOn(store.snapshot.gl, 'setRenderTarget').mockImplementation(() => undefined);
			vi.spyOn(store.snapshot.gl, 'clear').mockImplementation(() => undefined);

			const host = sceneGraphComponentRef.instance;
			const effect = host.lf().effect();
			expect(effect).toBeInstanceOf(LensFlareEffect);

			const initialScreenRes = effect.screenRes.clone();
			expect(initialScreenRes.x).toBeGreaterThan(0);
			expect(initialScreenRes.y).toBeGreaterThan(0);

			// run beforeRender to damp opacity toward 0 from initial 1
			await advance(2, 0.1);
			const dampedOpacity = effect.opacity;
			expect(dampedOpacity).toBeLessThan(1);

			// live option update preserves identity, updates uniforms, and does NOT clobber damped opacity or screenRes
			host.options.set({
				followMouse: true,
				smoothTime: 0.2,
				glareSize: 0.55,
				starPoints: 8,
				colorGain: '#00aaff',
				blendFunction: BlendFunction.ADD,
				opacity: 0.99,
				screenRes: [1, 1],
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.lf().effect()).toBe(effect);
			expect(effect.glareSize).toBe(0.55);
			expect(effect.starPoints).toBe(8);
			expect(effect.colorGain.getHex()).toBe(0x00aaff);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);
			expect(effect.opacity).toBe(dampedOpacity);
			expect(effect.screenRes.toArray()).toEqual(initialScreenRes.toArray());

			// omitting live keys restores defaults without reconstruction
			host.options.set({ followMouse: true, smoothTime: 0.2 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.lf().effect()).toBe(effect);
			expect(effect.glareSize).toBe(0.2);
			expect(effect.starPoints).toBe(6);

			destroy();
		});
	});

	describe('RampEffect & NgtpRamp', () => {
		it('exposes all 9 getters/setters and updates live parameters in place on NgtpRamp', () => {
			const direct = new RampEffect();
			direct.rampType = RampType.Radial;
			expect(direct.rampType).toBe(RampType.Radial);

			direct.rampStart = new THREE.Vector2(0.1, 0.2);
			expect(direct.rampStart).toEqual([0.1, 0.2]);
			direct.rampEnd = new THREE.Vector2(0.8, 0.9);
			expect(direct.rampEnd).toEqual([0.8, 0.9]);
			direct.startColor = new THREE.Vector4(0.1, 0.2, 0.3, 0.4);
			expect(direct.startColor).toEqual([0.1, 0.2, 0.3, 0.4]);
			direct.endColor = new THREE.Vector4(0.5, 0.6, 0.7, 0.8);
			expect(direct.endColor).toEqual([0.5, 0.6, 0.7, 0.8]);
			direct.rampBias = 0.25;
			expect(direct.rampBias).toBe(0.25);
			direct.rampGain = 0.75;
			expect(direct.rampGain).toBe(0.75);
			direct.rampMask = true;
			expect(direct.rampMask).toBe(true);
			direct.rampInvert = true;
			expect(direct.rampInvert).toBe(true);
			direct.dispose();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-ramp #ramp [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpRamp],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<RampEffectOptions, 'blendFunction'>>({});
				ramp = viewChild.required<NgtpRamp>('ramp');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ramp().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(RampEffect);
			if (!effect) throw new Error('Expected RampEffect instance');

			host.options.set({
				rampType: RampType.MirroredLinear,
				rampStart: [0.2, 0.3],
				rampEnd: [0.9, 0.8],
				startColor: [1, 0, 0, 1],
				endColor: [0, 0, 1, 1],
				rampBias: 0.3,
				rampGain: 0.7,
				rampMask: true,
				rampInvert: true,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ramp().effectRef()?.nativeElement).toBe(effect);
			expect(effect.rampType).toBe(RampType.MirroredLinear);
			expect(effect.rampStart).toEqual([0.2, 0.3]);
			expect(effect.rampEnd).toEqual([0.9, 0.8]);
			expect(effect.startColor).toEqual([1, 0, 0, 1]);
			expect(effect.endColor).toEqual([0, 0, 1, 1]);
			expect(effect.rampBias).toBe(0.3);
			expect(effect.rampGain).toBe(0.7);
			expect(effect.rampMask).toBe(true);
			expect(effect.rampInvert).toBe(true);

			destroy();
		});
	});

	describe('TiltShift2Effect & NgtpTiltShift2', () => {
		it('sets effect.name to TiltShift2Effect, exposes all 6 getters/setters, and updates live parameters in place', () => {
			const direct = new TiltShift2Effect();
			expect(direct.name).toBe('TiltShift2Effect');

			direct.blur = 0.4;
			expect(direct.blur).toBe(0.4);
			direct.taper = 0.8;
			expect(direct.taper).toBe(0.8);
			direct.start = new THREE.Vector2(0.1, 0.2);
			expect(direct.start).toEqual([0.1, 0.2]);
			direct.end = new THREE.Vector2(0.8, 0.9);
			expect(direct.end).toEqual([0.8, 0.9]);
			direct.samples = 20;
			expect(direct.samples).toBe(20);
			direct.direction = new THREE.Vector2(0, 1);
			expect(direct.direction).toEqual([0, 1]);
			direct.dispose();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-tilt-shift2 #ts2 [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTiltShift2],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<TiltShift2EffectOptions, 'blendFunction'>>({});
				ts2 = viewChild.required<NgtpTiltShift2>('ts2');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.ts2().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(TiltShift2Effect);
			if (!effect) throw new Error('Expected TiltShift2Effect instance');
			expect(effect.name).toBe('TiltShift2Effect');

			host.options.set({
				blur: 0.35,
				taper: 0.65,
				start: [0.25, 0.1],
				end: [0.75, 0.9],
				samples: 16,
				direction: [1, 0],
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.ts2().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blur).toBe(0.35);
			expect(effect.taper).toBe(0.65);
			expect(effect.start).toEqual([0.25, 0.1]);
			expect(effect.end).toEqual([0.75, 0.9]);
			expect(effect.samples).toBe(16);
			expect(effect.direction).toEqual([1, 0]);

			destroy();
		});
	});

	describe('WaterEffect & NgtpWater', () => {
		it('exposes factor getter/setter and updates live parameters in place on NgtpWater', () => {
			const direct = new WaterEffect({ factor: 0.2 });
			expect(direct.factor).toBe(0.2);
			direct.factor = 0.8;
			expect(direct.factor).toBe(0.8);
			direct.dispose();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-water #water [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpWater],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Omit<WaterEffectOptions, 'blendFunction'>>({});
				water = viewChild.required<NgtpWater>('water');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.water().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(WaterEffect);
			if (!effect) throw new Error('Expected WaterEffect instance');

			expect(effect.factor).toBe(0);

			host.options.set({ factor: 0.65 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.water().effectRef()?.nativeElement).toBe(effect);
			expect(effect.factor).toBe(0.65);

			destroy();
		});
	});
});
