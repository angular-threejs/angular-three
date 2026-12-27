import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CopyPass, Effect, EffectPass, Pass } from 'postprocessing';
import { vi } from 'vitest';
import { NgtpN8AO } from '../../n8ao/src/lib/n8ao';
import { NgtpEffectComposer } from './effect-composer';
import { NgtpEffectGroup } from './effect-group';
import { NgtpBloom } from './effects/bloom';
import { NgtpChromaticAberration } from './effects/chromatic-abberation';
import { NgtpNoise } from './effects/noise';
import { NgtpTiltShift2 } from './effects/tilt-shift-2';
import { NgtpVignette } from './effects/vignette';
import { createPostprocessingTestBed } from './test-utils';

vi.mock('maath', () =>
	// @ts-expect-error - load real maath ESM entrypoint to avoid CJS require('three') under three@0.187
	import('maath/dist/maath.esm.js'),
);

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

			// Real composer.render(0.016) with terminal group enabled
			await advance(1, 0.016);

			expect(groupRenderSpy).toHaveBeenCalledTimes(1);
			expect(groupRenderStates).toEqual([true]);
			expect(copyRenderSpy).not.toHaveBeenCalled();

			// Disable terminal group -> trailing CopyPass renders to screen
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

			// Re-enable terminal group -> group pass renders to screen again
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
					<ngtp-bloom #bloom [options]="bloomOptions()" />
					<ngtp-effect-group>
						<ngtp-noise #noise [options]="noiseOptions()" />
					</ngtp-effect-group>
					<ngtp-vignette #vignette />
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpBloom, NgtpNoise, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			bloomOptions = signal({ intensity: 1 });
			noiseOptions = signal({ premultiply: false });
			composer = viewChild.required<NgtpEffectComposer>('composer');
			bloom = viewChild.required<NgtpBloom>('bloom');
			noise = viewChild.required<NgtpNoise>('noise');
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

		expect(getOrderedEffects()).toEqual([
			host.bloom().effectRef()?.nativeElement,
			host.noise().effectRef()?.nativeElement,
			host.vignette().effectRef()?.nativeElement,
		]);

		// Recreate bloom before the group
		host.bloomOptions.set({ intensity: 2 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(getOrderedEffects()).toEqual([
			host.bloom().effectRef()?.nativeElement,
			host.noise().effectRef()?.nativeElement,
			host.vignette().effectRef()?.nativeElement,
		]);

		// Recreate noise inside the group
		host.noiseOptions.set({ premultiply: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(getOrderedEffects()).toEqual([
			host.bloom().effectRef()?.nativeElement,
			host.noise().effectRef()?.nativeElement,
			host.vignette().effectRef()?.nativeElement,
		]);
	});

	it('detaches and disposes retired group passes safely on child recreation and unmounts without double-disposing child Effects', async () => {
		@Component({
			template: `
				<ngtp-effect-composer #composer>
					@if (showGroup()) {
						<ngtp-effect-group>
							<ngtp-noise #noise [options]="noiseOptions()" />
							<ngtp-vignette #vignette />
						</ngtp-effect-group>
					}
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpNoise, NgtpVignette],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			showGroup = signal(true);
			noiseOptions = signal({ premultiply: false });
			composer = viewChild.required<NgtpEffectComposer>('composer');
			noise = viewChild<NgtpNoise>('noise');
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

		// Recreating noise inside the group detaches & disposes the retired pass before dispose runs, never re-adding it
		host.noiseOptions.set({ premultiply: true });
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

		// Unmounting the group detaches before disposing and child Effects dispose exactly once after microtask flush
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
							<ngtp-noise #innerNoise [options]="innerNoiseOptions()" />
						</ngtp-effect-group>
					</ngtp-effect-group>
				</ngtp-effect-composer>
			`,
			imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpVignette, NgtpN8AO, NgtpNoise],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			changeDetection: ChangeDetectionStrategy.OnPush,
		})
		class HostScene {
			outer = signal(true);
			inner = signal(true);
			ao = signal(true);
			innerNoiseOptions = signal({ premultiply: false });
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

		expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('ngtp-effect-group only supports Effect children'));
		expect(initialInnerPass).toBeDefined();

		// Outer group only mounts its direct Effect child; standalone Pass and nested group passes are ignored
		const outerPasses = composer.passes.filter((p): p is EffectPass => p instanceof EffectPass);
		expect(outerPasses).toHaveLength(1);
		expect(getPassEffects(outerPasses[0])).toEqual([outerVignetteEffect]);
		expect(composer.passes).not.toContain(n8aoPass);
		expect(composer.passes).not.toContain(initialInnerPass);

		// Toggling outer group must NOT overwrite standalone Pass or nested group pass enabled state
		host.outer.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(outerPasses[0].enabled).toBe(false);
		expect(n8aoPass.enabled).toBe(true);
		expect(initialInnerPass.enabled).toBe(true);

		// Recreating an effect inside the nested group must NOT reattach any disposed pass to the composer
		const initialInnerDispose = vi.spyOn(initialInnerPass, 'dispose');
		const addPassSpy = vi.spyOn(composer, 'addPass');

		host.innerNoiseOptions.set({ premultiply: true });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(initialInnerDispose).toHaveBeenCalledTimes(1);
		expect(addPassSpy).not.toHaveBeenCalledWith(initialInnerPass);
		expect(composer.passes).not.toContain(initialInnerPass);
		expect(composer.passes.filter((p): p is EffectPass => p instanceof EffectPass)).toEqual(outerPasses);
	});
});
