import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtArgs } from 'angular-three';
import {
	CopyPass,
	DepthCopyMode,
	DepthCopyPass,
	DepthPickingPass,
	EffectComposer,
	EffectPass,
	NormalPass,
	Pass,
} from 'postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpDepthPicking } from './depth-picking';
import { NgtpEffectComposer } from './effect-composer';
import { NgtpEffectGroup } from './effect-group';
import { NgtpBloom } from './effects/bloom';
import { createPostprocessingTestBed } from './test-utils';

interface DepthPickingPassInternals {
	fullscreenMaterial: {
		texelPosition: THREE.Vector2;
		mode: DepthCopyMode;
	};
	renderTarget: THREE.WebGLRenderTarget;
}

function getDepthPickingInternals(pass: DepthPickingPass): DepthPickingPassInternals {
	return pass as unknown as DepthPickingPassInternals;
}

function findDepthPickingPass(composer: EffectComposer): DepthPickingPass {
	const pass = composer.passes.find((p): p is DepthPickingPass => p instanceof DepthPickingPass);
	if (!pass) throw new Error('Expected DepthPickingPass in composer.passes');
	return pass;
}

function stubWebGLRender(gl: THREE.WebGLRenderer): void {
	vi.spyOn(gl, 'setRenderTarget').mockImplementation(() => undefined);
	vi.spyOn(gl, 'render').mockImplementation(() => undefined);
	vi.spyOn(gl, 'clear').mockImplementation(() => undefined);
}

function mockDepthReadback(
	gl: THREE.WebGLRenderer,
	resolveBytes: (
		renderTarget: THREE.WebGLRenderTarget,
		x: number,
		y: number,
	) => readonly [number, number, number, number],
) {
	stubWebGLRender(gl);
	return vi.spyOn(gl, 'readRenderTargetPixels').mockImplementation((renderTarget, x, y, _w, _h, buffer) => {
		const [r, g, b, a] = resolveBytes(renderTarget as THREE.WebGLRenderTarget, x, y);
		const target = buffer as Uint8Array;
		target[0] = r;
		target[1] = g;
		target[2] = b;
		target[3] = a;
	});
}

class CustomNoopPass extends Pass {
	constructor() {
		super('CustomNoopPass');
	}

	override render(): void {
		// intentional no-op for routing test
	}
}

describe('NgtpDepthPicking', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('composer routing', () => {
		it('allocates an active trailing CopyPass for a terminal picker and does not force normalPass active', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ enableNormalPass: true }">
						<ngtp-depth-picking />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const renderPass = composer.passes[0];
			const normalPass = composer.passes.find((p): p is NormalPass => p instanceof NormalPass);
			const depthPickingPass = findDepthPickingPass(composer);
			const trailingCopyPass = composer.passes[composer.passes.length - 1];

			expect(normalPass).toBeInstanceOf(NormalPass);
			expect(normalPass?.enabled).toBe(false);
			expect(trailingCopyPass).toBeInstanceOf(CopyPass);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);
			expect(depthPickingPass.renderToScreen).toBe(false);
			expect(renderPass.renderToScreen).toBe(false);

			destroy();
		});

		it('does not allocate a CopyPass when followed by an owned color effect', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking />
						<ngtp-bloom />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking, NgtpBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const depthPickingPass = findDepthPickingPass(composer);
			const bloomPass = composer.passes.find((p): p is EffectPass => p instanceof EffectPass);

			expect(composer.passes.some((p) => p instanceof CopyPass)).toBe(false);
			expect(bloomPass).toBeDefined();
			expect(bloomPass?.renderToScreen).toBe(true);
			expect(depthPickingPass.renderToScreen).toBe(false);

			destroy();
		});

		it('activates trailing CopyPass when a following NgtpEffectGroup is disabled and keeps depthPickingPass off-screen', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking />
						<ngtp-effect-group [enabled]="enabled()">
							<ngtp-bloom />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking, NgtpEffectGroup, NgtpBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				enabled = signal(true);
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			stubWebGLRender(store.snapshot.gl);
			const host = sceneGraphComponentRef.instance;
			const composer = host.composer().effectComposer();
			const depthPickingPass = findDepthPickingPass(composer);
			const groupPass = composer.passes.find((p): p is EffectPass => p instanceof EffectPass);
			const trailingCopyPass = composer.passes[composer.passes.length - 1];

			expect(trailingCopyPass).toBeInstanceOf(CopyPass);
			expect(trailingCopyPass.enabled).toBe(false);
			expect(trailingCopyPass.renderToScreen).toBe(false);
			expect(groupPass?.renderToScreen).toBe(true);
			expect(depthPickingPass.renderToScreen).toBe(false);

			host.enabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();
			await advance(1, 0.016);

			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);
			expect(groupPass?.renderToScreen).toBe(false);
			expect(depthPickingPass.renderToScreen).toBe(false);

			destroy();
		});

		it('allocates and activates trailing CopyPass when followed by an unowned disabled custom Pass', () => {
			const customPass = new CustomNoopPass();
			customPass.enabled = false;

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking />
						<ngt-primitive *args="[customPass]" />
					</ngtp-effect-composer>
				`,
				imports: [NgtArgs, NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				customPass = customPass;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const renderPass = composer.passes[0];
			const depthPickingPass = findDepthPickingPass(composer);
			const trailingCopyPass = composer.passes[composer.passes.length - 1];

			expect(trailingCopyPass).toBeInstanceOf(CopyPass);
			expect(trailingCopyPass.enabled).toBe(true);
			expect(trailingCopyPass.renderToScreen).toBe(true);
			expect(renderPass.renderToScreen).toBe(false);
			expect(depthPickingPass.renderToScreen).toBe(false);
			expect(customPass.renderToScreen).toBe(false);

			destroy();
			customPass.dispose();
		});

		it('does not allocate a CopyPass when composer autoRenderToScreen is false', () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ autoRenderToScreen: false }">
						<ngtp-depth-picking />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const composer = sceneGraphComponentRef.instance.composer().effectComposer();
			const depthPickingPass = findDepthPickingPass(composer);

			expect(composer.passes.some((p) => p instanceof CopyPass)).toBe(false);
			expect(depthPickingPass.renderToScreen).toBe(false);

			destroy();
		});
	});

	describe('concurrency, coalescing, throw recovery, and DepthCopyMode.FULL', () => {
		it('resolves active request A, supersedes B with null, promotes C with invalidate, and resolves C on frame 2', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const depthPickingPass = findDepthPickingPass(host.composer().effectComposer());
			const internals = getDepthPickingInternals(depthPickingPass);

			mockDepthReadback(store.snapshot.gl, () => {
				const { x: u, y: v } = internals.fullscreenMaterial.texelPosition;
				// A(0, 0) -> uv (0.5, 0.5) => 0.25
				if (Math.abs(u - 0.5) < 1e-6 && Math.abs(v - 0.5) < 1e-6) return [64, 0, 0, 0];
				// B(0.25, 0.25) -> uv (0.625, 0.625) => 0.5
				if (Math.abs(u - 0.625) < 1e-6 && Math.abs(v - 0.625) < 1e-6) return [128, 0, 0, 0];
				// C(-0.5, 0.5) -> uv (0.25, 0.75) => 0.75
				if (Math.abs(u - 0.25) < 1e-6 && Math.abs(v - 0.75) < 1e-6) return [192, 0, 0, 0];
				return [255, 255, 255, 255];
			});

			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
			const picker = host.picker();

			const pA = picker.readDepth([0, 0]);
			const pB = picker.readDepth([0.25, 0.25]);
			const pC = picker.readDepth([-0.5, 0.5]);

			let cSettled = false;
			void pC.then(() => {
				cSettled = true;
			});

			invalidateSpy.mockClear();
			await advance(1, 0.016);

			await expect(pA).resolves.toBe(0.25);
			await expect(pB).resolves.toBeNull();
			expect(invalidateSpy).toHaveBeenCalledTimes(1);
			await Promise.resolve();
			expect(cSettled).toBe(false);

			invalidateSpy.mockClear();
			await advance(1, 0.016);

			await expect(pC).resolves.toBe(0.75);
			expect(invalidateSpy).not.toHaveBeenCalled();

			destroy();
		});

		it('coalesces identical concurrent coordinates and cancels superseded queued entries when matching active', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			mockDepthReadback(store.snapshot.gl, () => [128, 0, 0, 0]);

			const picker = host.picker();

			// identical concurrent coords share the exact same promise
			const p1 = picker.readDepth([0.2, -0.3]);
			const p2 = picker.readDepth([0.2, -0.3]);
			expect(p1).toBe(p2);

			await advance(1, 0.016);
			await expect(p1).resolves.toBe(0.5);

			// A(0, 0) -> B(0.5, 0.5) -> C(0, 0) coalesces C onto A and cancels B
			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
			const pA = picker.readDepth([0, 0]);
			const pB = picker.readDepth([0.5, 0.5]);
			const pC = picker.readDepth([0, 0]);

			expect(pC).toBe(pA);
			await expect(pB).resolves.toBeNull();

			invalidateSpy.mockClear();
			await advance(1, 0.016);
			await expect(pA).resolves.toBe(0.5);
			expect(invalidateSpy).not.toHaveBeenCalled();

			destroy();
		});

		it('recovers when readRenderTargetPixels throws on frame 1 and promotes the queued request for frame 2', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			stubWebGLRender(store.snapshot.gl);
			const host = sceneGraphComponentRef.instance;
			let callCount = 0;

			vi.spyOn(store.snapshot.gl, 'readRenderTargetPixels').mockImplementation((_rt, _x, _y, _w, _h, buffer) => {
				callCount++;
				if (callCount === 1) {
					throw new Error('simulated readback failure');
				}
				const target = buffer as Uint8Array;
				target[0] = 128;
				target[1] = 0;
				target[2] = 0;
				target[3] = 0;
			});

			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
			const picker = host.picker();

			const pA = picker.readDepth([0, 0]);
			const pB = picker.readDepth([0.5, -0.5]);

			invalidateSpy.mockClear();
			await expect(advance(1, 0.016)).rejects.toThrow('simulated readback failure');

			await expect(pA).resolves.toBeNull();
			expect(invalidateSpy).toHaveBeenCalledTimes(1);

			await advance(1, 0.016);
			await expect(pB).resolves.toBe(0.5);

			destroy();
		});

		it('unprojects world position for depth < 1, returns false for far-plane depth === 1, and returns false if camera changes while awaiting', async () => {
			const cameraA = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
			cameraA.position.set(0, 0, 5);
			cameraA.updateMatrixWorld(true);
			cameraA.updateProjectionMatrix();

			const cameraB = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 100);
			cameraB.position.set(0, 2, 10);
			cameraB.updateMatrixWorld(true);
			cameraB.updateProjectionMatrix();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ camera: camera(), multisampling: 0 }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				camera = signal<THREE.Camera>(cameraA);
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { fixture, sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const picker = host.picker();

			let nextBytes: readonly [number, number, number, number] = [128, 0, 0, 0];
			mockDepthReadback(store.snapshot.gl, () => nextBytes);

			// depth = 0.5 -> unprojected Vector3
			const worldPromise = picker.pickWorldPosition(0.2, -0.4);
			await advance(1, 0.016);
			const worldPos = await worldPromise;

			expect(worldPos).toBeInstanceOf(THREE.Vector3);
			if (!worldPos) throw new Error('Expected Vector3 world position');
			const expected = new THREE.Vector3(0.2, -0.4, 0.5 * 2 - 1).unproject(cameraA);
			expect(worldPos.x).toBeCloseTo(expected.x, 5);
			expect(worldPos.y).toBeCloseTo(expected.y, 5);
			expect(worldPos.z).toBeCloseTo(expected.z, 5);

			// far-plane miss (depth = 1.0) -> false
			nextBytes = [255, 255, 255, 255];
			const missPromise = picker.pickWorldPosition(0, 0);
			await advance(1, 0.016);
			await expect(missPromise).resolves.toBe(false);

			// composer camera changes while awaiting -> false
			nextBytes = [128, 0, 0, 0];
			const staleCameraPromise = picker.pickWorldPosition(0, 0);
			host.camera.set(cameraB);
			fixture.detectChanges();
			TestBed.flushEffects();
			await advance(1, 0.016);
			await expect(staleCameraPromise).resolves.toBe(false);

			destroy();
		});

		it('still executes DepthCopyPass.render in DepthCopyMode.FULL when no pick is active', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking [options]="{ mode: mode }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mode = DepthCopyMode.FULL;
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			stubWebGLRender(store.snapshot.gl);
			const depthPickingPass = findDepthPickingPass(sceneGraphComponentRef.instance.composer().effectComposer());
			expect(getDepthPickingInternals(depthPickingPass).fullscreenMaterial.mode).toBe(DepthCopyMode.FULL);

			const superRenderSpy = vi.spyOn(DepthCopyPass.prototype, 'render');
			await advance(1, 0.016);
			expect(superRenderSpy).toHaveBeenCalledTimes(1);

			destroy();
		});

		it('clamps DepthCopyMode.FULL readback coordinates to [0, size - 1] at viewport edges and rejects out-of-range NDC', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker [options]="{ mode: mode }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				mode = DepthCopyMode.FULL;
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const depthPickingPass = findDepthPickingPass(host.composer().effectComposer());
			getDepthPickingInternals(depthPickingPass).renderTarget.setSize(100, 50);

			const readCoords: Array<[number, number]> = [];
			mockDepthReadback(store.snapshot.gl, (_rt, x, y) => {
				readCoords.push([x, y]);
				return x === 99 && y === 49 ? [128, 0, 0, 0] : [64, 0, 0, 0];
			});

			const picker = host.picker();
			// out-of-range NDC is rejected immediately
			await expect(picker.readDepth([1.01, 0])).resolves.toBeNull();
			await expect(picker.readDepth([0, -1.5])).resolves.toBeNull();

			// upper-right edge NDC (1, 1) and (0.995, 0.995) stay clamped to (99, 49)
			const edge1 = picker.readDepth([1, 1]);
			await advance(1, 0.016);
			await expect(edge1).resolves.toBe(0.5);

			const edge2 = picker.readDepth([0.995, 0.995]);
			await advance(1, 0.016);
			await expect(edge2).resolves.toBe(0.5);

			// lower-left edge NDC (-1, -1) maps to (0, 0)
			const corner = picker.readDepth([-1, -1]);
			await advance(1, 0.016);
			await expect(corner).resolves.toBe(0.25);

			expect(readCoords).toEqual([
				[99, 49],
				[99, 49],
				[0, 0],
			]);

			destroy();
		});

		it('handles reentrant readDepth and synchronous disable during readRenderTargetPixels without losing promises or throwing', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, store, advance, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const picker = host.picker();
			const depthPickingPass = findDepthPickingPass(host.composer().effectComposer());

			let reentrantPromise: Promise<number | null> | null = null;
			let callIndex = 0;

			mockDepthReadback(store.snapshot.gl, () => {
				callIndex++;
				if (callIndex === 1) {
					// reentrant enqueue while A is rendering and B is queued -> supersedes B with C
					reentrantPromise = picker.readDepth([-0.5, 0.5]);
					return [128, 0, 0, 0];
				}
				if (callIndex === 2) {
					// second frame renders C
					return [64, 0, 0, 0];
				}
				// third frame: disable pass synchronously during readback -> cancels in-flight without crashing
				depthPickingPass.enabled = false;
				return [192, 0, 0, 0];
			});

			const pA = picker.readDepth([0, 0]);
			const pB = picker.readDepth([0.25, 0.25]);

			await advance(1, 0.016);
			await expect(pA).resolves.toBe(0.5);
			await expect(pB).resolves.toBeNull();
			expect(reentrantPromise).not.toBeNull();

			await advance(1, 0.016);
			if (reentrantPromise) {
				await expect(reentrantPromise).resolves.toBe(0.25);
			}

			const pCancelMidRender = picker.readDepth([0.1, 0.1]);
			await advance(1, 0.016);
			await expect(pCancelMidRender).resolves.toBeNull();

			destroy();
		});
	});

	describe('cancellation and exactly-once disposal', () => {
		it('settles pending picks to null on destroy', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const pending = sceneGraphComponentRef.instance.picker().readDepth([0, 0]);
			destroy();

			await expect(pending).resolves.toBeNull();
		});

		it('settles pending picks to null when composer enabled becomes false', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ enabled: enabled() }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				enabled = signal(true);
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const pending = host.picker().readDepth([0, 0]);

			host.enabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			await expect(pending).resolves.toBeNull();
			await expect(host.picker().readDepth([0, 0])).resolves.toBeNull();

			destroy();
		});

		it('settles pending picks to null when enclosing NgtpEffectGroup enabled becomes false', async () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-effect-group [enabled]="enabled()">
							<ngtp-depth-picking #picker />
						</ngtp-effect-group>
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpEffectGroup, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				enabled = signal(true);
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const pending = host.picker().readDepth([0, 0]);

			host.enabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			await expect(pending).resolves.toBeNull();
			await expect(host.picker().readDepth([0, 0])).resolves.toBeNull();

			destroy();
		});

		it('settles pending picks to null on composer replacement (multisampling change)', async () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ multisampling: multisampling() }">
						<ngtp-depth-picking #picker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				multisampling = signal(4);
				picker = viewChild.required<NgtpDepthPicking>('picker');
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const pending = host.picker().readDepth([0, 0]);

			host.multisampling.set(0);
			fixture.detectChanges();
			TestBed.flushEffects();

			await expect(pending).resolves.toBeNull();

			destroy();
		});

		it('resolves null when mounted standalone outside a composer and rejects non-finite NDC', async () => {
			@Component({
				template: `
					<ngtp-depth-picking #standalonePicker />
					<ngtp-effect-composer>
						<ngtp-depth-picking #composerPicker />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				standalonePicker = viewChild.required<NgtpDepthPicking>('standalonePicker');
				composerPicker = viewChild.required<NgtpDepthPicking>('composerPicker');
			}

			const { sceneGraphComponentRef, store, destroy } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;

			await expect(host.standalonePicker().readDepth([0, 0])).resolves.toBeNull();
			await expect(host.standalonePicker().pickWorldPosition(0, 0)).resolves.toBe(false);

			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');
			await expect(host.composerPicker().readDepth([Number.NaN, 0])).resolves.toBeNull();
			await expect(host.composerPicker().readDepth([0, Number.POSITIVE_INFINITY])).resolves.toBeNull();
			await expect(host.composerPicker().readDepth(Number.NaN)).resolves.toBeNull();
			expect(invalidateSpy).not.toHaveBeenCalled();

			destroy();
		});

		it('calls DepthPickingPass.dispose() exactly once on destroy and clears depthTexture via setDepthTexture(null)', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ multisampling: 0 }">
						<ngtp-depth-picking />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthPicking],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);
			const depthPickingPass = findDepthPickingPass(sceneGraphComponentRef.instance.composer().effectComposer());
			const disposeSpy = vi.spyOn(depthPickingPass, 'dispose');
			const setDepthTextureSpy = vi.spyOn(depthPickingPass, 'setDepthTexture');

			destroy();
			await Promise.resolve();

			expect(disposeSpy).toHaveBeenCalledTimes(1);
			expect(setDepthTextureSpy).toHaveBeenCalledWith(null);
		});
	});
});
