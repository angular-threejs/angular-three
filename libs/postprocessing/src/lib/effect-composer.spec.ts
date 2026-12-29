import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	effect,
	inject,
	signal,
	viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtArgs, NgtPortal, NgtPortalState, injectStore } from 'angular-three';
import {
	BlendFunction,
	CopyPass,
	DepthDownsamplingPass,
	DepthOfFieldEffect,
	DepthPickingPass,
	Effect,
	EffectComposer,
	EffectPass,
	NormalPass,
	Pass,
	RenderPass,
} from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpN8AO } from '../../n8ao/src/lib/n8ao';
import { NgtpEffectComposer, NgtpEffectComposerMergeMode, NgtpEffectComposerOptions } from './effect-composer';
import { NgtpEffectGroup } from './effect-group';
import { NgtpAutofocus } from './effects/autofocus';
import { NgtpBloom } from './effects/bloom';
import { NgtpBrightnessContrast } from './effects/brightness-contrast';
import { NgtpChromaticAberration } from './effects/chromatic-aberration';
import { NgtpDepth } from './effects/depth';
import { NgtpDepthOfField } from './effects/depth-of-field';
import { NgtpGlitch } from './effects/glitch';
import { NgtpNoise } from './effects/noise';
import { NgtpTiltShift2 } from './effects/tilt-shift-2';
import { NgtpVignette } from './effects/vignette';
import { GeneratedEffectPass } from './pass-utils';
import { createPostprocessingTestBed } from './test-utils';

function getPassEffects(pass: EffectPass): readonly Effect[] {
	return (pass as unknown as { effects: readonly Effect[] }).effects;
}

class BorrowedUserPass extends Pass {
	constructor() {
		super('BorrowedUserPass');
	}

	override render(): void {
		// no-op for unit test
	}
}

describe('NgtpEffectComposer', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('default options', () => {
		it('defaults multisampling to 8, autoRenderToScreen to true, autoClear to true, and exposes resolutionScale', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="options()" />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<Partial<NgtpEffectComposerOptions>>({});
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const composer = sceneGraphComponentRef.instance.composer();
			expect(composer.options().multisampling).toBe(8);
			expect(composer.effectComposer().multisampling).toBe(8);
			expect(composer.options().autoRenderToScreen).toBe(true);
			expect(composer.effectComposer().autoRenderToScreen).toBe(true);
			expect(composer.autoClear()).toBe(true);
			expect(composer.resolutionScale()).toBeUndefined();

			sceneGraphComponentRef.instance.options.set({ resolutionScale: 0.5 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(composer.resolutionScale()).toBe(0.5);
		});
	});

	describe('ownership-aware disposal', () => {
		it('disposes the replaced EffectComposer once without disposing surviving child Effects, borrowed user passes, or NgtpAutofocus passes', () => {
			const userPass = new BorrowedUserPass();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: multisampling() }">
						<ngtp-bloom #bloom />
						<ngt-primitive *args="[userPass]" />
						<ngtp-autofocus #autofocus />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBloom, NgtpAutofocus, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				multisampling = signal(8);
				userPass = userPass;
				composer = viewChild.required<NgtpEffectComposer>('composer');
				bloom = viewChild.required<NgtpBloom>('bloom');
				autofocus = viewChild.required<NgtpAutofocus>('autofocus');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const oldComposer = host.composer().effectComposer();
			const bloomEffect = host.bloom().effectRef()?.nativeElement;
			const dofEffect = host.autofocus().dofEffect();
			const depthPickingPass = oldComposer.passes.find((p) => p instanceof DepthPickingPass);

			expect(bloomEffect).toBeDefined();
			expect(depthPickingPass).toBeDefined();
			// autofocus embeds NgtpDepthPicking before DepthOfFieldEffect, so no wasted CopyPass is allocated mid-chain
			expect(oldComposer.passes.find((p) => p instanceof CopyPass)).toBeUndefined();
			expect(oldComposer.passes).toContain(userPass);

			const oldComposerDispose = vi.spyOn(oldComposer, 'dispose');
			const bloomDispose = bloomEffect ? vi.spyOn(bloomEffect, 'dispose') : vi.fn();
			const dofDispose = vi.spyOn(dofEffect, 'dispose');
			const userPassDispose = vi.spyOn(userPass, 'dispose');
			const depthPickingDispose = depthPickingPass ? vi.spyOn(depthPickingPass, 'dispose') : vi.fn();

			host.multisampling.set(4);
			fixture.detectChanges();
			TestBed.flushEffects();

			const newComposer = host.composer().effectComposer();
			expect(newComposer).not.toBe(oldComposer);
			expect(newComposer.multisampling).toBe(4);
			expect(oldComposerDispose).toHaveBeenCalledTimes(1);
			expect(bloomDispose).not.toHaveBeenCalled();
			expect(dofDispose).not.toHaveBeenCalled();
			expect(userPassDispose).not.toHaveBeenCalled();
			expect(depthPickingDispose).not.toHaveBeenCalled();

			expect(newComposer.passes).toContain(userPass);
			expect(newComposer.passes).toContain(depthPickingPass);
			expect(newComposer.passes.find((p) => p instanceof CopyPass)).toBeUndefined();

			userPass.dispose();
		});

		it('disposes the active EffectComposer and generated EffectPasses once on destroy without double-disposing child Effects', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-bloom #bloom />
						<ngtp-vignette #vignette />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBloom, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				bloom = viewChild.required<NgtpBloom>('bloom');
				vignette = viewChild.required<NgtpVignette>('vignette');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const activeComposer = host.composer().effectComposer();
			const effectPasses = activeComposer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
			const bloomEffect = host.bloom().effectRef()?.nativeElement;
			const vignetteEffect = host.vignette().effectRef()?.nativeElement;

			expect(effectPasses).toHaveLength(1);
			expect(bloomEffect).toBeDefined();
			expect(vignetteEffect).toBeDefined();

			const composerDispose = vi.spyOn(activeComposer, 'dispose');
			const passDispose = vi.spyOn(effectPasses[0], 'dispose');
			const bloomDispose = bloomEffect ? vi.spyOn(bloomEffect, 'dispose') : vi.fn();
			const vignetteDispose = vignetteEffect ? vi.spyOn(vignetteEffect, 'dispose') : vi.fn();

			destroy();
			await Promise.resolve();

			expect(composerDispose).toHaveBeenCalledTimes(1);
			expect(passDispose).toHaveBeenCalledTimes(1);
			// GeneratedEffectPass detaches child effects before disposing so each child disposes exactly once via its own cleanup
			expect(bloomDispose).toHaveBeenCalledTimes(1);
			expect(vignetteDispose).toHaveBeenCalledTimes(1);
		});
	});

	describe('empty-child auxiliary pass guard', () => {
		it('disables normalPass and downSamplingPass with 0 children and toggles them as children are added and removed', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ enableNormalPass: true, resolutionScale: 0.5 }">
						@if (showChild()) {
							<ngtp-vignette />
						}
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showChild = signal(false);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composerComp = host.composer();
			const composer = composerComp.effectComposer();
			const normalPass = composerComp.normalPass();
			const downSamplingPass = composerComp.downSamplingPass();
			const renderPass = composer.passes[0];

			expect(normalPass).toBeInstanceOf(NormalPass);
			expect(downSamplingPass).toBeInstanceOf(DepthDownsamplingPass);
			expect(renderPass).toBeInstanceOf(RenderPass);

			expect(normalPass?.enabled).toBe(false);
			expect(downSamplingPass?.enabled).toBe(false);
			expect(renderPass.renderToScreen).toBe(true);

			host.showChild.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(normalPass?.enabled).toBe(true);
			expect(downSamplingPass?.enabled).toBe(true);

			host.showChild.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(normalPass?.enabled).toBe(false);
			expect(downSamplingPass?.enabled).toBe(false);
			expect(renderPass.renderToScreen).toBe(true);
		});
	});

	describe('mergeMode and hasMainUv', () => {
		it('merges 2 ordinary + 1 convolution + 1 ordinary into 1 EffectPass in auto mode and creates 4 passes in none mode', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ mergeMode: mergeMode() }">
						<ngtp-noise />
						<ngtp-vignette />
						<ngtp-tilt-shift2 />
						<ngtp-brightness-contrast />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpNoise, NgtpVignette, NgtpTiltShift2, NgtpBrightnessContrast],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mergeMode = signal<NgtpEffectComposerMergeMode>('auto');
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const getEffectPasses = () =>
				host
					.composer()
					.effectComposer()
					.passes.filter((p): p is EffectPass => p instanceof EffectPass);

			expect(getEffectPasses()).toHaveLength(1);
			expect(getPassEffects(getEffectPasses()[0])).toHaveLength(4);

			host.mergeMode.set('none');
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(getEffectPasses()).toHaveLength(4);
			for (const pass of getEffectPasses()) {
				expect(getPassEffects(pass)).toHaveLength(1);
			}
		});

		it('splits 2 convolution effects into 2 EffectPasses in auto mode', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-tilt-shift2 />
						<ngtp-chromatic-aberration />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTiltShift2, NgtpChromaticAberration],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const effectPasses = sceneGraphComponentRef.instance
				.composer()
				.effectComposer()
				.passes.filter((p): p is EffectPass => p instanceof EffectPass);

			expect(effectPasses).toHaveLength(2);
		});

		it('splits convolution + mainUv effects in auto mode and merges contiguous effects unconditionally in all mode', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ mergeMode: mergeMode() }">
						<ngtp-glitch />
						<ngtp-tilt-shift2 />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGlitch, NgtpTiltShift2],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SplitHostScene {
				mergeMode = signal<NgtpEffectComposerMergeMode>('auto');
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture: splitFixture, sceneGraphComponentRef: splitRef } =
				createPostprocessingTestBed(SplitHostScene);

			const splitHost = splitRef.instance;
			const getSplitPasses = () =>
				splitHost
					.composer()
					.effectComposer()
					.passes.filter((p): p is EffectPass => p instanceof EffectPass);

			expect(getSplitPasses()).toHaveLength(2);

			// switching to 'all' merges unconditionally into a single EffectPass (postprocessing rejects mainUv + convolution)
			splitHost.mergeMode.set('all');
			expect(() => {
				splitFixture.detectChanges();
				TestBed.flushEffects();
			}).toThrow(/incompatible with convolution/i);

			TestBed.resetTestingModule();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ mergeMode: 'all' }">
						<ngtp-noise />
						<ngtp-vignette />
						<ngtp-bloom />
						<ngtp-tilt-shift2 />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpNoise, NgtpVignette, NgtpBloom, NgtpTiltShift2],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class MergeAllHostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef: allRef } = createPostprocessingTestBed(MergeAllHostScene);

			const allEffectPasses = allRef.instance
				.composer()
				.effectComposer()
				.passes.filter((p): p is EffectPass => p instanceof EffectPass);

			expect(allEffectPasses).toHaveLength(1);
			expect(getPassEffects(allEffectPasses[0])).toHaveLength(4);
		});
	});

	describe('autoRenderToScreen and renderPass factory', () => {
		it('sets composer.autoRenderToScreen = false before adding RenderPass so initialRenderPass.renderToScreen is false', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ autoRenderToScreen: false }" />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			expect(composer.autoRenderToScreen).toBe(false);
			expect(composer.passes[0]).toBeInstanceOf(RenderPass);
			expect(composer.passes[0].renderToScreen).toBe(false);
		});

		it('uses custom renderPass factory as initial pass and disposes it on composer teardown', () => {
			let createdPass: BorrowedUserPass | null = null;
			const factory = vi.fn<(scene: THREE.Scene, camera: THREE.Camera) => BorrowedUserPass>(() => {
				createdPass = new BorrowedUserPass();
				return createdPass;
			});

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ renderPass: factory }" />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				factory = factory;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, store, destroy } = createPostprocessingTestBed(HostScene);

			expect(factory).toHaveBeenCalledTimes(1);
			expect(factory).toHaveBeenCalledWith(store.snapshot.scene, store.snapshot.camera);
			expect(createdPass).not.toBeNull();
			expect(sceneGraphComponentRef.instance.composer().effectComposer().passes[0]).toBe(createdPass);

			const disposeSpy = createdPass ? vi.spyOn(createdPass, 'dispose') : vi.fn();
			destroy();

			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('DPR resize tracking', () => {
		it('calls composer.setSize(width, height) when store.viewport.dpr changes with identical logical size', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const setSizeSpy = vi.spyOn(composer, 'setSize');
			setSizeSpy.mockClear();

			store.snapshot.setDpr(2);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(setSizeSpy).toHaveBeenCalledTimes(1);
			expect(setSizeSpy).toHaveBeenCalledWith(800, 600);
		});

		it('syncs gl pixel ratio and size before composer.setSize on out-of-order DPR drop (1 -> 0.1) and recovery (0.1 -> 1)', () => {
			const events: string[] = [];

			@Component({
				template: `
					<ngtp-effect-composer #composer />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class AdaptiveHostScene {
				private store = injectStore();
				perfFactor = signal(1);
				composer = viewChild.required<NgtpEffectComposer>('composer');

				constructor() {
					effect(() => {
						const factor = this.perfFactor();
						const { setDpr, viewport, gl } = this.store.snapshot;
						const nextDpr = factor * viewport.initialDpr;
						events.push(`host.setDpr(${nextDpr},glPrBefore=${gl.getPixelRatio()})`);
						setDpr(nextDpr);
					});
				}
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(AdaptiveHostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const gl = store.snapshot.gl;
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const drawingBuffer = new THREE.Vector2();

			const origSetPixelRatio = gl.setPixelRatio.bind(gl);
			vi.spyOn(gl, 'setPixelRatio').mockImplementation((value: number) => {
				events.push(`gl.setPixelRatio(${value})`);
				origSetPixelRatio(value);
			});

			const origGlSetSize = gl.setSize.bind(gl);
			vi.spyOn(gl, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				events.push(`gl.setSize(${width},${height},${String(updateStyle)})`);
				origGlSetSize(width, height, updateStyle);
			});

			const origComposerSetSize = composer.setSize.bind(composer);
			vi.spyOn(composer, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				gl.getDrawingBufferSize(drawingBuffer);
				events.push(
					`composer.setSize(${width},${height},pr=${gl.getPixelRatio()},buf=${drawingBuffer.width}x${drawingBuffer.height})`,
				);
				origComposerSetSize(width, height, updateStyle);
			});

			const originalInvalidate = store.snapshot.invalidate;
			const invalidateSpy = vi.fn((...args: Parameters<typeof originalInvalidate>) =>
				originalInvalidate(...args),
			);
			store.update({ invalidate: invalidateSpy });

			// Drop DPR out of order (1 -> 0.1): AdaptiveHostScene effect runs after store.ts and before child composer
			events.length = 0;
			invalidateSpy.mockClear();

			sceneGraphComponentRef.instance.perfFactor.set(0.1);
			fixture.detectChanges();

			const hostDropIdx = events.indexOf('host.setDpr(0.1,glPrBefore=1)');
			const setPrDropIdx = events.indexOf('gl.setPixelRatio(0.1)');
			const glSizeDropIdx = events.indexOf('gl.setSize(800,600,true)');
			const composerDropIdx = events.indexOf('composer.setSize(800,600,pr=0.1,buf=80x60)');
			expect(hostDropIdx).toBeGreaterThanOrEqual(0);
			expect(setPrDropIdx).toBeGreaterThan(hostDropIdx);
			expect(glSizeDropIdx).toBeGreaterThan(setPrDropIdx);
			expect(composerDropIdx).toBeGreaterThan(glSizeDropIdx);
			expect(composer.inputBuffer.width).toBe(80);
			expect(composer.inputBuffer.height).toBe(60);
			expect(composer.outputBuffer.width).toBe(80);
			expect(composer.outputBuffer.height).toBe(60);
			expect(invalidateSpy).toHaveBeenCalled();

			// Subsequent flush lets store.ts catch up idempotently without shrinking/corrupting FBOs
			TestBed.flushEffects();
			fixture.detectChanges();
			expect(gl.getPixelRatio()).toBe(0.1);
			expect(composer.inputBuffer.width).toBe(80);
			expect(composer.inputBuffer.height).toBe(60);

			// Recover DPR out of order (0.1 -> 1): composer must restore full 800x600 FBOs
			events.length = 0;
			invalidateSpy.mockClear();

			sceneGraphComponentRef.instance.perfFactor.set(1);
			fixture.detectChanges();

			const hostRecoverIdx = events.indexOf('host.setDpr(1,glPrBefore=0.1)');
			const setPrRecoverIdx = events.indexOf('gl.setPixelRatio(1)');
			const glSizeRecoverIdx = events.indexOf('gl.setSize(800,600,true)');
			const composerRecoverIdx = events.indexOf('composer.setSize(800,600,pr=1,buf=800x600)');
			expect(hostRecoverIdx).toBeGreaterThanOrEqual(0);
			expect(setPrRecoverIdx).toBeGreaterThan(hostRecoverIdx);
			expect(glSizeRecoverIdx).toBeGreaterThan(setPrRecoverIdx);
			expect(composerRecoverIdx).toBeGreaterThan(glSizeRecoverIdx);
			expect(composer.inputBuffer.width).toBe(800);
			expect(composer.inputBuffer.height).toBe(600);
			expect(composer.outputBuffer.width).toBe(800);
			expect(composer.outputBuffer.height).toBe(600);
			expect(invalidateSpy).toHaveBeenCalled();

			TestBed.flushEffects();
			fixture.detectChanges();
			expect(gl.getPixelRatio()).toBe(1);
			expect(composer.inputBuffer.width).toBe(800);
			expect(composer.inputBuffer.height).toBe(600);
			expect(composer.outputBuffer.width).toBe(800);
			expect(composer.outputBuffer.height).toBe(600);
		});

		it('skips redundant gl.setPixelRatio and gl.setSize when store.ts already synced gl before composer resize', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const gl = store.snapshot.gl;
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const setPixelRatioSpy = vi.spyOn(gl, 'setPixelRatio');
			const glSetSizeSpy = vi.spyOn(gl, 'setSize');
			const composerSetSizeSpy = vi.spyOn(composer, 'setSize');
			const originalInvalidate = store.snapshot.invalidate;
			const invalidateSpy = vi.fn((...args: Parameters<typeof originalInvalidate>) =>
				originalInvalidate(...args),
			);
			store.update({ invalidate: invalidateSpy });
			setPixelRatioSpy.mockClear();
			glSetSizeSpy.mockClear();
			composerSetSizeSpy.mockClear();
			invalidateSpy.mockClear();

			store.snapshot.setDpr(2);
			fixture.detectChanges();
			TestBed.flushEffects();

			// store.ts runs once and syncs gl; composer observes gl already synced and does not repeat gl calls
			expect(setPixelRatioSpy).toHaveBeenCalledTimes(1);
			expect(setPixelRatioSpy).toHaveBeenCalledWith(2);
			const styleSyncCalls = glSetSizeSpy.mock.calls.filter(([, , updateStyle]) => updateStyle === true);
			expect(styleSyncCalls).toHaveLength(1);
			expect(composerSetSizeSpy).toHaveBeenCalledTimes(1);
			expect(composerSetSizeSpy).toHaveBeenCalledWith(800, 600);
			expect(composer.inputBuffer.width).toBe(1600);
			expect(composer.inputBuffer.height).toBe(1200);
			expect(invalidateSpy).toHaveBeenCalled();
		});

		it('syncs out-of-order logical size changes with updateStyle=false for non-HTMLCanvasElement', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class ResizeHostScene {
				private store = injectStore();
				nextSize = signal<{ width: number; height: number } | null>(null);
				composer = viewChild.required<NgtpEffectComposer>('composer');

				constructor() {
					effect(() => {
						const next = this.nextSize();
						if (next) {
							this.store.snapshot.setSize(next.width, next.height);
						}
					});
				}
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(ResizeHostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const gl = store.snapshot.gl;
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const originalDomElement = gl.domElement;
			const events: string[] = [];

			const origSetPixelRatio = gl.setPixelRatio.bind(gl);
			vi.spyOn(gl, 'setPixelRatio').mockImplementation((value: number) => {
				events.push(`gl.setPixelRatio(${value})`);
				origSetPixelRatio(value);
			});

			const origGlSetSize = gl.setSize.bind(gl);
			vi.spyOn(gl, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				events.push(`gl.setSize(${width},${height},${String(updateStyle)})`);
				origGlSetSize(width, height, updateStyle);
			});

			const origComposerSetSize = composer.setSize.bind(composer);
			vi.spyOn(composer, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				events.push(`composer.setSize(${width},${height})`);
				origComposerSetSize(width, height, updateStyle);
			});

			try {
				Object.defineProperty(gl, 'domElement', {
					value: {} as HTMLCanvasElement,
					configurable: true,
				});

				events.length = 0;
				sceneGraphComponentRef.instance.nextSize.set({ width: 640, height: 480 });
				fixture.detectChanges();

				const composerIdx = events.indexOf('composer.setSize(640,480)');
				expect(composerIdx).toBeGreaterThan(0);
				const beforeComposer = events.slice(0, composerIdx);
				expect(beforeComposer).toEqual(['gl.setSize(640,480,false)']);
				expect(composer.inputBuffer.width).toBe(640);
				expect(composer.inputBuffer.height).toBe(480);
			} finally {
				Object.defineProperty(gl, 'domElement', {
					value: originalDomElement,
					configurable: true,
				});
			}
		});

		it('does not call gl.setPixelRatio or gl.setSize directly or via composer.setSize while WebXR is presenting', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class XrHostScene {
				private store = injectStore();
				nextUpdate = signal<{ dpr: number; width: number; height: number } | null>(null);
				composer = viewChild.required<NgtpEffectComposer>('composer');

				constructor() {
					effect(() => {
						const update = this.nextUpdate();
						if (update) {
							this.store.snapshot.setDpr(update.dpr);
							this.store.snapshot.setSize(update.width, update.height);
						}
					});
				}
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(XrHostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const gl = store.snapshot.gl;
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const originalPresenting = gl.xr.isPresenting;
			const events: string[] = [];

			const origSetPixelRatio = gl.setPixelRatio.bind(gl);
			vi.spyOn(gl, 'setPixelRatio').mockImplementation((value: number) => {
				events.push(`gl.setPixelRatio(${value})`);
				origSetPixelRatio(value);
			});

			const origGlSetSize = gl.setSize.bind(gl);
			vi.spyOn(gl, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				events.push(`gl.setSize(${width},${height},${String(updateStyle)})`);
				origGlSetSize(width, height, updateStyle);
			});

			const origComposerSetSize = composer.setSize.bind(composer);
			vi.spyOn(composer, 'setSize').mockImplementation((width: number, height: number, updateStyle?: boolean) => {
				events.push(`composer.setSize:start(${width},${height},pr=${gl.getPixelRatio()})`);
				origComposerSetSize(width, height, updateStyle);
				events.push(`composer.setSize:end(${width},${height})`);
			});

			const originalInvalidate = store.snapshot.invalidate;
			const invalidateSpy = vi.fn((...args: Parameters<typeof originalInvalidate>) =>
				originalInvalidate(...args),
			);
			store.update({ invalidate: invalidateSpy });

			try {
				gl.xr.isPresenting = true;
				events.length = 0;
				invalidateSpy.mockClear();

				sceneGraphComponentRef.instance.nextUpdate.set({ dpr: 0.5, width: 640, height: 480 });
				fixture.detectChanges();

				const composerStartIdx = events.indexOf('composer.setSize:start(800,600,pr=1)');
				const composerEndIdx = events.indexOf('composer.setSize:end(800,600)');
				expect(composerStartIdx).toBe(0);
				expect(composerEndIdx).toBe(1);
				expect(invalidateSpy).toHaveBeenCalled();
			} finally {
				gl.xr.isPresenting = originalPresenting;
			}
		});

		it('does not overwrite root renderer pixel ratio or size when a portal composer has local viewport.dpr and size overrides', () => {
			@Component({
				template: `
					<ngt-group #portalContainer />
					@if (showPortal()) {
						<ngt-portal [container]="portalContainer" [state]="portalState()">
							<ng-template portalContent>
								<ngtp-effect-composer #portalComposer />
							</ng-template>
						</ngt-portal>
					}
				`,
				imports: [NgtPortal, NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class PortalHostScene {
				showPortal = signal(false);
				portalState = signal<Partial<NgtPortalState>>({});
				portalComposer = viewChild<NgtpEffectComposer>('portalComposer');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(PortalHostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			store.snapshot.setDpr(2);
			fixture.detectChanges();
			TestBed.flushEffects();

			const gl = store.snapshot.gl;
			expect(gl.getPixelRatio()).toBe(2);

			const setPixelRatioSpy = vi.spyOn(gl, 'setPixelRatio');
			const glSetSizeSpy = vi.spyOn(gl, 'setSize');
			setPixelRatioSpy.mockClear();
			glSetSizeSpy.mockClear();

			sceneGraphComponentRef.instance.portalState.set({
				size: { width: 256, height: 128, top: 0, left: 0 },
				viewport: { ...store.snapshot.viewport, dpr: 0.5 },
			});
			sceneGraphComponentRef.instance.showPortal.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			const glSize = gl.getSize(new THREE.Vector2());
			expect(sceneGraphComponentRef.instance.portalComposer()).toBeDefined();
			expect(gl.getPixelRatio()).toBe(2);
			expect(glSize.width).toBe(800);
			expect(glSize.height).toBe(600);
			expect(setPixelRatioSpy).not.toHaveBeenCalled();
			expect(glSetSizeSpy).not.toHaveBeenCalled();
		});
	});

	describe('ref-counted toneMapping and autoClear guards', () => {
		it('sets gl.toneMapping to NoToneMapping and gl.autoClear to false while active and restores originals on destroy', () => {
			@Component({
				template: `
					@if (mounted()) {
						<ngtp-effect-composer />
					}
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mounted = signal(false);
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

			const gl = store.snapshot.gl;
			gl.toneMapping = THREE.ACESFilmicToneMapping;
			gl.autoClear = true;

			sceneGraphComponentRef.instance.mounted.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.NoToneMapping);
			expect(gl.autoClear).toBe(false);

			sceneGraphComponentRef.instance.mounted.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
			expect(gl.autoClear).toBe(true);
		});

		it('does not hold toneMapping or autoClear guards when enabled is false even though EffectComposer ran', () => {
			@Component({
				template: `
					@if (mounted()) {
						<ngtp-effect-composer #composer [options]="{ enabled: false }" />
					}
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mounted = signal(false);
				composer = viewChild<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

			const gl = store.snapshot.gl;
			gl.toneMapping = THREE.ACESFilmicToneMapping;
			gl.autoClear = true;

			sceneGraphComponentRef.instance.mounted.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(sceneGraphComponentRef.instance.composer()?.effectComposer()).toBeDefined();
			expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
			expect(gl.autoClear).toBe(true);
		});

		it('ref-counts guards across two composers sharing one WebGLRenderer', () => {
			@Component({
				template: `
					@if (first()) {
						<ngtp-effect-composer />
					}
					@if (second()) {
						<ngtp-effect-composer />
					}
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				first = signal(false);
				second = signal(false);
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

			const gl = store.snapshot.gl;
			gl.toneMapping = THREE.ACESFilmicToneMapping;
			gl.autoClear = true;

			sceneGraphComponentRef.instance.first.set(true);
			sceneGraphComponentRef.instance.second.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.NoToneMapping);
			expect(gl.autoClear).toBe(false);

			sceneGraphComponentRef.instance.first.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.NoToneMapping);
			expect(gl.autoClear).toBe(false);

			sceneGraphComponentRef.instance.second.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.ACESFilmicToneMapping);
			expect(gl.autoClear).toBe(true);
		});

		it('does not clobber user changes to gl.toneMapping or gl.autoClear made while guarded', () => {
			@Component({
				template: `
					@if (mounted()) {
						<ngtp-effect-composer />
					}
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mounted = signal(false);
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

			const gl = store.snapshot.gl;
			gl.toneMapping = THREE.ACESFilmicToneMapping;
			gl.autoClear = false;

			sceneGraphComponentRef.instance.mounted.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.NoToneMapping);
			expect(gl.autoClear).toBe(false);

			gl.toneMapping = THREE.ReinhardToneMapping;
			gl.autoClear = true;

			sceneGraphComponentRef.instance.mounted.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(gl.toneMapping).toBe(THREE.ReinhardToneMapping);
			expect(gl.autoClear).toBe(true);
		});

		it('preserves external gl.autoClear mutation across composer reconstruction and destroy', () => {
			@Component({
				template: `
					@if (mounted()) {
						<ngtp-effect-composer #composer [options]="{ multisampling: multisampling() }" />
					}
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mounted = signal(false);
				multisampling = signal(8);
				composer = viewChild<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, store, destroy } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const gl = store.snapshot.gl;
			gl.autoClear = false;

			host.mounted.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			const initialComposer = host.composer()?.effectComposer();
			expect(initialComposer).toBeDefined();
			expect(gl.autoClear).toBe(false);

			// user externally mutates gl.autoClear while composer is active
			gl.autoClear = true;

			// trigger composer reconstruction (multisampling 8 -> 4)
			host.multisampling.set(4);
			fixture.detectChanges();
			TestBed.flushEffects();

			const rebuiltComposer = host.composer()?.effectComposer();
			expect(rebuiltComposer).toBeDefined();
			expect(rebuiltComposer).not.toBe(initialComposer);
			expect(gl.autoClear).toBe(true);

			destroy();
			expect(gl.autoClear).toBe(true);
		});

		it('restores gl.autoClear in finally when composer.render throws during beforeRender', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ autoClear: true }" />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, store, advance } = createPostprocessingTestBed(HostScene);

			const gl = store.snapshot.gl;
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			expect(gl.autoClear).toBe(false);

			vi.spyOn(composer, 'render').mockImplementation(() => {
				expect(gl.autoClear).toBe(true);
				throw new Error('render boom');
			});

			await expect(advance(1, 0.016)).rejects.toThrow('render boom');
			expect(gl.autoClear).toBe(false);
		});
	});

	describe('template ordering and spurious rebuild prevention', () => {
		it('preserves exact template order when a middle effect is recreated', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-noise #noise />
						<ngtp-bloom #bloom [options]="bloomOptions()" />
						<ngtp-vignette #vignette />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBloom, NgtpNoise, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				bloomOptions = signal({ mipmapBlur: false });
				composer = viewChild.required<NgtpEffectComposer>('composer');
				noise = viewChild.required<NgtpNoise>('noise');
				bloom = viewChild.required<NgtpBloom>('bloom');
				vignette = viewChild.required<NgtpVignette>('vignette');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const initialNoise = host.noise().effectRef()?.nativeElement;
			const initialBloom = host.bloom().effectRef()?.nativeElement;
			const initialVignette = host.vignette().effectRef()?.nativeElement;

			const getFirstEffectPassEffects = () => {
				const pass = host
					.composer()
					.effectComposer()
					.passes.find((p): p is EffectPass => p instanceof EffectPass);
				return pass ? getPassEffects(pass) : [];
			};

			expect(getFirstEffectPassEffects()).toEqual([initialNoise, initialBloom, initialVignette]);

			host.bloomOptions.set({ mipmapBlur: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			const replacedBloom = host.bloom().effectRef()?.nativeElement;
			expect(replacedBloom).not.toBe(initialBloom);
			expect(getFirstEffectPassEffects()).toEqual([initialNoise, replacedBloom, initialVignette]);
		});

		it('preserves EffectPass identity across opacity and blendFunction updates on a child effect', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-noise [opacity]="opacity()" [blendFunction]="blendFunction()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpNoise],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				opacity = signal(0.3);
				blendFunction = signal(BlendFunction.OVERLAY);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const getPass = () =>
				host
					.composer()
					.effectComposer()
					.passes.find((p): p is EffectPass => p instanceof EffectPass);

			const initialPass = getPass();
			expect(initialPass).toBeDefined();

			host.opacity.set(0.8);
			host.blendFunction.set(BlendFunction.MULTIPLY);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(getPass()).toBe(initialPass);
		});

		it('reconciles passes cleanly when requestRebuild() is invoked', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-vignette />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const composerComp = sceneGraphComponentRef.instance.composer();
			const getPass = () =>
				composerComp.effectComposer().passes.find((p): p is EffectPass => p instanceof EffectPass);

			const initialPass = getPass();
			expect(initialPass).toBeDefined();
			const disposeSpy = initialPass ? vi.spyOn(initialPass, 'dispose') : vi.fn();

			composerComp.requestRebuild();
			TestBed.flushEffects();

			const rebuiltPass = getPass();
			expect(rebuiltPass).toBeDefined();
			expect(rebuiltPass).not.toBe(initialPass);
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('preserves template order across non-Three wrapper components, DOM elements, and @if anchors', () => {
			@Component({
				selector: 'custom-effect-wrapper',
				template: `
					<ng-content />
				`,
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class CustomEffectWrapper {}

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ mergeMode: 'none' }">
						<custom-effect-wrapper>
							<ngtp-noise #noise />
						</custom-effect-wrapper>
						@if (showMiddle()) {
							<div>
								<ngtp-bloom #bloom [options]="bloomOptions()" />
							</div>
						}
						<ngtp-vignette #vignette />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpBloom, NgtpNoise, NgtpVignette, CustomEffectWrapper],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showMiddle = signal(true);
				bloomOptions = signal({ mipmapBlur: false });
				composer = viewChild.required<NgtpEffectComposer>('composer');
				noise = viewChild.required<NgtpNoise>('noise');
				bloom = viewChild<NgtpBloom>('bloom');
				vignette = viewChild.required<NgtpVignette>('vignette');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const getOrderedEffects = () =>
				host
					.composer()
					.effectComposer()
					.passes.filter((p): p is EffectPass => p instanceof EffectPass)
					.flatMap((p) => getPassEffects(p));

			const initialMiddle = host.bloom()?.effectRef()?.nativeElement;
			expect(getOrderedEffects()).toEqual([
				host.noise().effectRef()?.nativeElement,
				initialMiddle,
				host.vignette().effectRef()?.nativeElement,
			]);

			// recreate middle effect wrapped in a DOM element
			host.bloomOptions.set({ mipmapBlur: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			const replacedMiddle = host.bloom()?.effectRef()?.nativeElement;
			expect(replacedMiddle).not.toBe(initialMiddle);
			expect(getOrderedEffects()).toEqual([
				host.noise().effectRef()?.nativeElement,
				replacedMiddle,
				host.vignette().effectRef()?.nativeElement,
			]);

			// toggle @if off and back on: middle effect returns between noise and vignette
			host.showMiddle.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(getOrderedEffects()).toEqual([
				host.noise().effectRef()?.nativeElement,
				host.vignette().effectRef()?.nativeElement,
			]);

			host.showMiddle.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(getOrderedEffects()).toEqual([
				host.noise().effectRef()?.nativeElement,
				host.bloom()?.effectRef()?.nativeElement,
				host.vignette().effectRef()?.nativeElement,
			]);
		});
	});

	describe('terminal NgtpN8AO and trailing CopyPass interaction', () => {
		it('disables trailing CopyPass when terminal NgtpN8AO is enabled and dispatches real composer.render accurately on toggle', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-n8ao [enabled]="ao()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpN8AO],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				ao = signal(true);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const passes = composer.passes;
			const renderPass = passes[0];
			const trailingCopyPass = passes[passes.length - 1];
			const n8aoPass = passes[passes.length - 2];

			expect(trailingCopyPass).toBeInstanceOf(CopyPass);
			expect(host.composer().groupPasses.has(n8aoPass)).toBe(true);

			// enabled terminal pass renders directly to screen and disables trailing CopyPass (no double-sRGB)
			expect(n8aoPass.enabled).toBe(true);
			expect(n8aoPass.renderToScreen).toBe(true);
			expect(trailingCopyPass.enabled).toBe(false);
			expect(trailingCopyPass.renderToScreen).toBe(false);

			const n8aoRenderStates: boolean[] = [];
			const copyRenderStates: boolean[] = [];
			vi.spyOn(composer as unknown as { blitDepthBuffer: () => void }, 'blitDepthBuffer').mockImplementation(
				() => undefined,
			);
			vi.spyOn(renderPass, 'render').mockImplementation(() => undefined);
			const n8aoRenderSpy = vi.spyOn(n8aoPass, 'render').mockImplementation(() => {
				n8aoRenderStates.push(n8aoPass.renderToScreen);
			});
			const copyRenderSpy = vi.spyOn(trailingCopyPass, 'render').mockImplementation(() => {
				copyRenderStates.push(trailingCopyPass.renderToScreen);
			});

			// real composer.render(0.016) with N8AO enabled
			await advance(1, 0.016);

			expect(n8aoRenderSpy).toHaveBeenCalledTimes(1);
			expect(n8aoRenderStates).toEqual([true]);
			expect(copyRenderSpy).not.toHaveBeenCalled();

			// disabling terminal pass activates trailing CopyPass on render tick (no blank screen)
			n8aoRenderSpy.mockClear();
			copyRenderSpy.mockClear();
			n8aoRenderStates.length = 0;
			copyRenderStates.length = 0;

			host.ao.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			await advance(1, 0.016);

			expect(n8aoPass.enabled).toBe(false);
			expect(n8aoPass.renderToScreen).toBe(false);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);
			expect(n8aoRenderSpy).not.toHaveBeenCalled();
			expect(copyRenderSpy).toHaveBeenCalledTimes(1);
			expect(copyRenderStates).toEqual([true]);
		});

		it('handles any custom terminal pass registered in composer.groupPasses identically', async () => {
			@Component({
				selector: 'test-registered-pass',
				template: `
					<ngt-primitive *args="[pass]" />
				`,
				imports: [NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class RegisteredTerminalPass {
				private composer = inject(NgtpEffectComposer);
				readonly pass = new BorrowedUserPass();

				constructor() {
					this.composer.groupPasses.add(this.pass);
				}
			}

			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<test-registered-pass #terminal />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, RegisteredTerminalPass],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				terminal = viewChild.required<RegisteredTerminalPass>('terminal');
			}

			const { sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const terminalPass = host.terminal().pass;
			const trailingCopyPass = composer.passes[composer.passes.length - 1];

			expect(trailingCopyPass).toBeInstanceOf(CopyPass);
			expect(terminalPass.renderToScreen).toBe(true);
			expect(trailingCopyPass.enabled).toBe(false);

			terminalPass.enabled = false;
			vi.spyOn(composer, 'render').mockImplementation(() => undefined);
			await advance(1, 0.016);

			expect(terminalPass.renderToScreen).toBe(false);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);

			terminalPass.dispose();
		});
	});

	describe('reconciliation, depth survival, and generation replacement regressions', () => {
		it('reused group pass keeps the active composer depthTexture when a preceding depth effect is removed', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ depthBuffer: true }">
						@if (showDepth()) {
							<ngtp-depth />
						}
						<ngtp-effect-group>
							<ngtp-depth-of-field #dof />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepth, NgtpEffectGroup, NgtpDepthOfField],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showDepth = signal(true);
				composer = viewChild.required<NgtpEffectComposer>('composer');
				dof = viewChild.required<NgtpDepthOfField>('dof');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composerComp = host.composer();
			const composer = composerComp.effectComposer();

			const findGroupPass = () =>
				composer.passes.find(
					(p): p is GeneratedEffectPass =>
						p instanceof GeneratedEffectPass && composerComp.groupPasses.has(p),
				);

			const getComposerDepthTexture = () =>
				(composer as unknown as { stableDepthTexture: THREE.DepthTexture | null }).stableDepthTexture;

			const initialGroupPass = findGroupPass();
			const initialDepthTexture = getComposerDepthTexture();
			expect(initialGroupPass).toBeDefined();
			expect(initialDepthTexture).toBeInstanceOf(THREE.DepthTexture);
			expect(initialGroupPass?.getDepthTexture()).toBe(initialDepthTexture);

			// remove preceding <ngtp-depth /> and trigger reconciliation
			host.showDepth.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			const survivingGroupPass = findGroupPass();
			const currentDepthTexture = getComposerDepthTexture();
			expect(survivingGroupPass).toBe(initialGroupPass);
			expect(currentDepthTexture).toBeInstanceOf(THREE.DepthTexture);
			expect(survivingGroupPass?.getDepthTexture()).toBe(currentDepthTexture);
			expect(host.dof().effect().cocMaterial.uniforms['depthBuffer']?.value).toBe(currentDepthTexture);
		});

		it('borrowed user EffectPass receives current non-null composer stableDepthTexture when a preceding depth effect is removed', () => {
			const camera = new THREE.PerspectiveCamera();
			const dofEffect = new DepthOfFieldEffect(camera);
			const userEffectPass = new EffectPass(camera, dofEffect);

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ depthBuffer: true }">
						@if (showDepth()) {
							<ngtp-depth />
						}
						<ngt-primitive *args="[userEffectPass]" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepth, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showDepth = signal(true);
				userEffectPass = userEffectPass;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const getComposerDepthTexture = () =>
				(composer as unknown as { stableDepthTexture: THREE.DepthTexture | null }).stableDepthTexture;

			const initialDepthTexture = getComposerDepthTexture();
			expect(initialDepthTexture).toBeInstanceOf(THREE.DepthTexture);
			expect(userEffectPass.getDepthTexture()).toBe(initialDepthTexture);
			expect(dofEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(initialDepthTexture);

			host.showDepth.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			const currentDepthTexture = getComposerDepthTexture();
			expect(currentDepthTexture).toBeInstanceOf(THREE.DepthTexture);
			expect(currentDepthTexture).not.toBe(initialDepthTexture);
			expect(userEffectPass.getDepthTexture()).toBe(currentDepthTexture);
			expect(dofEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(currentDepthTexture);

			userEffectPass.dispose();
		});

		it('preserves caller-supplied depthTexture on a borrowed EffectPass when composer has no depth texture', () => {
			const customCamera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
			const customDepthTexture = new THREE.DepthTexture(64, 64);
			const dofEffect = new DepthOfFieldEffect(customCamera);
			const userEffectPass = new EffectPass(customCamera, dofEffect);
			userEffectPass.setDepthTexture(customDepthTexture);

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: multisampling() }">
						@if (showVignette()) {
							<ngtp-vignette />
						}
						<ngt-primitive *args="[userEffectPass]" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpVignette, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showVignette = signal(true);
				multisampling = signal(8);
				userEffectPass = userEffectPass;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			expect(
				(composer as unknown as { stableDepthTexture?: THREE.Texture | null }).stableDepthTexture,
			).toBeNull();
			expect(userEffectPass.getDepthTexture()).toBe(customDepthTexture);

			// trigger pass reconciliation while composer has no depth texture
			host.showVignette.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(userEffectPass.getDepthTexture()).toBe(customDepthTexture);

			// trigger composer generation replacement while composer has no depth texture
			host.multisampling.set(4);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(userEffectPass.getDepthTexture()).toBe(customDepthTexture);

			fixture.destroy();
			expect(userEffectPass.getDepthTexture()).toBe(customDepthTexture);

			userEffectPass.dispose();
			customDepthTexture.dispose();
		});

		it('disposes earlier flushed GeneratedEffectPasses and leaves zero retained change listeners when a later Effect throws in getFragmentShader()', () => {
			class ThrowingShaderEffect extends Effect {
				constructor() {
					super(
						'ThrowingShaderEffect',
						'void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) { outputColor = inputColor; }',
					);
				}

				override getFragmentShader(): string {
					throw new Error('getFragmentShader boom');
				}
			}

			const separatorPass = new BorrowedUserPass();
			const throwingEffect = new ThrowingShaderEffect();

			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-vignette #vignette />
						<ngt-primitive *args="[separatorPass]" />
						@if (showThrowing()) {
							<ngt-primitive *args="[throwingEffect]" />
						}
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpVignette, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				showThrowing = signal(false);
				separatorPass = separatorPass;
				throwingEffect = throwingEffect;
				composer = viewChild.required<NgtpEffectComposer>('composer');
				vignette = viewChild.required<NgtpVignette>('vignette');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const vignetteEffect = host.vignette().effectRef()?.nativeElement;
			expect(vignetteEffect).toBeDefined();
			if (!vignetteEffect) return;

			const generatedDisposeSpy = vi.spyOn(GeneratedEffectPass.prototype, 'dispose');
			const generatedRecompileSpy = vi.spyOn(GeneratedEffectPass.prototype, 'recompile');
			const separatorDisposeSpy = vi.spyOn(separatorPass, 'dispose');

			host.showThrowing.set(true);
			expect(() => {
				fixture.detectChanges();
				TestBed.flushEffects();
			}).toThrow('getFragmentShader boom');

			// 1 dispose for the previous pass during rollbackAndCleanup + 1 dispose for the flushed pass inside partitionEffects catch
			expect(generatedDisposeSpy).toHaveBeenCalledTimes(2);
			expect(separatorDisposeSpy).not.toHaveBeenCalled();

			const retainedListeners =
				(vignetteEffect as unknown as { _listeners?: { change?: unknown[] } })._listeners?.change ?? [];
			expect(retainedListeners).toHaveLength(0);

			generatedRecompileSpy.mockClear();
			vignetteEffect.blendMode.setBlendFunction(BlendFunction.ADD);
			expect(generatedRecompileSpy).not.toHaveBeenCalled();

			separatorPass.dispose();
			throwingEffect.dispose();
		});

		it('recovers cleanly after a failed mergeMode reconciliation with no orphaned listeners or stray passes', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ mergeMode: mergeMode() }">
						<ngtp-glitch #glitch />
						<ngtp-tilt-shift2 #tiltShift />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGlitch, NgtpTiltShift2],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mergeMode = signal<NgtpEffectComposerMergeMode>('auto');
				composer = viewChild.required<NgtpEffectComposer>('composer');
				glitch = viewChild.required<NgtpGlitch>('glitch');
				tiltShift = viewChild.required<NgtpTiltShift2>('tiltShift');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const glitchEffect = host.glitch().effect();
			const tiltShiftEffect = host.tiltShift().effectRef()?.nativeElement;
			expect(tiltShiftEffect).toBeDefined();
			if (!tiltShiftEffect) return;

			const initialEffectPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
			expect(initialEffectPasses).toHaveLength(2);
			const deadPassRecompiles = initialEffectPasses.map((p) => vi.spyOn(p, 'recompile'));

			// switch to incompatible mergeMode 'all' -> throws in postprocessing
			host.mergeMode.set('all');
			expect(() => {
				fixture.detectChanges();
				TestBed.flushEffects();
			}).toThrow(/incompatible with convolution/i);

			// recover by switching back to 'auto'
			host.mergeMode.set('auto');
			expect(() => {
				fixture.detectChanges();
				TestBed.flushEffects();
			}).not.toThrow();

			const recoveredPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
			expect(recoveredPasses).toHaveLength(2);
			expect(composer.passes).toHaveLength(3); // RenderPass + 2 EffectPasses (zero stray passes)
			expect(getPassEffects(recoveredPasses[0])).toEqual([glitchEffect]);
			expect(getPassEffects(recoveredPasses[1])).toEqual([tiltShiftEffect]);

			// updating blend modes must not throw or notify any retired dead passes
			for (const spy of deadPassRecompiles) {
				spy.mockClear();
			}
			const liveRecompile0 = vi.spyOn(recoveredPasses[0], 'recompile');
			const liveRecompile1 = vi.spyOn(recoveredPasses[1], 'recompile');

			expect(() => {
				glitchEffect.blendMode.setBlendFunction(BlendFunction.ADD);
				tiltShiftEffect.blendMode.setBlendFunction(BlendFunction.ADD);
			}).not.toThrow();

			for (const spy of deadPassRecompiles) {
				expect(spy).not.toHaveBeenCalled();
			}
			expect(liveRecompile0).toHaveBeenCalledTimes(1);
			expect(liveRecompile1).toHaveBeenCalledTimes(1);
		});

		it('disposes the aborted EffectComposer cleanly when a custom renderPass factory throws', () => {
			const disposeSpy = vi.spyOn(EffectComposer.prototype, 'dispose');
			const throwingFactory = vi.fn(() => {
				throw new Error('renderPass factory boom');
			});

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ renderPass: factory }" />
				`,
				imports: [NgtpEffectComposer],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				factory = throwingFactory;
			}

			expect(() => {
				createPostprocessingTestBed(HostScene);
			}).toThrow('renderPass factory boom');

			expect(throwingFactory).toHaveBeenCalledTimes(1);
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('preserves group and N8AO passes across composer generation replacement and handles dynamic autoRenderToScreen toggles', () => {
			@Component({
				template: `
					<ngtp-effect-composer
						#composer
						[options]="{ multisampling: multisampling(), autoRenderToScreen: autoRenderToScreen() }"
					>
						<ngtp-effect-group>
							<ngtp-vignette />
						</ngtp-effect-group>
						<ngtp-n8ao />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette, NgtpN8AO],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				multisampling = signal(8);
				autoRenderToScreen = signal(true);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composerComp = host.composer();
			const oldComposer = composerComp.effectComposer();

			const groupPass = oldComposer.passes.find(
				(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
			);
			const n8aoPass = oldComposer.passes[oldComposer.passes.length - 2];
			const initialCopyPass = oldComposer.passes[oldComposer.passes.length - 1];

			expect(groupPass).toBeDefined();
			expect(n8aoPass).toBeDefined();
			expect(composerComp.groupPasses.has(n8aoPass)).toBe(true);
			expect(initialCopyPass).toBeInstanceOf(CopyPass);

			const oldComposerDispose = vi.spyOn(oldComposer, 'dispose');
			const groupPassDispose = groupPass ? vi.spyOn(groupPass, 'dispose') : vi.fn();
			const n8aoPassDispose = vi.spyOn(n8aoPass, 'dispose');

			// replace composer generation (multisampling 8 -> 4)
			host.multisampling.set(4);
			fixture.detectChanges();
			TestBed.flushEffects();

			const newComposer = composerComp.effectComposer();
			expect(newComposer).not.toBe(oldComposer);
			expect(oldComposerDispose).toHaveBeenCalledTimes(1);
			expect(groupPassDispose).not.toHaveBeenCalled();
			expect(n8aoPassDispose).not.toHaveBeenCalled();
			expect(newComposer.passes).toContain(groupPass);
			expect(newComposer.passes).toContain(n8aoPass);
			expect(newComposer.passes[newComposer.passes.length - 1]).toBeInstanceOf(CopyPass);
			expect(n8aoPass.renderToScreen).toBe(true);
			expect(groupPass?.renderToScreen).toBe(false);

			// toggle autoRenderToScreen: true -> false
			host.autoRenderToScreen.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(composerComp.effectComposer()).toBe(newComposer);
			expect(newComposer.autoRenderToScreen).toBe(false);
			expect(newComposer.passes.some((p) => p instanceof CopyPass)).toBe(false);
			for (const pass of newComposer.passes) {
				expect(pass.renderToScreen).toBe(false);
			}

			// toggle autoRenderToScreen: false -> true
			host.autoRenderToScreen.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(composerComp.effectComposer()).toBe(newComposer);
			expect(newComposer.autoRenderToScreen).toBe(true);
			const restoredCopyPass = newComposer.passes[newComposer.passes.length - 1];
			expect(restoredCopyPass).toBeInstanceOf(CopyPass);
			expect(restoredCopyPass.enabled).toBe(false);
			expect(restoredCopyPass.renderToScreen).toBe(false);
			expect(n8aoPass.renderToScreen).toBe(true);
			expect(groupPass?.renderToScreen).toBe(false);
			expect(newComposer.passes[0].renderToScreen).toBe(false);
		});

		it('excludes auxiliary normalPass and downSamplingPass from screen output when standalone child passes are disabled and syncs needsDepthBlit', async () => {
			const standalonePass = new BorrowedUserPass();
			standalonePass.enabled = false;

			@Component({
				template: `
					<ngtp-effect-composer
						#composer
						[options]="{
							enableNormalPass: true,
							resolutionScale: 0.5,
							autoRenderToScreen: autoRenderToScreen(),
						}"
					>
						<ngt-primitive *args="[standalonePass]" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				autoRenderToScreen = signal(true);
				standalonePass = standalonePass;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composerComp = host.composer();
			const composer = composerComp.effectComposer();
			const renderPass = composer.passes[0] as Pass & { needsDepthBlit?: boolean };
			const normalPass = composerComp.normalPass();
			const downSamplingPass = composerComp.downSamplingPass();

			expect(normalPass).not.toBeNull();
			expect(downSamplingPass).not.toBeNull();

			// with only a disabled standalone child pass, auxiliary passes must stay disabled and never render to screen
			expect(normalPass?.enabled).toBe(false);
			expect(downSamplingPass?.enabled).toBe(false);
			expect(normalPass?.renderToScreen).toBe(false);
			expect(downSamplingPass?.renderToScreen).toBe(false);
			expect(standalonePass.renderToScreen).toBe(false);
			expect(renderPass.renderToScreen).toBe(true);
			expect(renderPass.needsDepthBlit).toBe(false);

			// switching directly to offscreen (autoRenderToScreen: false) from disabled-child state restores needsDepthBlit false -> true
			host.autoRenderToScreen.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(normalPass?.enabled).toBe(false);
			expect(downSamplingPass?.enabled).toBe(false);
			expect(renderPass.renderToScreen).toBe(false);
			expect(renderPass.needsDepthBlit).toBe(true);

			// re-enabling standalone pass while offscreen keeps auxiliary passes enabled
			standalonePass.enabled = true;
			const renderSpy = vi.spyOn(composer, 'render').mockImplementation(() => undefined);
			await advance(1, 0.016);

			expect(renderSpy).toHaveBeenCalled();
			expect(normalPass?.enabled).toBe(true);
			expect(downSamplingPass?.enabled).toBe(true);
			expect(renderPass.renderToScreen).toBe(false);
			expect(renderPass.needsDepthBlit).toBe(true);

			// switching back to autoRenderToScreen: true routes screen output to the enabled standalone pass
			host.autoRenderToScreen.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(normalPass?.enabled).toBe(true);
			expect(downSamplingPass?.enabled).toBe(true);
			expect(normalPass?.renderToScreen).toBe(false);
			expect(downSamplingPass?.renderToScreen).toBe(false);
			expect(renderPass.renderToScreen).toBe(false);
			expect(renderPass.needsDepthBlit).toBe(true);
			expect(standalonePass.renderToScreen).toBe(true);

			// disabling all passes including renderPass under autoRenderToScreen: true clears all renderToScreen flags
			standalonePass.enabled = false;
			renderPass.enabled = false;
			await advance(1, 0.016);

			for (const pass of composer.passes) {
				expect(pass.renderToScreen).toBe(false);
			}
			expect(normalPass?.enabled).toBe(false);
			expect(downSamplingPass?.enabled).toBe(false);

			standalonePass.dispose();
		});

		it('disables trailing CopyPass and clears renderToScreen when all upstream passes including renderPass are disabled', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-effect-group [enabled]="groupEnabled()">
							<ngtp-vignette />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				groupEnabled = signal(false);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const renderPass = composer.passes[0];
			const trailingCopyPass = composer.passes[composer.passes.length - 1] as CopyPass;
			expect(trailingCopyPass).toBeInstanceOf(CopyPass);

			// with renderPass enabled and terminal group disabled, trailingCopyPass stays enabled as fallback
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);

			// disabling renderPass too leaves zero enabled upstream passes -> trailingCopyPass must disable and clear renderToScreen
			renderPass.enabled = false;
			vi.spyOn(composer, 'render').mockImplementation(() => undefined);
			await advance(1, 0.016);

			expect(trailingCopyPass.enabled).toBe(false);
			for (const pass of composer.passes) {
				expect(pass.renderToScreen).toBe(false);
			}

			// re-enabling renderPass restores trailingCopyPass fallback; re-enabling group hands screen output back to group pass
			renderPass.enabled = true;
			await advance(1, 0.016);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);

			host.groupEnabled.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();
			await advance(1, 0.016);

			const groupPass = composer.passes[composer.passes.length - 2];
			expect(trailingCopyPass.enabled).toBe(false);
			expect(trailingCopyPass.renderToScreen).toBe(false);
			expect(groupPass.renderToScreen).toBe(true);
		});
	});
});
