import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_CATALOGUE } from 'angular-three';
import { BlendFunction, Effect, EffectPass, LensDistortionEffect } from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpEffectComposer } from '../effect-composer';
import { GeneratedEffectPass } from '../pass-utils';
import { createPostprocessingTestBed } from '../test-utils';
import { HalftoneEffect, HalftoneShape, NgtpHalftone, NgtpHalftoneOptions } from './halftone';
import { KuwaharaEffect, NgtpKuwahara, NgtpKuwaharaOptions } from './kuwahara';
import { NgtpLensDistortion, NgtpLensDistortionOptions } from './lens-distortion';
import { LinocutEffect, NgtpLinocut, NgtpLinocutOptions } from './linocut';
import { NgtpSharpness, NgtpSharpnessOptions, SharpnessEffect } from './sharpness';

function getPassEffects(pass: EffectPass): readonly Effect[] {
	return (pass as unknown as { effects: readonly Effect[] }).effects;
}

describe('Wave 2 effect suite', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('sideEffects: false hygiene', () => {
		it('does not call extend at module import time and registers all 5 Wave 2 effects in constructors', () => {
			const catalogueBefore = TestBed.inject(NGT_CATALOGUE);
			expect(catalogueBefore['LensDistortionEffect']).toBeUndefined();
			expect(catalogueBefore['SharpnessEffect']).toBeUndefined();
			expect(catalogueBefore['HalftoneEffect']).toBeUndefined();
			expect(catalogueBefore['KuwaharaEffect']).toBeUndefined();
			expect(catalogueBefore['LinocutEffect']).toBeUndefined();
			TestBed.resetTestingModule();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-lens-distortion #lens />
						<ngtp-sharpness #sharpness />
						<ngtp-halftone #halftone />
						<ngtp-kuwahara #kuwahara />
						<ngtp-linocut #linocut />
					</ngtp-effect-composer>
				`,
				imports: [
					NgtpEffectComposer,
					NgtpLensDistortion,
					NgtpSharpness,
					NgtpHalftone,
					NgtpKuwahara,
					NgtpLinocut,
				],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				lens = viewChild.required<NgtpLensDistortion>('lens');
				sharpness = viewChild.required<NgtpSharpness>('sharpness');
				halftone = viewChild.required<NgtpHalftone>('halftone');
				kuwahara = viewChild.required<NgtpKuwahara>('kuwahara');
				linocut = viewChild.required<NgtpLinocut>('linocut');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const catalogueAfter = TestBed.inject(NGT_CATALOGUE);
			expect(catalogueAfter['LensDistortionEffect']).toBe(LensDistortionEffect);
			expect(catalogueAfter['SharpnessEffect']).toBe(SharpnessEffect);
			expect(catalogueAfter['HalftoneEffect']).toBe(HalftoneEffect);
			expect(catalogueAfter['KuwaharaEffect']).toBe(KuwaharaEffect);
			expect(catalogueAfter['LinocutEffect']).toBe(LinocutEffect);

			const host = sceneGraphComponentRef.instance;
			expect(host.lens().effectRef()?.nativeElement).toBeInstanceOf(LensDistortionEffect);
			expect(host.sharpness().effectRef()?.nativeElement).toBeInstanceOf(SharpnessEffect);
			expect(host.halftone().effectRef()?.nativeElement).toBeInstanceOf(HalftoneEffect);
			expect(host.kuwahara().effectRef()?.nativeElement).toBeInstanceOf(KuwaharaEffect);
			expect(host.linocut().effectRef()?.nativeElement).toBeInstanceOf(LinocutEffect);

			destroy();
		});
	});

	describe('NgtpLensDistortion', () => {
		it('mounts with native defaults, updates NgtVector2 forms and skew without reconstruction, resets omitted keys, supports blend inputs, and disposes once', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-lens-distortion
							#effect
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensDistortion],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<NgtpLensDistortionOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				effect = viewChild.required<NgtpLensDistortion>('effect');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.effect().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(LensDistortionEffect);
			if (!effect) throw new Error('Expected LensDistortionEffect instance');

			// native defaults
			expect(effect.distortion.toArray()).toEqual([0, 0]);
			expect(effect.principalPoint.toArray()).toEqual([0, 0]);
			expect(effect.focalLength.toArray()).toEqual([1, 1]);
			expect(effect.skew).toBe(0);

			// update with tuple NgtVector2
			host.options.set({
				distortion: [0.15, -0.25],
				principalPoint: [0.05, 0.1],
				focalLength: [1.5, 1.25],
				skew: 0.3,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.distortion.toArray()).toEqual([0.15, -0.25]);
			expect(effect.principalPoint.toArray()).toEqual([0.05, 0.1]);
			expect(effect.focalLength.toArray()).toEqual([1.5, 1.25]);
			expect(effect.skew).toBe(0.3);

			// update with scalar number NgtVector2
			host.options.set({
				distortion: 0.2,
				principalPoint: -0.1,
				focalLength: 2,
				skew: -0.2,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.distortion.toArray()).toEqual([0.2, 0.2]);
			expect(effect.principalPoint.toArray()).toEqual([-0.1, -0.1]);
			expect(effect.focalLength.toArray()).toEqual([2, 2]);
			expect(effect.skew).toBe(-0.2);

			// update with THREE.Vector2
			host.options.set({
				distortion: new THREE.Vector2(0.4, 0.5),
				principalPoint: new THREE.Vector2(0.2, -0.2),
				focalLength: new THREE.Vector2(0.8, 0.9),
				skew: 0.1,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.distortion.toArray()).toEqual([0.4, 0.5]);
			expect(effect.principalPoint.toArray()).toEqual([0.2, -0.2]);
			expect(effect.focalLength.toArray()).toEqual([0.8, 0.9]);
			expect(effect.skew).toBe(0.1);

			// omitted keys reset to native defaults
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.distortion.toArray()).toEqual([0, 0]);
			expect(effect.principalPoint.toArray()).toEqual([0, 0]);
			expect(effect.focalLength.toArray()).toEqual([1, 1]);
			expect(effect.skew).toBe(0);

			// blend inputs via NgtpEffect
			host.blendFunction.set(BlendFunction.ADD);
			host.opacity.set(0.45);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);
			expect(effect.blendMode.opacity.value).toBe(0.45);

			// exactly-once disposal
			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			await Promise.resolve();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpSharpness', () => {
		it('mounts with native defaults, updates reactively without reconstruction, resets omitted keys, supports blend inputs, and disposes once', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-sharpness
							#effect
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSharpness],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<NgtpSharpnessOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				effect = viewChild.required<NgtpSharpness>('effect');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.effect().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(SharpnessEffect);
			if (!effect) throw new Error('Expected SharpnessEffect instance');

			// native defaults
			expect(effect.sharpness).toBe(1);
			expect(effect.radius).toBe(1);
			expect(effect.uniforms.get('sharpness')?.value).toBe(1);
			expect(effect.uniforms.get('radius')?.value).toBe(1);

			// reactive updates
			host.options.set({ sharpness: 2.5, radius: 3 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.sharpness).toBe(2.5);
			expect(effect.radius).toBe(3);
			expect(effect.uniforms.get('sharpness')?.value).toBe(2.5);
			expect(effect.uniforms.get('radius')?.value).toBe(3);

			// omitted-key reset
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.sharpness).toBe(1);
			expect(effect.radius).toBe(1);

			// blend inputs
			host.blendFunction.set(BlendFunction.SCREEN);
			host.opacity.set(0.6);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SCREEN);
			expect(effect.blendMode.opacity.value).toBe(0.6);

			// exactly-once disposal
			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			await Promise.resolve();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpHalftone', () => {
		it('mounts with native defaults, updates reactively without reconstruction, resets omitted keys, supports blend inputs, and disposes once', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-halftone
							#effect
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpHalftone],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<NgtpHalftoneOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				effect = viewChild.required<NgtpHalftone>('effect');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.effect().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(HalftoneEffect);
			if (!effect) throw new Error('Expected HalftoneEffect instance');

			// native defaults
			expect(effect.shape).toBe(HalftoneShape.Dot);
			expect(effect.radius).toBe(4);
			expect(effect.rotateR).toBeCloseTo(Math.PI / 12, 6);
			expect(effect.rotateG).toBeCloseTo((Math.PI / 12) * 2, 6);
			expect(effect.rotateB).toBeCloseTo((Math.PI / 12) * 3, 6);
			expect(effect.scatter).toBe(0);
			expect(effect.greyscale).toBe(false);

			// reactive updates
			host.options.set({
				shape: HalftoneShape.Square,
				radius: 8,
				rotateR: 0.5,
				rotateG: 1.0,
				rotateB: 1.5,
				scatter: 0.35,
				greyscale: true,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.shape).toBe(HalftoneShape.Square);
			expect(effect.radius).toBe(8);
			expect(effect.rotateR).toBe(0.5);
			expect(effect.rotateG).toBe(1.0);
			expect(effect.rotateB).toBe(1.5);
			expect(effect.scatter).toBe(0.35);
			expect(effect.greyscale).toBe(true);

			// omitted-key reset
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.shape).toBe(HalftoneShape.Dot);
			expect(effect.radius).toBe(4);
			expect(effect.rotateR).toBeCloseTo(Math.PI / 12, 6);
			expect(effect.rotateG).toBeCloseTo((Math.PI / 12) * 2, 6);
			expect(effect.rotateB).toBeCloseTo((Math.PI / 12) * 3, 6);
			expect(effect.scatter).toBe(0);
			expect(effect.greyscale).toBe(false);

			// blend inputs
			host.blendFunction.set(BlendFunction.MULTIPLY);
			host.opacity.set(0.75);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.MULTIPLY);
			expect(effect.blendMode.opacity.value).toBe(0.75);

			// exactly-once disposal
			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			await Promise.resolve();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpKuwahara', () => {
		it('mounts with native defaults, clamps sectorCount to 2..8, resets omitted keys, supports blend inputs, and disposes once', async () => {
			// direct constructor clamping check
			const lowEffect = new KuwaharaEffect({ sectorCount: 1 });
			const highEffect = new KuwaharaEffect({ sectorCount: 16 });
			expect(lowEffect.sectorCount).toBe(2);
			expect(highEffect.sectorCount).toBe(8);
			lowEffect.dispose();
			highEffect.dispose();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-kuwahara
							#effect
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpKuwahara],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<NgtpKuwaharaOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				effect = viewChild.required<NgtpKuwahara>('effect');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.effect().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(KuwaharaEffect);
			if (!effect) throw new Error('Expected KuwaharaEffect instance');

			// native defaults
			expect(effect.radius).toBe(4);
			expect(effect.sectorCount).toBe(8);

			// reactive updates & clamping
			host.options.set({ radius: 6, sectorCount: 4 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.radius).toBe(6);
			expect(effect.sectorCount).toBe(4);

			host.options.set({ radius: 6, sectorCount: 1 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.sectorCount).toBe(2);
			expect(effect.uniforms.get('sectorCount')?.value).toBe(2);

			host.options.set({ radius: 6, sectorCount: 12 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.sectorCount).toBe(8);
			expect(effect.uniforms.get('sectorCount')?.value).toBe(8);

			// omitted-key reset
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.radius).toBe(4);
			expect(effect.sectorCount).toBe(8);

			// blend inputs
			host.blendFunction.set(BlendFunction.OVERLAY);
			host.opacity.set(0.8);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.OVERLAY);
			expect(effect.blendMode.opacity.value).toBe(0.8);

			// exactly-once disposal
			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			await Promise.resolve();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpLinocut', () => {
		it('mounts with native defaults, updates NgtVector2 forms and scalar uniforms without reconstruction, resets omitted keys, supports blend inputs, and disposes once', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-linocut
							#effect
							[options]="options()"
							[blendFunction]="blendFunction()"
							[opacity]="opacity()"
						/>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLinocut],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<NgtpLinocutOptions>({});
				blendFunction = signal<BlendFunction | undefined>(undefined);
				opacity = signal<number | undefined>(undefined);
				effect = viewChild.required<NgtpLinocut>('effect');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const effect = host.effect().effectRef()?.nativeElement;
			expect(effect).toBeInstanceOf(LinocutEffect);
			if (!effect) throw new Error('Expected LinocutEffect instance');

			// native defaults
			expect(effect.scale).toBe(0.85);
			expect(effect.noiseScale).toBe(0);
			expect(effect.center.toArray()).toEqual([0.5, 0.5]);
			expect(effect.rotation).toBe(0);

			// tuple NgtVector2
			host.options.set({
				scale: 0.5,
				noiseScale: 0.25,
				center: [0.25, 0.75],
				rotation: Math.PI / 4,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.scale).toBe(0.5);
			expect(effect.noiseScale).toBe(0.25);
			expect(effect.center.toArray()).toEqual([0.25, 0.75]);
			expect(effect.rotation).toBeCloseTo(Math.PI / 4, 6);

			// scalar number NgtVector2
			host.options.set({
				scale: 0.6,
				noiseScale: 0.1,
				center: 0.3,
				rotation: 0.5,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.center.toArray()).toEqual([0.3, 0.3]);

			// THREE.Vector2
			host.options.set({
				scale: 0.4,
				noiseScale: 0.2,
				center: new THREE.Vector2(0.1, 0.9),
				rotation: 1.0,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.center.toArray()).toEqual([0.1, 0.9]);
			expect(effect.scale).toBe(0.4);
			expect(effect.noiseScale).toBe(0.2);
			expect(effect.rotation).toBe(1.0);

			// omitted-key reset
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.scale).toBe(0.85);
			expect(effect.noiseScale).toBe(0);
			expect(effect.center.toArray()).toEqual([0.5, 0.5]);
			expect(effect.rotation).toBe(0);

			// blend inputs
			host.blendFunction.set(BlendFunction.SOFT_LIGHT);
			host.opacity.set(0.35);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.effect().effectRef()?.nativeElement).toBe(effect);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.SOFT_LIGHT);
			expect(effect.blendMode.opacity.value).toBe(0.35);

			// exactly-once disposal
			const disposeSpy = vi.spyOn(effect, 'dispose');
			destroy();
			await Promise.resolve();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('mergeMode: "auto" pass partitioning', () => {
		it('splits NgtpLensDistortion (mainUv) and NgtpSharpness (CONVOLUTION) into 2 GeneratedEffectPasses', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-lens-distortion #lens />
						<ngtp-sharpness #sharpness />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensDistortion, NgtpSharpness],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				lens = viewChild.required<NgtpLensDistortion>('lens');
				sharpness = viewChild.required<NgtpSharpness>('sharpness');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const generatedPasses = host
				.composer()
				.effectComposer()
				.passes.filter((p): p is GeneratedEffectPass => p instanceof GeneratedEffectPass);

			expect(generatedPasses).toHaveLength(2);
			expect(getPassEffects(generatedPasses[0])).toEqual([host.lens().effectRef()?.nativeElement]);
			expect(getPassEffects(generatedPasses[1])).toEqual([host.sharpness().effectRef()?.nativeElement]);

			destroy();
		});

		it('splits NgtpHalftone (CONVOLUTION) and NgtpKuwahara (CONVOLUTION) into 2 GeneratedEffectPasses', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-halftone #halftone />
						<ngtp-kuwahara #kuwahara />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpHalftone, NgtpKuwahara],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				halftone = viewChild.required<NgtpHalftone>('halftone');
				kuwahara = viewChild.required<NgtpKuwahara>('kuwahara');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const generatedPasses = host
				.composer()
				.effectComposer()
				.passes.filter((p): p is GeneratedEffectPass => p instanceof GeneratedEffectPass);

			expect(generatedPasses).toHaveLength(2);
			expect(getPassEffects(generatedPasses[0])).toEqual([host.halftone().effectRef()?.nativeElement]);
			expect(getPassEffects(generatedPasses[1])).toEqual([host.kuwahara().effectRef()?.nativeElement]);

			destroy();
		});

		it('merges NgtpLinocut (non-convolution, no mainUv) and NgtpSharpness (CONVOLUTION) into 1 GeneratedEffectPass', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-linocut #linocut />
						<ngtp-sharpness #sharpness />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLinocut, NgtpSharpness],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				linocut = viewChild.required<NgtpLinocut>('linocut');
				sharpness = viewChild.required<NgtpSharpness>('sharpness');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const generatedPasses = host
				.composer()
				.effectComposer()
				.passes.filter((p): p is GeneratedEffectPass => p instanceof GeneratedEffectPass);

			expect(generatedPasses).toHaveLength(1);
			// effect pass places CONVOLUTION effects first when merging contiguous effects
			const mergedEffects = getPassEffects(generatedPasses[0]);
			expect(mergedEffects).toHaveLength(2);
			expect(mergedEffects).toContain(host.linocut().effectRef()?.nativeElement);
			expect(mergedEffects).toContain(host.sharpness().effectRef()?.nativeElement);

			destroy();
		});
	});
});
