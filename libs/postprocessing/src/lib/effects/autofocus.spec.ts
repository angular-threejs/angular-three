import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DepthOfFieldEffect, DepthPickingPass, MaskFunction } from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpDepthPicking } from '../depth-picking';
import { NgtpEffectComposer } from '../effect-composer';
import { NgtpEffectGroup } from '../effect-group';
import { createPostprocessingTestBed } from '../test-utils';
import { AutofocusApi, AutofocusOptions, NgtpAutofocus } from './autofocus';

async function flushMicrotasks(ticks = 6): Promise<void> {
	for (let i = 0; i < ticks; i++) {
		await Promise.resolve();
	}
}

function stubWebGLRender(gl: THREE.WebGLRenderer): void {
	vi.spyOn(gl, 'setRenderTarget').mockImplementation(() => undefined);
	vi.spyOn(gl, 'render').mockImplementation(() => undefined);
	vi.spyOn(gl, 'clear').mockImplementation(() => undefined);
}

function mockDepthReadback(
	gl: THREE.WebGLRenderer,
	resolveBytes: (renderTarget: THREE.WebGLRenderTarget) => readonly [number, number, number, number],
) {
	stubWebGLRender(gl);
	return vi.spyOn(gl, 'readRenderTargetPixels').mockImplementation((renderTarget, _x, _y, _w, _h, buffer) => {
		const [r, g, b, a] = resolveBytes(renderTarget as THREE.WebGLRenderTarget);
		const target = buffer as Uint8Array;
		target[0] = r;
		target[1] = g;
		target[2] = b;
		target[3] = a;
	});
}

function getPassRenderTarget(pass: DepthPickingPass): THREE.WebGLRenderTarget {
	return (pass as unknown as { renderTarget: THREE.WebGLRenderTarget }).renderTarget;
}

describe('NgtpAutofocus', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('AutofocusApi, MaskFunction, and DOF identity stability', () => {
		it('exposes AutofocusApi, sets MULTIPLY_RGB_SET_ALPHA, preserves dofEffect across autofocus and live DOF options, and recreates with copied currentTarget on camera change', async () => {
			const nextCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0, camera: camera() }">
						<ngtp-autofocus #af [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				camera = signal<THREE.Camera | undefined>(undefined);
				options = signal<AutofocusOptions>({});
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			stubWebGLRender(store.snapshot.gl);
			const host = sceneGraphComponentRef.instance;
			const api: AutofocusApi = host.af();

			expect(api.hitpoint).toBeInstanceOf(THREE.Vector3);
			expect(api.dofEffect()).toBeInstanceOf(DepthOfFieldEffect);
			expect(typeof api.update).toBe('function');

			const initialDof = api.dofEffect();
			// MaskMaterial.maskFunction is setter-only in postprocessing@6.39 and writes MASK_FUNCTION define
			expect(initialDof.defines.get('MASK_FUNCTION')).toBe(MaskFunction.MULTIPLY_RGB_SET_ALPHA.toFixed(0));

			// changing all 5 autofocus-only options keeps the exact same DepthOfFieldEffect instance
			host.options.set({
				target: [2, 3, -4],
				mouse: true,
				debug: 0.5,
				manual: true,
				smoothTime: 0.5,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(api.dofEffect()).toBe(initialDof);

			// apply explicit target onto currentTarget / dof.target
			host.options.set({
				target: [2, 3, -4],
				mouse: false,
				debug: 0.25,
				manual: false,
				smoothTime: 0,
			});
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(api.dofEffect()).toBe(initialDof);

			await advance(1, 0.016);
			expect(initialDof.target?.toArray()).toEqual([2, 3, -4]);

			// changing a live DOF option updates dofEffect in place without disposing
			const disposeSpy = vi.spyOn(initialDof, 'dispose');
			host.options.set({
				target: [2, 3, -4],
				mouse: false,
				debug: 0.25,
				manual: false,
				smoothTime: 0,
				bokehScale: 5,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(api.dofEffect()).toBe(initialDof);
			expect(initialDof.bokehScale).toBe(5);
			expect(disposeSpy).not.toHaveBeenCalled();

			// changing composer camera recreates dofEffect, disposes previous once, and copies currentTarget
			host.camera.set(nextCamera);
			fixture.detectChanges();
			TestBed.flushEffects();

			const nextDof = api.dofEffect();
			expect(nextDof).not.toBe(initialDof);
			expect(nextDof.bokehScale).toBe(5);
			expect(nextDof.defines.get('MASK_FUNCTION')).toBe(MaskFunction.MULTIPLY_RGB_SET_ALPHA.toFixed(0));
			expect(disposeSpy).toHaveBeenCalledTimes(1);
			expect(nextDof.target?.toArray()).toEqual([2, 3, -4]);

			destroy();
		});
	});

	describe('manual mode and update(delta?, updateTarget?)', () => {
		it('does not auto-pick in manual mode, updates hitpoint/hitpointMesh on update(0, false), and snaps dof.target/targetMesh on update(0, true)', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-autofocus #af [options]="{ manual: true, debug: 0.4 }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { sceneGraphComponentRef, scene, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const af = sceneGraphComponentRef.instance.af();
			const readSpy = mockDepthReadback(store.snapshot.gl, () => [128, 0, 0, 0]);

			const debugMeshes: THREE.Mesh[] = [];
			scene.traverse((obj) => {
				if (obj instanceof THREE.Mesh) debugMeshes.push(obj);
			});
			const hitpointMesh = debugMeshes.find(
				(mesh) =>
					mesh.geometry instanceof THREE.SphereGeometry &&
					Math.abs(mesh.geometry.parameters.radius - 0.4) < 1e-6,
			);
			const targetMesh = debugMeshes.find(
				(mesh) =>
					mesh.geometry instanceof THREE.SphereGeometry &&
					Math.abs(mesh.geometry.parameters.radius - 0.2) < 1e-6,
			);
			expect(hitpointMesh).toBeDefined();
			expect(targetMesh).toBeDefined();
			if (!hitpointMesh || !targetMesh) throw new Error('Expected debug meshes to be mounted');

			// advance() in manual mode does not auto-pick or move dof.target
			await advance(3, 0.016);
			await flushMicrotasks();

			expect(readSpy).not.toHaveBeenCalled();
			expect(af.hitpoint.toArray()).toEqual([0, 0, 0]);
			expect(af.dofEffect().target?.toArray()).toEqual([0, 0, 0]);

			const expectedHit = new THREE.Vector3(0, 0, 0.5 * 2 - 1).unproject(store.snapshot.camera);

			// update(0, false) updates hitpoint and hitpointMesh WITHOUT changing dof.target
			const updateHitOnly = af.update(0, false);
			await advance(1, 0.016);
			await updateHitOnly;

			expect(af.hitpoint.x).toBeCloseTo(expectedHit.x, 5);
			expect(af.hitpoint.y).toBeCloseTo(expectedHit.y, 5);
			expect(af.hitpoint.z).toBeCloseTo(expectedHit.z, 5);
			expect(hitpointMesh.position.x).toBeCloseTo(expectedHit.x, 5);
			expect(hitpointMesh.position.y).toBeCloseTo(expectedHit.y, 5);
			expect(hitpointMesh.position.z).toBeCloseTo(expectedHit.z, 5);
			expect(af.dofEffect().target?.toArray()).toEqual([0, 0, 0]);
			expect(targetMesh.position.toArray()).toEqual([0, 0, 0]);

			// update(0, true) snaps dof.target and targetMesh to hitpoint
			const updateTarget = af.update(0, true);
			await advance(1, 0.016);
			await updateTarget;

			expect(af.dofEffect().target?.x).toBeCloseTo(expectedHit.x, 5);
			expect(af.dofEffect().target?.y).toBeCloseTo(expectedHit.y, 5);
			expect(af.dofEffect().target?.z).toBeCloseTo(expectedHit.z, 5);
			expect(targetMesh.position.x).toBeCloseTo(expectedHit.x, 5);
			expect(targetMesh.position.y).toBeCloseTo(expectedHit.y, 5);
			expect(targetMesh.position.z).toBeCloseTo(expectedHit.z, 5);

			destroy();
		});
	});

	describe('explicit target damping, stale-pick rejection, and background miss', () => {
		it('does not snap on frame 1 when delta === 0 and damps smoothly on subsequent frames with delta > 0', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-autofocus #af [options]="{ target: [0, 0, -10], smoothTime: 0.25 }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			stubWebGLRender(store.snapshot.gl);
			const af = sceneGraphComponentRef.instance.af();

			// frame 1 with delta === 0 updates hitpoint but must not snap dof.target
			await advance(1, 0);
			expect(af.hitpoint.toArray()).toEqual([0, 0, -10]);
			expect(af.dofEffect().target?.z).toBe(0);

			// frame 2 with delta > 0 damps smoothly partway toward target
			await advance(1, 0.05);
			const zAfterOne = af.dofEffect().target?.z ?? 0;
			expect(zAfterOne).toBeLessThan(0);
			expect(zAfterOne).toBeGreaterThan(-10);

			// subsequent frames converge cleanly to target
			await advance(30, 0.25);
			expect(af.dofEffect().target?.z).toBeCloseTo(-10, 4);

			destroy();
		});

		it('ignores a stale in-flight auto pick when switching to explicit target or manual mode', async () => {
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
				options = signal<AutofocusOptions>({ smoothTime: 0 });
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const af = host.af();

			// case 1: switch to manual: true while auto pick is in flight
			let switchedToManual = false;
			mockDepthReadback(store.snapshot.gl, () => {
				if (!switchedToManual) {
					switchedToManual = true;
					host.options.set({ manual: true, smoothTime: 0 });
					fixture.detectChanges();
					TestBed.flushEffects();
				}
				return [64, 0, 0, 0];
			});

			await advance(1, 0.016);
			await flushMicrotasks();

			expect(switchedToManual).toBe(true);
			expect(af.hitpoint.toArray()).toEqual([0, 0, 0]);

			// case 2: re-enable auto mode, then switch to explicit target while auto pick is in flight
			host.options.set({ manual: false, smoothTime: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();

			let switchedToTarget = false;
			vi.restoreAllMocks();
			mockDepthReadback(store.snapshot.gl, () => {
				if (!switchedToTarget) {
					switchedToTarget = true;
					host.options.set({ target: [1, 2, 3], smoothTime: 0 });
					fixture.detectChanges();
					TestBed.flushEffects();
				}
				return [64, 0, 0, 0];
			});

			await advance(1, 0.016);
			await flushMicrotasks();

			expect(switchedToTarget).toBe(true);
			// stale depth pick was ignored; hitpoint did not jump to the unprojected depth=0.25 point
			expect(af.hitpoint.toArray()).toEqual([0, 0, 0]);

			// next frame applies the explicit target
			await advance(1, 0.016);
			expect(af.hitpoint.toArray()).toEqual([1, 2, 3]);

			destroy();
		});

		it('retains previous hitpoint on a background miss (depth === 1)', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-autofocus #af [options]="{ smoothTime: 0 }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const af = sceneGraphComponentRef.instance.af();

			let bytes: readonly [number, number, number, number] = [128, 0, 0, 0];
			const readSpy = mockDepthReadback(store.snapshot.gl, () => bytes);

			await advance(1, 0.016);
			await flushMicrotasks();

			const firstHit = new THREE.Vector3(0, 0, 0.5 * 2 - 1).unproject(store.snapshot.camera);
			expect(af.hitpoint.x).toBeCloseTo(firstHit.x, 5);
			expect(af.hitpoint.y).toBeCloseTo(firstHit.y, 5);
			expect(af.hitpoint.z).toBeCloseTo(firstHit.z, 5);

			// frame 2 returns far-plane depth === 1 -> previous hitpoint retained
			bytes = [255, 255, 255, 255];
			readSpy.mockClear();
			await advance(1, 0.016);
			await flushMicrotasks();

			expect(readSpy).toHaveBeenCalledTimes(1);
			expect(af.hitpoint.x).toBeCloseTo(firstHit.x, 5);
			expect(af.hitpoint.y).toBeCloseTo(firstHit.y, 5);
			expect(af.hitpoint.z).toBeCloseTo(firstHit.z, 5);

			destroy();
		});
	});

	describe('coexistence, NgtpEffectGroup, and frameloop="demand" quiescence', () => {
		it('allows a standalone NgtpDepthPicking pick to succeed while NgtpAutofocus runs in the same composer', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker />
						<ngtp-autofocus #af [options]="{ smoothTime: 0 }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const pickingPasses = composer.passes.filter((p): p is DepthPickingPass => p instanceof DepthPickingPass);
			expect(pickingPasses).toHaveLength(2);

			const standaloneTarget = getPassRenderTarget(pickingPasses[0]);
			const autofocusTarget = getPassRenderTarget(pickingPasses[1]);

			mockDepthReadback(store.snapshot.gl, (renderTarget) => {
				if (renderTarget === standaloneTarget) return [64, 0, 0, 0];
				if (renderTarget === autofocusTarget) return [192, 0, 0, 0];
				return [255, 255, 255, 255];
			});

			const standaloneDepthPromise = host.picker().readDepth([0, 0]);
			await advance(1, 0.016);
			await flushMicrotasks();

			await expect(standaloneDepthPromise).resolves.toBe(0.25);

			const expectedAfHit = new THREE.Vector3(0, 0, 0.75 * 2 - 1).unproject(store.snapshot.camera);
			expect(host.af().hitpoint.x).toBeCloseTo(expectedAfHit.x, 5);
			expect(host.af().hitpoint.y).toBeCloseTo(expectedAfHit.y, 5);
			expect(host.af().hitpoint.z).toBeCloseTo(expectedAfHit.z, 5);

			destroy();
		});

		it('mounts inside NgtpEffectGroup with zero dev-mode warnings, picks when enabled, and cancels pending picks when disabled', async () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-effect-group [enabled]="enabled()">
							<ngtp-autofocus #af [options]="{ smoothTime: 0 }" />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				enabled = signal(true);
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const af = host.af();

			const ngtWarnings = warnSpy.mock.calls.filter(([msg]) => String(msg).includes('[NGT PostProcessing]'));
			expect(ngtWarnings).toHaveLength(0);

			let bytes: readonly [number, number, number, number] = [128, 0, 0, 0];
			const readSpy = mockDepthReadback(store.snapshot.gl, () => bytes);

			// picks normally while group is enabled
			await advance(1, 0.016);
			await flushMicrotasks();

			const initialHit = new THREE.Vector3(0, 0, 0.5 * 2 - 1).unproject(store.snapshot.camera);
			expect(af.hitpoint.z).toBeCloseTo(initialHit.z, 5);

			// start an imperative update(0, false) then cancel update(0, true) by disabling the group -> neither hitpoint nor dof.target moves
			bytes = [192, 0, 0, 0];
			const hitOnlyUpdate = af.update(0, false);
			await advance(1, 0.016);
			await hitOnlyUpdate;
			const updatedHit = new THREE.Vector3(0, 0, 0.75 * 2 - 1).unproject(store.snapshot.camera);
			expect(af.hitpoint.z).toBeCloseTo(updatedHit.z, 5);
			expect(af.dofEffect().target?.z).toBeCloseTo(initialHit.z, 5);

			bytes = [64, 0, 0, 0];
			const pendingUpdate = af.update(0, true);
			host.enabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();
			await pendingUpdate;

			expect(af.hitpoint.z).toBeCloseTo(updatedHit.z, 5);
			expect(af.dofEffect().target?.z).toBeCloseTo(initialHit.z, 5);

			// no GPU depth reads happen while disabled
			readSpy.mockClear();
			await advance(1, 0.016);
			await flushMicrotasks();
			expect(readSpy).not.toHaveBeenCalled();

			destroy();
		});

		it('invalidates while damping toward a new hitpoint under frameloop="demand" and quiesces once converged', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0 }">
						<ngtp-autofocus #af [options]="{ smoothTime: 0.25 }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const af = sceneGraphComponentRef.instance.af();

			store.snapshot.setFrameloop('demand');
			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate').mockImplementation(() => undefined);

			let bytes: readonly [number, number, number, number] = [128, 0, 0, 0];
			mockDepthReadback(store.snapshot.gl, () => bytes);

			// frame 1: picks new depth -> updates hitpoint -> invalidates
			invalidateSpy.mockClear();
			await advance(1, 0.016);
			await flushMicrotasks();
			expect(invalidateSpy).toHaveBeenCalled();

			// frame 2: damping toward hitpoint -> invalidates while not converged
			invalidateSpy.mockClear();
			await advance(1, 0.05);
			await flushMicrotasks();
			expect(invalidateSpy).toHaveBeenCalled();

			// advance until converged
			await advance(40, 0.25);
			await flushMicrotasks();
			expect(af.dofEffect().target?.distanceTo(af.hitpoint)).toBe(0);

			// subsequent frames with unchanged depth must not call invalidate (quiescence)
			for (let frame = 0; frame < 3; frame++) {
				invalidateSpy.mockClear();
				await advance(1, 0.016);
				await flushMicrotasks();
				expect(invalidateSpy).not.toHaveBeenCalled();
			}

			// changing depth wakes demand loop back up
			bytes = [64, 0, 0, 0];
			invalidateSpy.mockClear();
			await advance(1, 0.016);
			await flushMicrotasks();
			expect(invalidateSpy).toHaveBeenCalled();

			destroy();
		});

		it('wakes an idle demand loop on pointermove when automatic mouse autofocus is active', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: 0, enabled: composerEnabled() }">
						<ngtp-autofocus #af [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composerEnabled = signal(true);
				options = signal<AutofocusOptions>({ mouse: true, smoothTime: 0 });
				af = viewChild.required<NgtpAutofocus>('af');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			store.snapshot.setFrameloop('demand');

			const targetEl = document.createElement('div');
			store.snapshot.setEvents({ connected: targetEl });
			fixture.detectChanges();
			TestBed.flushEffects();

			mockDepthReadback(store.snapshot.gl, () => [128, 0, 0, 0]);
			await advance(1, 0.016);
			await flushMicrotasks();

			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate').mockImplementation(() => undefined);

			// pointermove on connected event source wakes idle demand loop
			targetEl.dispatchEvent(new Event('pointermove'));
			expect(invalidateSpy).toHaveBeenCalledTimes(1);

			// disabled composer suppresses pointermove invalidation
			sceneGraphComponentRef.instance.composerEnabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();
			invalidateSpy.mockClear();

			targetEl.dispatchEvent(new Event('pointermove'));
			expect(invalidateSpy).not.toHaveBeenCalled();

			// re-enable composer then switch to manual mode detaches the listener
			sceneGraphComponentRef.instance.composerEnabled.set(true);
			sceneGraphComponentRef.instance.options.set({ mouse: true, manual: true, smoothTime: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();
			invalidateSpy.mockClear();

			targetEl.dispatchEvent(new Event('pointermove'));
			expect(invalidateSpy).not.toHaveBeenCalled();

			destroy();
		});
	});
});
