import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BlendFunction, CopyPass, Effect, EffectPass, Pass } from 'postprocessing';
import { vi } from 'vitest';
import { NgtpN8AO } from '../../n8ao/src/lib/n8ao';
import { NgtpEffectComposer, NgtpEffectComposerMergeMode } from './effect-composer';
import { NgtpEffectGroup } from './effect-group';
import { NgtpBloom } from './effects/bloom';
import { NgtpChromaticAberration } from './effects/chromatic-aberration';
import { NgtpGlitch } from './effects/glitch';
import { NgtpNoise } from './effects/noise';
import { NgtpTiltShift2 } from './effects/tilt-shift-2';
import { NgtpVignette } from './effects/vignette';
import { createPostprocessingTestBed } from './test-utils';

function getPassEffects(pass: EffectPass): readonly Effect[] {
	return (pass as unknown as { effects: readonly Effect[] }).effects;
}

describe('NgtpEffectGroup', () => {
	afterEach(() => vi.restoreAllMocks());

	it('mounts group passes into composer.passes on initial single-flush NgtTestBed.create without extra detectChanges', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-effect-group>
						<ngtp-vignette #vignette />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			composer = viewChild.required<NgtpEffectComposer>('composer');
			vignette = viewChild.required<NgtpVignette>('vignette');
		}

		const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const composer = host.composer().effectComposer();
		const effectPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
		const vignetteEffect = host.vignette().effectRef()?.nativeElement;

		expect(effectPasses).toHaveLength(1);
		expect(host.composer().groupPasses.has(effectPasses[0])).toBe(true);
		expect(getPassEffects(effectPasses[0])).toEqual([vignetteEffect]);
	});

	it('toggles pass.enabled on the exact same pass instance without pass recreation or shader recompile and invokes invalidate', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-effect-group [enabled]="enabled()">
						<ngtp-vignette />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			enabled = signal(true);
			composer = viewChild.required<NgtpEffectComposer>('composer');
		}

		const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const getGroupPass = () =>
			host
				.composer()
				.effectComposer()
				.passes.find((p): p is EffectPass => p instanceof EffectPass);

		const initialPass = getGroupPass();
		expect(initialPass).toBeDefined();
		expect(initialPass?.enabled).toBe(true);

		const recompileSpy = initialPass ? vi.spyOn(initialPass, 'recompile') : vi.fn();
		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');

		host.enabled.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(getGroupPass()).toBe(initialPass);
		expect(initialPass?.enabled).toBe(false);
		expect(recompileSpy).not.toHaveBeenCalled();
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		host.enabled.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(getGroupPass()).toBe(initialPass);
		expect(initialPass?.enabled).toBe(true);
		expect(recompileSpy).not.toHaveBeenCalled();
		expect(invalidateSpy).toHaveBeenCalledTimes(2);
	});

	describe('trailing CopyPass rules', () => {
		it('manages trailing CopyPass for a terminal group when autoRenderToScreen is true and dispatches real composer.render', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-effect-group [enabled]="enabled()">
							<ngtp-vignette />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				enabled = signal(true);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const renderPass = composer.passes[0];
			const groupPass = composer.passes[composer.passes.length - 2];
			const trailingCopyPass = composer.passes[composer.passes.length - 1];

			expect(groupPass).toBeInstanceOf(EffectPass);
			expect(trailingCopyPass).toBeInstanceOf(CopyPass);

			expect(groupPass.enabled).toBe(true);
			expect(groupPass.renderToScreen).toBe(true);
			expect(trailingCopyPass.enabled).toBe(false);
			expect(trailingCopyPass.renderToScreen).toBe(false);

			const groupRenderStates: boolean[] = [];
			const copyRenderStates: boolean[] = [];
			vi.spyOn(renderPass, 'render').mockImplementation(() => undefined);
			const groupRenderSpy = vi.spyOn(groupPass, 'render').mockImplementation(() => {
				groupRenderStates.push(groupPass.renderToScreen);
			});
			const copyRenderSpy = vi.spyOn(trailingCopyPass, 'render').mockImplementation(() => {
				copyRenderStates.push(trailingCopyPass.renderToScreen);
			});

			// real composer.render(0.016) with terminal group enabled
			await advance(1, 0.016);

			expect(groupRenderSpy).toHaveBeenCalledTimes(1);
			expect(groupRenderStates).toEqual([true]);
			expect(copyRenderSpy).not.toHaveBeenCalled();

			// disable terminal group -> trailing CopyPass renders to screen
			groupRenderSpy.mockClear();
			copyRenderSpy.mockClear();
			groupRenderStates.length = 0;
			copyRenderStates.length = 0;

			host.enabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			await advance(1, 0.016);

			expect(groupPass.enabled).toBe(false);
			expect(groupPass.renderToScreen).toBe(false);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);
			expect(groupRenderSpy).not.toHaveBeenCalled();
			expect(copyRenderSpy).toHaveBeenCalledTimes(1);
			expect(copyRenderStates).toEqual([true]);

			// re-enable terminal group -> group pass renders to screen again
			groupRenderSpy.mockClear();
			copyRenderSpy.mockClear();
			groupRenderStates.length = 0;
			copyRenderStates.length = 0;

			host.enabled.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();
			await advance(1, 0.016);

			expect(groupPass.enabled).toBe(true);
			expect(groupPass.renderToScreen).toBe(true);
			expect(trailingCopyPass.enabled).toBe(false);
			expect(trailingCopyPass.renderToScreen).toBe(false);
			expect(groupRenderSpy).toHaveBeenCalledTimes(1);
			expect(groupRenderStates).toEqual([true]);
			expect(copyRenderSpy).not.toHaveBeenCalled();
		});

		it('does not append a trailing CopyPass when the group is followed by another effect', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-effect-group>
							<ngtp-noise />
						</ngtp-effect-group>
						<ngtp-vignette />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpNoise, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const passes = sceneGraphComponentRef.instance.composer().effectComposer().passes;
			expect(passes.some((p) => p instanceof CopyPass)).toBe(false);
		});

		it('does not append a trailing CopyPass for a terminal group when autoRenderToScreen is false', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ autoRenderToScreen: false }">
						<ngtp-effect-group>
							<ngtp-vignette />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const passes = sceneGraphComponentRef.instance.composer().effectComposer().passes;
			expect(passes.some((p) => p instanceof CopyPass)).toBe(false);
		});
	});

	it('partitions multiple convolution effects inside a group with auto mode and toggles all passes via [enabled]', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-effect-group [enabled]="enabled()">
						<ngtp-tilt-shift2 />
						<ngtp-chromatic-aberration />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpTiltShift2, NgtpChromaticAberration],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			enabled = signal(true);
			composer = viewChild.required<NgtpEffectComposer>('composer');
		}

		const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const getEffectPasses = () =>
			host
				.composer()
				.effectComposer()
				.passes.filter((p): p is EffectPass => p instanceof EffectPass);

		const initialPasses = getEffectPasses();
		expect(initialPasses).toHaveLength(2);
		expect(initialPasses[0].enabled).toBe(true);
		expect(initialPasses[1].enabled).toBe(true);

		host.enabled.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		const afterToggle = getEffectPasses();
		expect(afterToggle).toEqual(initialPasses);
		expect(afterToggle[0].enabled).toBe(false);
		expect(afterToggle[1].enabled).toBe(false);
	});

	it('preserves template order when recreating a sibling outside or a child inside the group', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-bloom #outerBloom [options]="outerBloomOptions()" />
					<ngtp-effect-group>
						<ngtp-bloom #innerBloom [options]="innerBloomOptions()" />
					</ngtp-effect-group>
					<ngtp-vignette #vignette />
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpBloom, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			outerBloomOptions = signal({ mipmapBlur: false });
			innerBloomOptions = signal({ mipmapBlur: false });
			composer = viewChild.required<NgtpEffectComposer>('composer');
			outerBloom = viewChild.required<NgtpBloom>('outerBloom');
			innerBloom = viewChild.required<NgtpBloom>('innerBloom');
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

		const initialOuter = host.outerBloom().effectRef()?.nativeElement;
		const initialInner = host.innerBloom().effectRef()?.nativeElement;
		expect(getOrderedEffects()).toEqual([initialOuter, initialInner, host.vignette().effectRef()?.nativeElement]);

		// recreate bloom before the group
		host.outerBloomOptions.set({ mipmapBlur: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		const replacedOuter = host.outerBloom().effectRef()?.nativeElement;
		expect(replacedOuter).not.toBe(initialOuter);
		expect(getOrderedEffects()).toEqual([replacedOuter, initialInner, host.vignette().effectRef()?.nativeElement]);

		// recreate bloom inside the group
		host.innerBloomOptions.set({ mipmapBlur: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		const replacedInner = host.innerBloom().effectRef()?.nativeElement;
		expect(replacedInner).not.toBe(initialInner);
		expect(getOrderedEffects()).toEqual([replacedOuter, replacedInner, host.vignette().effectRef()?.nativeElement]);
	});

	it('detaches and disposes retired group passes safely on child recreation and unmounts without double-disposing child Effects', async () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					@if (showGroup()) {
						<ngtp-effect-group>
							<ngtp-bloom #bloom [options]="bloomOptions()" />
							<ngtp-vignette #vignette />
						</ngtp-effect-group>
					}
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpBloom, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			showGroup = signal(true);
			bloomOptions = signal({ mipmapBlur: false });
			composer = viewChild.required<NgtpEffectComposer>('composer');
			bloom = viewChild<NgtpBloom>('bloom');
			vignette = viewChild<NgtpVignette>('vignette');
		}

		const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const composer = host.composer().effectComposer();
		const getGroupPass = () => composer.passes.find((p): p is EffectPass => p instanceof EffectPass);

		const firstPass = getGroupPass();
		const vignetteEffect = host.vignette()?.effectRef()?.nativeElement;
		expect(firstPass).toBeDefined();
		expect(vignetteEffect).toBeDefined();
		if (!firstPass || !vignetteEffect) return;

		let firstPassAttachedAtDispose: boolean | null = null;
		const originalFirstDispose = firstPass.dispose.bind(firstPass);
		const firstPassDispose = vi.spyOn(firstPass, 'dispose').mockImplementation(() => {
			firstPassAttachedAtDispose = composer.passes.includes(firstPass);
			originalFirstDispose();
		});
		const addPassSpy = vi.spyOn(composer, 'addPass');
		const vignetteDispose = vi.spyOn(vignetteEffect, 'dispose');

		// recreating bloom inside the group detaches & disposes the retired pass before dispose runs, never re-adding it
		host.bloomOptions.set({ mipmapBlur: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		const secondPass = getGroupPass();
		expect(secondPass).toBeDefined();
		expect(secondPass).not.toBe(firstPass);
		expect(composer.passes).not.toContain(firstPass);
		expect(firstPassDispose).toHaveBeenCalledTimes(1);
		expect(firstPassAttachedAtDispose).toBe(false);
		expect(addPassSpy).not.toHaveBeenCalledWith(firstPass);
		expect(vignetteDispose).not.toHaveBeenCalled();

		if (!secondPass) return;

		// unmounting the group detaches before disposing and child Effects dispose exactly once after microtask flush
		let secondPassAttachedAtDispose: boolean | null = null;
		const originalSecondDispose = secondPass.dispose.bind(secondPass);
		const secondPassDispose = vi.spyOn(secondPass, 'dispose').mockImplementation(() => {
			secondPassAttachedAtDispose = composer.passes.includes(secondPass);
			originalSecondDispose();
		});
		addPassSpy.mockClear();

		host.showGroup.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(composer.passes).not.toContain(secondPass);
		expect(secondPassDispose).toHaveBeenCalledTimes(1);
		expect(secondPassAttachedAtDispose).toBe(false);
		expect(addPassSpy).not.toHaveBeenCalledWith(secondPass);

		destroy();
		await Promise.resolve();

		expect(vignetteDispose).toHaveBeenCalledTimes(1);
	});

	it('ignores nested groups and standalone Pass children with a dev warning without clobbering their enabled state or reattaching disposed passes', () => {
		const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-effect-group [enabled]="outer()">
						<ngtp-vignette #outerVignette />
						<ngtp-n8ao #aoComp [enabled]="ao()" />
						<ngtp-effect-group #innerGroup [enabled]="inner()">
							<ngtp-bloom #innerBloom [options]="innerBloomOptions()" />
						</ngtp-effect-group>
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette, NgtpN8AO, NgtpBloom],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			outer = signal(true);
			inner = signal(true);
			ao = signal(true);
			innerBloomOptions = signal({ mipmapBlur: false });
			composer = viewChild.required<NgtpEffectComposer>('composer');
			outerVignette = viewChild.required<NgtpVignette>('outerVignette');
			aoComp = viewChild.required<NgtpN8AO>('aoComp');
			innerGroup = viewChild.required<NgtpEffectGroup>('innerGroup');
		}

		const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const composer = host.composer().effectComposer();
		const outerVignetteEffect = host.outerVignette().effectRef()?.nativeElement;
		const n8aoPass = (host.aoComp() as unknown as { effect: () => Pass }).effect();
		const innerGroupSlot = (host.innerGroup() as unknown as { groupSlot: { passes: readonly Pass[] } }).groupSlot;
		const initialInnerPass = innerGroupSlot.passes[0];

		expect(warnSpy).toHaveBeenCalledWith(
			expect.stringContaining('ngtp-effect-group only supports Effect children'),
		);
		expect(initialInnerPass).toBeDefined();

		// outer group only mounts its direct Effect child; standalone Pass and nested group passes are ignored
		const outerPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
		expect(outerPasses).toHaveLength(1);
		expect(getPassEffects(outerPasses[0])).toEqual([outerVignetteEffect]);
		expect(composer.passes).not.toContain(n8aoPass);
		expect(composer.passes).not.toContain(initialInnerPass);

		// toggling outer group must NOT overwrite standalone Pass or nested group pass enabled state
		host.outer.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(outerPasses[0].enabled).toBe(false);
		expect(n8aoPass.enabled).toBe(true);
		expect(initialInnerPass.enabled).toBe(true);

		// recreating an effect inside the nested group must NOT reattach any disposed pass to the composer
		const initialInnerDispose = vi.spyOn(initialInnerPass, 'dispose');
		const addPassSpy = vi.spyOn(composer, 'addPass');

		host.innerBloomOptions.set({ mipmapBlur: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(initialInnerDispose).toHaveBeenCalledTimes(1);
		expect(addPassSpy).not.toHaveBeenCalledWith(initialInnerPass);
		expect(composer.passes).not.toContain(initialInnerPass);
		expect(composer.passes.filter((p): p is EffectPass => p instanceof EffectPass)).toEqual(outerPasses);
	});

	it('respects parent composer mergeMode reactively and repartitions passes without disposing child effects', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer [options]="{ mergeMode: mergeMode() }">
					<ngtp-effect-group [enabled]="enabled()">
						<ngtp-bloom #bloom />
						<ngtp-noise #noise />
						<ngtp-vignette #vignette />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpBloom, NgtpNoise, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			mergeMode = signal<NgtpEffectComposerMergeMode>('none');
			enabled = signal(true);
			composer = viewChild.required<NgtpEffectComposer>('composer');
			bloom = viewChild.required<NgtpBloom>('bloom');
			noise = viewChild.required<NgtpNoise>('noise');
			vignette = viewChild.required<NgtpVignette>('vignette');
		}

		const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

		const host = sceneGraphComponentRef.instance;
		const composerComp = host.composer();
		const composer = composerComp.effectComposer();

		const bloomEffect = host.bloom().effectRef()?.nativeElement;
		const noiseEffect = host.noise().effectRef()?.nativeElement;
		const vignetteEffect = host.vignette().effectRef()?.nativeElement;
		expect(bloomEffect).toBeDefined();
		expect(noiseEffect).toBeDefined();
		expect(vignetteEffect).toBeDefined();
		if (!bloomEffect || !noiseEffect || !vignetteEffect) return;

		// initial mergeMode: 'none' -> 3 separate EffectPasses inside the group
		const initialGroupPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(initialGroupPasses).toHaveLength(3);
		expect(getPassEffects(initialGroupPasses[0])).toEqual([bloomEffect]);
		expect(getPassEffects(initialGroupPasses[1])).toEqual([noiseEffect]);
		expect(getPassEffects(initialGroupPasses[2])).toEqual([vignetteEffect]);

		const bloomDispose = vi.spyOn(bloomEffect, 'dispose');
		const noiseDispose = vi.spyOn(noiseEffect, 'dispose');
		const vignetteDispose = vi.spyOn(vignetteEffect, 'dispose');
		const initialPassDisposes = initialGroupPasses.map((p) => vi.spyOn(p, 'dispose'));
		const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');

		// dynamically switch mergeMode: 'none' -> 'auto' -> merges into 1 EffectPass
		host.mergeMode.set('auto');
		fixture.detectChanges();
		TestBed.flushEffects();

		const autoGroupPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(autoGroupPasses).toHaveLength(1);
		expect(getPassEffects(autoGroupPasses[0])).toEqual([bloomEffect, noiseEffect, vignetteEffect]);
		for (const spy of initialPassDisposes) {
			expect(spy).toHaveBeenCalledTimes(1);
		}
		expect(bloomDispose).not.toHaveBeenCalled();
		expect(noiseDispose).not.toHaveBeenCalled();
		expect(vignetteDispose).not.toHaveBeenCalled();
		expect(invalidateSpy).toHaveBeenCalled();

		// dynamically switch mergeMode: 'auto' -> 'all' -> 1 EffectPass
		const autoPassDispose = vi.spyOn(autoGroupPasses[0], 'dispose');
		host.mergeMode.set('all');
		fixture.detectChanges();
		TestBed.flushEffects();

		const allGroupPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(allGroupPasses).toHaveLength(1);
		expect(getPassEffects(allGroupPasses[0])).toEqual([bloomEffect, noiseEffect, vignetteEffect]);
		expect(autoPassDispose).toHaveBeenCalledTimes(1);
		expect(bloomDispose).not.toHaveBeenCalled();
		expect(noiseDispose).not.toHaveBeenCalled();
		expect(vignetteDispose).not.toHaveBeenCalled();

		// switch back to 'none' while disabled -> 3 disabled passes
		host.enabled.set(false);
		host.mergeMode.set('none');
		fixture.detectChanges();
		TestBed.flushEffects();

		const splitAgainPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(splitAgainPasses).toHaveLength(3);
		expect(splitAgainPasses.every((p) => p.enabled === false)).toBe(true);
	});

	it('distinguishes mergeMode auto vs all inside a group for mainUv + convolution effects and recovers cleanly', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer [options]="{ mergeMode: mergeMode() }">
					<ngtp-effect-group>
						<ngtp-glitch #glitch />
						<ngtp-tilt-shift2 #tiltShift />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpGlitch, NgtpTiltShift2],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class SplitHostScene {
			mergeMode = signal<NgtpEffectComposerMergeMode>('auto');
			composer = viewChild.required<NgtpEffectComposer>('composer');
			glitch = viewChild.required<NgtpGlitch>('glitch');
			tiltShift = viewChild.required<NgtpTiltShift2>('tiltShift');
		}

		const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(SplitHostScene);
		const host = sceneGraphComponentRef.instance;
		const composerComp = host.composer();
		const composer = composerComp.effectComposer();

		const glitchEffect = host.glitch().effect();
		const tiltShiftEffect = host.tiltShift().effectRef()?.nativeElement;
		expect(glitchEffect).toBeDefined();
		expect(tiltShiftEffect).toBeDefined();
		if (!glitchEffect || !tiltShiftEffect) return;

		// under 'auto', mainUv (Glitch) + convolution (TiltShift2) splits into 2 passes
		const autoPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(autoPasses).toHaveLength(2);
		expect(getPassEffects(autoPasses[0])).toEqual([glitchEffect]);
		expect(getPassEffects(autoPasses[1])).toEqual([tiltShiftEffect]);

		const glitchDispose = vi.spyOn(glitchEffect, 'dispose');
		const tiltShiftDispose = vi.spyOn(tiltShiftEffect, 'dispose');

		// under 'all', group merges them unconditionally into 1 pass (postprocessing rejects mainUv + convolution)
		host.mergeMode.set('all');
		expect(() => {
			fixture.detectChanges();
			TestBed.flushEffects();
		}).toThrow(/incompatible with convolution/i);

		// failed group pass must have detached its effect change listeners (mutating blendMode must not throw)
		expect(() => {
			glitchEffect.blendMode.blendFunction = BlendFunction.ADD;
			tiltShiftEffect.blendMode.blendFunction = BlendFunction.ADD;
		}).not.toThrow();
		expect(glitchDispose).not.toHaveBeenCalled();
		expect(tiltShiftDispose).not.toHaveBeenCalled();

		// switching back to 'auto' recovers cleanly on the very first flush without re-throwing on the failed pass
		host.mergeMode.set('auto');
		expect(() => {
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		const recoveredPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(recoveredPasses).toHaveLength(2);
		expect(getPassEffects(recoveredPasses[0])).toEqual([glitchEffect]);
		expect(getPassEffects(recoveredPasses[1])).toEqual([tiltShiftEffect]);
	});

	it('regenerates an evicted grouped pass after a transient one-shot initialize failure on explicit composer.requestRebuild()', () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<ngtp-effect-group>
						<ngtp-vignette #vignette />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class RetryHostScene {
			composer = viewChild.required<NgtpEffectComposer>('composer');
			vignette = viewChild.required<NgtpVignette>('vignette');
		}

		const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(RetryHostScene);
		const host = sceneGraphComponentRef.instance;
		const composerComp = host.composer();
		const composer = composerComp.effectComposer();

		const vignetteEffect = host.vignette().effectRef()?.nativeElement;
		expect(vignetteEffect).toBeDefined();
		if (!vignetteEffect) return;

		const initialPass = composer.passes.find(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(initialPass).toBeDefined();
		if (!initialPass) return;

		const vignetteDispose = vi.spyOn(vignetteEffect, 'dispose');
		const passDispose = vi.spyOn(initialPass, 'dispose');
		const originalInitialize = vignetteEffect.initialize.bind(vignetteEffect);
		vi.spyOn(vignetteEffect, 'initialize').mockImplementationOnce(() => {
			throw new Error('transient init failure');
		});

		// first explicit rebuild hits transient failure -> failed pass is evicted and disposed without disposing child effect
		composerComp.requestRebuild();
		expect(() => {
			fixture.detectChanges();
			TestBed.flushEffects();
		}).toThrow('transient init failure');

		expect(passDispose).toHaveBeenCalledTimes(1);
		expect(vignetteDispose).not.toHaveBeenCalled();

		// stale listener must not fire after eviction
		expect(() => {
			vignetteEffect.blendMode.blendFunction = BlendFunction.ADD;
		}).not.toThrow();

		// restore normal initialization and call requestRebuild() with unchanged group inputs -> group regenerates pass cleanly
		vi.spyOn(vignetteEffect, 'initialize').mockImplementation(originalInitialize);
		composerComp.requestRebuild();
		expect(() => {
			fixture.detectChanges();
			TestBed.flushEffects();
		}).not.toThrow();

		const retriedPasses = composer.passes.filter(
			(p): p is EffectPass => p instanceof EffectPass && composerComp.groupPasses.has(p),
		);
		expect(retriedPasses).toHaveLength(1);
		expect(retriedPasses[0]).not.toBe(initialPass);
		expect(getPassEffects(retriedPasses[0])).toEqual([vignetteEffect]);
		expect(vignetteDispose).not.toHaveBeenCalled();
	});

	it('allows a projected child to call composer.requestRebuild() in its constructor before view init without throwing NG0951', () => {
		let constructorCalled = false;

		@Component({
			selector: 'early-rebuild-child',
			template: '',
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class EarlyRebuildChild {
			constructor() {
				const composer = inject(NgtpEffectComposer);
				composer.requestRebuild();
				constructorCalled = true;
			}
		}

		@Component({
			template: `
				<ngtp-effect-composer #composer>
					<early-rebuild-child />
					<ngtp-effect-group>
						<ngtp-vignette #vignette />
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette, EarlyRebuildChild],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class EarlyRebuildHostScene {
			composer = viewChild.required<NgtpEffectComposer>('composer');
			vignette = viewChild.required<NgtpVignette>('vignette');
		}

		const { sceneGraphComponentRef } = createPostprocessingTestBed(EarlyRebuildHostScene);
		expect(constructorCalled).toBe(true);

		const host = sceneGraphComponentRef.instance;
		const composer = host.composer().effectComposer();
		const effectPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
		expect(effectPasses).toHaveLength(1);
		expect(getPassEffects(effectPasses[0])).toEqual([host.vignette().effectRef()?.nativeElement]);
	});
});
