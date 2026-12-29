import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_CATALOGUE, NgtSelection, extend } from 'angular-three';
import { BlendFunction, EffectPass, GlitchEffect, GlitchMode, MaskFunction } from 'postprocessing';
import * as THREE from 'three';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { vi } from 'vitest';
import { NgtpEffectComposer } from '../effect-composer';
import { createPostprocessingTestBed } from '../test-utils';
import { NgtpAutofocus } from './autofocus';
import { DepthOfFieldOptions, NgtpDepthOfField } from './depth-of-field';
import { GlitchOptions, NgtpGlitch } from './glitch';
import { NgtpLensFlare } from './lens-flare';
import { NgtpLUT } from './lut';
import { NgtpOutline, NgtpOutlineOptions } from './outline';
import { NgtpRamp, RampEffect } from './ramp';
import { NgtpSelectiveBloom, SelectiveBloomOptions } from './selective-bloom';
import { NgtpShockWave, ShockWaveEffectOptions } from './shock-wave';
import { NgtpSSAO } from './ssao';
import { NgtpTexture, TextureOptions } from './texture';
import { NgtpTiltShift2, TiltShift2Effect } from './tilt-shift-2';

function createLutTexture(): THREE.Data3DTexture {
	const texture = new THREE.Data3DTexture(new Uint8Array(2 * 2 * 2 * 4), 2, 2, 2);
	texture.needsUpdate = true;
	return texture;
}

function createPlainTexture(): THREE.DataTexture {
	const texture = new THREE.DataTexture(new Uint8Array(4 * 4), 2, 2);
	texture.needsUpdate = true;
	return texture;
}

describe('Wave 1 effect regression suite', () => {
	afterEach(() => vi.restoreAllMocks());

	describe('side-effect hygiene (ramp.ts and tilt-shift-2.ts)', () => {
		it('does not call extend at module import time and registers RampEffect and TiltShift2Effect in constructors', () => {
			// modules were already imported above; neither constructor should be registered before mounting
			const catalogueBefore = TestBed.inject(NGT_CATALOGUE);
			expect(catalogueBefore['RampEffect']).toBeUndefined();
			expect(catalogueBefore['TiltShift2Effect']).toBeUndefined();
			TestBed.resetTestingModule();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-ramp #ramp />
						<ngtp-tilt-shift2 #tiltShift />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpRamp, NgtpTiltShift2],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				ramp = viewChild.required<NgtpRamp>('ramp');
				tiltShift = viewChild.required<NgtpTiltShift2>('tiltShift');
			}

			const { sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const catalogueAfter = TestBed.inject(NGT_CATALOGUE);
			expect(catalogueAfter['RampEffect']).toBe(RampEffect);
			expect(catalogueAfter['TiltShift2Effect']).toBe(TiltShift2Effect);
			expect(sceneGraphComponentRef.instance.ramp().effectRef()?.nativeElement).toBeInstanceOf(RampEffect);
			expect(sceneGraphComponentRef.instance.tiltShift().effectRef()?.nativeElement).toBeInstanceOf(
				TiltShift2Effect,
			);
		});
	});

	describe('[dispose]="null" removal across all 6 primitive wrappers', () => {
		it('NgtpAutofocus keeps dispose function intact and disposes once on destroy', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-autofocus #autofocus />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				autofocus = viewChild.required<NgtpAutofocus>('autofocus');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const effect = sceneGraphComponentRef.instance.autofocus().dofEffect();
			expect(typeof effect.dispose).toBe('function');
			const disposeSpy = vi.spyOn(effect, 'dispose');

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('NgtpLensFlare keeps dispose function intact and disposes once on destroy', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-lens-flare #lensFlare />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensFlare],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				lensFlare = viewChild.required<NgtpLensFlare>('lensFlare');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const effect = sceneGraphComponentRef.instance.lensFlare().effect();
			expect(typeof effect.dispose).toBe('function');
			const disposeSpy = vi.spyOn(effect, 'dispose');

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('NgtpLUT keeps dispose function intact and disposes once on destroy', () => {
			const lut = createLutTexture();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-lut #lutComp [options]="{ lut: lut }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLUT],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				lut = lut;
				lutComp = viewChild.required<NgtpLUT>('lutComp');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const effect = sceneGraphComponentRef.instance.lutComp().effect();
			expect(typeof effect.dispose).toBe('function');
			const disposeSpy = vi.spyOn(effect, 'dispose');

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('NgtpSSAO keeps dispose function intact and disposes once on destroy', () => {
			@Component({
				template: `
					<ngtp-effect-composer [options]="{ enableNormalPass: true }">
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

			const effect = sceneGraphComponentRef.instance.ssao().effect();
			expect(effect).not.toBeNull();
			expect(typeof effect?.dispose).toBe('function');
			const disposeSpy = effect ? vi.spyOn(effect, 'dispose') : vi.fn();

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('NgtpTexture keeps dispose function intact and disposes once on destroy', () => {
			const texture = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-texture #textureComp [options]="{ texture: texture }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTexture],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				texture = texture;
				textureComp = viewChild.required<NgtpTexture>('textureComp');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const effect = sceneGraphComponentRef.instance.textureComp().effect();
			expect(effect).not.toBeNull();
			expect(typeof effect?.dispose).toBe('function');
			const disposeSpy = effect ? vi.spyOn(effect, 'dispose') : vi.fn();

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});

		it('NgtpSelectiveBloom keeps dispose function intact and disposes once on destroy', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-selective-bloom #bloom />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSelectiveBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				bloom = viewChild.required<NgtpSelectiveBloom>('bloom');
			}

			const { sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const effect = sceneGraphComponentRef.instance.bloom().effect();
			expect(typeof effect.dispose).toBe('function');
			const disposeSpy = vi.spyOn(effect, 'dispose');

			expect(() => destroy()).not.toThrow();
			expect(disposeSpy).toHaveBeenCalledTimes(1);
		});
	});

	describe('NgtpShockWave', () => {
		it('constructs with [camera, clonedPosition, options], does not mutate caller Vector3, and updates in place preserving explode() state', () => {
			const callerPosition = new THREE.Vector3(1, 2, 3);

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-shock-wave #shockWave [position]="position()" [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpShockWave],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				position = signal<THREE.Vector3 | [number, number, number]>(callerPosition);
				options = signal<Omit<ShockWaveEffectOptions, 'blendFunction'>>({
					speed: 3.5,
					maxRadius: 2.5,
					waveSize: 0.4,
					amplitude: 0.12,
				});
				shockWave = viewChild.required<NgtpShockWave>('shockWave');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const effect = host.shockWave().effectRef()?.nativeElement;
			expect(effect).toBeDefined();
			if (!effect) return;

			expect(effect.position).not.toBe(callerPosition);
			expect(effect.position.toArray()).toEqual([1, 2, 3]);
			expect(effect.speed).toBe(3.5);
			expect(effect.maxRadius).toBe(2.5);
			expect(effect.waveSize).toBe(0.4);
			expect(effect.amplitude).toBe(0.12);

			// trigger explosion and confirm live updates preserve instance and active state
			effect.explode();
			expect(effect.uniforms.get('active')?.value).toBe(true);

			const originalInvalidate = store.snapshot.invalidate;
			const invalidateSpy = vi.fn((...args: Parameters<typeof originalInvalidate>) =>
				originalInvalidate(...args),
			);
			store.update({ invalidate: invalidateSpy });

			host.position.set([4, 5, 6]);
			host.options.set({ speed: 5, maxRadius: 4, waveSize: 0.3, amplitude: 0.2 });
			fixture.detectChanges();
			TestBed.flushEffects();

			// caller vector was never mutated
			expect(callerPosition.toArray()).toEqual([1, 2, 3]);

			// same instance updated in place with active explosion state preserved
			expect(host.shockWave().effectRef()?.nativeElement).toBe(effect);
			expect(effect.position.toArray()).toEqual([4, 5, 6]);
			expect(effect.speed).toBe(5);
			expect(effect.maxRadius).toBe(4);
			expect(effect.waveSize).toBe(0.3);
			expect(effect.amplitude).toBe(0.2);
			expect(effect.uniforms.get('active')?.value).toBe(true);
			expect(invalidateSpy).toHaveBeenCalled();
		});
	});

	describe('NgtpLensFlare', () => {
		it('initializes Vector2 uniforms with smoothTime 0.7 and damps opacity correctly for unoccluded, occluded, and behind-camera positions', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-lens-flare #lensFlare [options]="{ position: position() }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensFlare],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				position = signal<[number, number, number]>([0, 0, -10]);
				composer = viewChild.required<NgtpEffectComposer>('composer');
				lensFlare = viewChild.required<NgtpLensFlare>('lensFlare');
			}

			const { fixture, sceneGraphComponentRef, scene, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const lensFlareComp = host.lensFlare();
			const effect = lensFlareComp.effect();
			const composer = host.composer().effectComposer();
			vi.spyOn(composer, 'render').mockImplementation(() => undefined);

			expect(lensFlareComp.options().smoothTime).toBe(0.7);
			expect(effect.uniforms.get('lensPosition')?.value).toBeInstanceOf(THREE.Vector2);
			expect(effect.uniforms.get('screenRes')?.value).toBeInstanceOf(THREE.Vector2);

			const uOpacity = effect.uniforms.get('opacity');
			expect(uOpacity).toBeDefined();
			if (!uOpacity) return;

			// 1. Unoccluded front-of-camera flare damps opacity toward 0 (visible)
			uOpacity.value = 1;
			await advance(5, 0.2);
			expect(uOpacity.value).toBeLessThan(0.5);

			// 2. Opaque occluder between camera (z=5) and flare (z=-10) damps opacity toward 1 (hidden)
			const occluder = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 1), new THREE.MeshBasicMaterial());
			occluder.position.set(0, 0, -2);
			occluder.updateMatrixWorld(true);
			scene.add(occluder);

			uOpacity.value = 0;
			await advance(5, 0.2);
			expect(uOpacity.value).toBeGreaterThan(0.5);

			scene.remove(occluder);
			occluder.geometry.dispose();
			occluder.material.dispose();

			// 3. Behind-camera position (projectedPosition.z > 1) damps opacity toward 1 instead of staying frozen
			uOpacity.value = 0;
			host.position.set([0, 0, 100]);
			fixture.detectChanges();
			TestBed.flushEffects();

			await advance(5, 0.2);
			expect(uOpacity.value).toBeGreaterThan(0.5);
		});

		it('ignores opaque geometry behind the light source, preserves raycaster.far, and tracks pixel screenRes across DPR changes', async () => {
			@Component({
				template: `
					<ngtp-effect-composer #composer>
						<ngtp-lens-flare #lensFlare [options]="{ position: [0, 0, -10] }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensFlare],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				composer = viewChild.required<NgtpEffectComposer>('composer');
				lensFlare = viewChild.required<NgtpLensFlare>('lensFlare');
			}

			const { fixture, sceneGraphComponentRef, scene, store, advance } = createPostprocessingTestBed(HostScene, {
				mockCanvasOptions: { width: 800, height: 600 },
			});

			const host = sceneGraphComponentRef.instance;
			const effect = host.lensFlare().effect();
			const composer = host.composer().effectComposer();
			vi.spyOn(composer, 'render').mockImplementation(() => undefined);

			// verify pixel screenRes = size * dpr and updates when viewport.dpr changes
			const screenRes = effect.uniforms.get('screenRes')?.value as THREE.Vector2 | undefined;
			expect(screenRes).toBeInstanceOf(THREE.Vector2);
			const initialDpr = store.snapshot.viewport.dpr;
			expect(screenRes?.x).toBe(800 * initialDpr);
			expect(screenRes?.y).toBe(600 * initialDpr);

			store.snapshot.setDpr(2);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(screenRes?.x).toBe(1600);
			expect(screenRes?.y).toBe(1200);

			// opaque mesh BEHIND the light source (camera at z=5, light at z=-10, mesh at z=-25) must NOT occlude flare
			const behindMesh = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 1), new THREE.MeshBasicMaterial());
			behindMesh.position.set(0, 0, -25);
			behindMesh.updateMatrixWorld(true);
			scene.add(behindMesh);

			const uOpacity = effect.uniforms.get('opacity');
			expect(uOpacity).toBeDefined();
			if (!uOpacity) return;

			expect(store.snapshot.raycaster.far).toBe(Infinity);
			uOpacity.value = 1;
			await advance(5, 0.2);

			expect(uOpacity.value).toBeLessThan(0.5);
			expect(store.snapshot.raycaster.far).toBe(Infinity);

			scene.remove(behindMesh);
			behindMesh.geometry.dispose();
			behindMesh.material.dispose();
		});

		it('fades behind-camera flares to hidden (opacity -> 1) under an OrthographicCamera', async () => {
			const orthoCamera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
			orthoCamera.position.set(0, 0, 5);
			orthoCamera.lookAt(0, 0, 0);
			orthoCamera.updateMatrixWorld(true);
			orthoCamera.updateProjectionMatrix();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ camera: camera }">
						<ngtp-lens-flare #lensFlare [options]="{ position: [0, 0, 10] }" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpLensFlare],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				camera = orthoCamera;
				composer = viewChild.required<NgtpEffectComposer>('composer');
				lensFlare = viewChild.required<NgtpLensFlare>('lensFlare');
			}

			const { sceneGraphComponentRef, advance } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const effect = host.lensFlare().effect();
			const composer = host.composer().effectComposer();
			vi.spyOn(composer, 'render').mockImplementation(() => undefined);

			const uOpacity = effect.uniforms.get('opacity');
			expect(uOpacity).toBeDefined();
			if (!uOpacity) return;

			uOpacity.value = 0;
			await advance(5, 0.2);

			expect(uOpacity.value).toBeGreaterThan(0.5);
		});
	});

	describe('NgtpSelectiveBloom', () => {
		it('supports optional lights, invokes NgtSelectionApi.enabled(), preserves BlendFunction.ADD (0), cleans up light layers on change, and disposes once', () => {
			const light = new THREE.PointLight();

			@Component({
				template: `
					<ngt-group [selection]="selectionEnabled()">
						<ngt-mesh #mesh select>
							<ngt-box-geometry />
							<ngt-mesh-basic-material />
						</ngt-mesh>
						<ngtp-effect-composer>
							<ngtp-selective-bloom #bloom [lights]="lights()" [options]="options()" />
						</ngtp-effect-composer>
					</ngt-group>
				`,
				imports: [NgtSelection, NgtpEffectComposer, NgtpSelectiveBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				selectionEnabled = signal(true);
				lights = signal<THREE.Object3D[]>([]);
				options = signal<Partial<SelectiveBloomOptions>>({
					blendFunction: BlendFunction.ADD,
					selectionLayer: 10,
				});
				mesh = viewChild.required<ElementRef<THREE.Mesh>>('mesh');
				bloom = viewChild.required<NgtpSelectiveBloom>('bloom');

				constructor() {
					extend({ Group, Mesh, BoxGeometry, MeshBasicMaterial });
				}
			}

			const { fixture, sceneGraphComponentRef, destroy } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const effect = host.bloom().effect();
			const mesh = host.mesh().nativeElement;

			// mounts cleanly without lights and preserves BlendFunction.ADD (0)
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);

			// starts with NgtSelectionApi.enabled() === true -> selected mesh is applied
			expect(effect.selection.has(mesh)).toBe(true);

			// toggling NgtSelectionApi.enabled() to false clears selection
			host.selectionEnabled.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(effect.selection.size).toBe(0);

			// re-enabling NgtSelectionApi restores selected mesh
			host.selectionEnabled.set(true);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(effect.selection.has(mesh)).toBe(true);

			// bind light on layer 10, then switch selectionLayer to 12 -> layer 10 disabled, layer 12 enabled
			host.lights.set([light]);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(light.layers.isEnabled(10)).toBe(true);
			expect(light.layers.isEnabled(12)).toBe(false);

			host.options.set({ blendFunction: BlendFunction.ADD, selectionLayer: 12 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(light.layers.isEnabled(10)).toBe(false);
			expect(light.layers.isEnabled(12)).toBe(true);

			// null blendFunction falls back to BlendFunction.ADD (0) and live intensity updates in place
			const initialDisposeSpy = vi.spyOn(effect, 'dispose');
			for (let layer = 1; layer <= 9; layer++) {
				mesh.layers.enable(layer);
			}
			host.options.set({
				blendFunction: null as unknown as BlendFunction,
				selectionLayer: 12,
				intensity: 3,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.bloom().effect()).toBe(effect);
			expect(initialDisposeSpy).not.toHaveBeenCalled();
			expect(effect.intensity).toBe(3);
			expect(effect.blendMode.blendFunction).toBe(BlendFunction.ADD);
			expect(effect.selection.layer).toBe(12);
			expect(effect.selection.has(mesh)).toBe(true);

			// toggling structural mipmapBlur reconstructs SelectiveBloomEffect, disposes old once, and preserves unrelated mesh layers
			host.options.set({
				blendFunction: null as unknown as BlendFunction,
				selectionLayer: 12,
				intensity: 3,
				mipmapBlur: true,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const rebuiltEffect = host.bloom().effect();
			expect(rebuiltEffect).not.toBe(effect);
			expect(initialDisposeSpy).toHaveBeenCalledTimes(1);
			expect(rebuiltEffect.intensity).toBe(3);
			expect(rebuiltEffect.blendMode.blendFunction).toBe(BlendFunction.ADD);
			expect(rebuiltEffect.selection.layer).toBe(12);
			expect(rebuiltEffect.selection.has(mesh)).toBe(true);
			for (let layer = 1; layer <= 9; layer++) {
				expect(mesh.layers.isEnabled(layer)).toBe(true);
			}
			expect(mesh.layers.isEnabled(12)).toBe(true);

			const rebuiltDisposeSpy = vi.spyOn(rebuiltEffect, 'dispose');
			destroy();
			expect(rebuiltDisposeSpy).toHaveBeenCalledTimes(1);
		});

		it('preserves unrelated mesh layers when manual selection and selectionLayer change simultaneously', () => {
			const meshA = new THREE.Mesh();
			const meshB = new THREE.Mesh();
			meshA.layers.enable(12);

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-selective-bloom #bloom [selection]="selection()" [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSelectiveBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				selection = signal<THREE.Object3D[]>([meshA]);
				options = signal<Partial<SelectiveBloomOptions>>({ selectionLayer: 10 });
				bloom = viewChild.required<NgtpSelectiveBloom>('bloom');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const bloomEffect = host.bloom().effect();

			expect(bloomEffect.selection.layer).toBe(10);
			expect(meshA.layers.isEnabled(10)).toBe(true);
			expect(meshA.layers.isEnabled(12)).toBe(true);

			// switch manual selection from meshA to meshB and selectionLayer from 10 to 12 in the same update
			host.selection.set([meshB]);
			host.options.set({ selectionLayer: 12 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(bloomEffect.selection.layer).toBe(12);
			expect(bloomEffect.selection.has(meshA)).toBe(false);
			expect(bloomEffect.selection.has(meshB)).toBe(true);
			expect(meshA.layers.isEnabled(10)).toBe(false);
			expect(meshA.layers.isEnabled(12)).toBe(true);
			expect(meshB.layers.isEnabled(12)).toBe(true);
		});

		it('ref-counts light layers and preserves pre-existing layers on unmount', () => {
			const preEnabledLight = new THREE.PointLight();
			preEnabledLight.layers.enable(10);

			const sharedLight = new THREE.PointLight();
			expect(sharedLight.layers.isEnabled(10)).toBe(false);

			@Component({
				template: `
					<ngtp-effect-composer>
						@if (first()) {
							<ngtp-selective-bloom
								[lights]="[preEnabledLight, sharedLight]"
								[options]="{ selectionLayer: 10 }"
							/>
						}
						@if (second()) {
							<ngtp-selective-bloom [lights]="[sharedLight]" [options]="{ selectionLayer: 10 }" />
						}
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpSelectiveBloom],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				first = signal(true);
				second = signal(true);
				preEnabledLight = preEnabledLight;
				sharedLight = sharedLight;
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			expect(preEnabledLight.layers.isEnabled(10)).toBe(true);
			expect(sharedLight.layers.isEnabled(10)).toBe(true);

			// unmounting first keeps pre-existing layer 10 on preEnabledLight and keeps sharedLight on layer 10 (ref count = 1)
			host.first.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(preEnabledLight.layers.isEnabled(10)).toBe(true);
			expect(sharedLight.layers.isEnabled(10)).toBe(true);

			// unmounting second drops sharedLight ref count to 0 and disables layer 10
			host.second.set(false);
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(preEnabledLight.layers.isEnabled(10)).toBe(true);
			expect(sharedLight.layers.isEnabled(10)).toBe(false);
		});
	});

	describe('NgtpDepthOfField', () => {
		it('applies and live-updates target without reconstruction, sets maskFunction, and preserves custom depthTexture across pass attach and rebuilds', () => {
			const customDepthTex = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ depthBuffer: true }">
						<ngtp-depth-of-field #dof [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthOfField],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<DepthOfFieldOptions>({
					target: [1, 2, 3],
					depthTexture: { texture: customDepthTex, packing: THREE.BasicDepthPacking },
				});
				composer = viewChild.required<NgtpEffectComposer>('composer');
				dof = viewChild.required<NgtpDepthOfField>('dof');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const initialEffect = host.dof().effect();

			// MaskMaterial.maskFunction is setter-only in postprocessing@6.39 and writes MASK_FUNCTION define
			expect(initialEffect.defines.get('MASK_FUNCTION')).toBe(MaskFunction.MULTIPLY_RGB_SET_ALPHA.toFixed(0));
			expect(initialEffect.target?.toArray()).toEqual([1, 2, 3]);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(customDepthTex);

			// live target update mutates target in place without reconstructing DepthOfFieldEffect
			host.options.set({
				target: [4, 5, 6],
				depthTexture: { texture: customDepthTex, packing: THREE.BasicDepthPacking },
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.target?.toArray()).toEqual([4, 5, 6]);

			// custom depthTexture survives composer pass rebuilds
			host.composer().requestRebuild();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(customDepthTex);

			// clearing target resets target to null, and clearing depthTexture restores active EffectPass depth texture
			host.options.set({});
			fixture.detectChanges();
			TestBed.flushEffects();

			const activeEffectPass = host
				.composer()
				.effectComposer()
				.passes.find((p): p is EffectPass => p instanceof EffectPass);
			expect(activeEffectPass).toBeDefined();
			const activeDepthTexture = activeEffectPass?.getDepthTexture();
			expect(activeDepthTexture).toBeTruthy();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.target).toBeNull();
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(activeDepthTexture);
		});

		it('restores initial focusDistance when target is cleared and restores new composer depthTexture across repeated overrides and rebuilds', () => {
			const customA = createPlainTexture();
			const customB = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer #composer [options]="{ depthBuffer: true, multisampling: multisampling() }">
						<ngtp-depth-of-field #dof [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpDepthOfField],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				multisampling = signal(8);
				options = signal<DepthOfFieldOptions>({
					focusDistance: 0.25,
					target: [0, 0, 10],
					depthTexture: { texture: customA, packing: THREE.BasicDepthPacking },
				});
				composer = viewChild.required<NgtpEffectComposer>('composer');
				dof = viewChild.required<NgtpDepthOfField>('dof');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const getActiveDepthTexture = () =>
				host
					.composer()
					.effectComposer()
					.passes.find((p): p is EffectPass => p instanceof EffectPass)
					?.getDepthTexture();

			const initialEffect = host.dof().effect();
			const oldComposer = host.composer().effectComposer();
			const oldDepthTexture = getActiveDepthTexture();

			expect(oldDepthTexture).toBeTruthy();
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(customA);

			// mutate focusDistance live while target is active without reconstructing
			host.options.set({
				focusDistance: 0.75,
				target: [0, 0, 10],
				depthTexture: { texture: customA, packing: THREE.BasicDepthPacking },
			});
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.dof().effect()).toBe(initialEffect);

			// simulate autofocus mutating cocMaterial.focusDistance while target is active
			initialEffect.cocMaterial.focusDistance = 0.9;
			expect(initialEffect.cocMaterial.focusDistance).toBe(0.9);

			// clear target and customA -> restores latest live focusDistance (0.75) and old composer depthTexture
			host.options.set({ focusDistance: 0.75 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.target).toBeNull();
			expect(initialEffect.cocMaterial.focusDistance).toBe(0.75);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(oldDepthTexture);

			// rebuild composer generation (multisampling 8 -> 4)
			host.multisampling.set(4);
			fixture.detectChanges();
			TestBed.flushEffects();

			const newComposer = host.composer().effectComposer();
			const newDepthTexture = getActiveDepthTexture();
			expect(newComposer).not.toBe(oldComposer);
			expect(newDepthTexture).toBeTruthy();
			expect(newDepthTexture).not.toBe(oldDepthTexture);

			// apply customB, then clear -> must restore NEW composer's depthTexture, not retired composer's
			host.options.set({
				focusDistance: 0.25,
				depthTexture: { texture: customB, packing: THREE.BasicDepthPacking },
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(customB);

			host.options.set({ focusDistance: 0.25 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.dof().effect()).toBe(initialEffect);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).toBe(newDepthTexture);
			expect(initialEffect.cocMaterial.uniforms['depthBuffer']?.value).not.toBe(oldDepthTexture);
		});
	});

	describe('NgtpGlitch', () => {
		it('preserves non-zero defaults when vectors are omitted, accepts tuple options, and honors GlitchMode.DISABLED (0)', () => {
			const defaults = new GlitchEffect();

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

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const defaultEffect = host.glitch().effect();

			expect(defaultEffect.delay.x).toBe(defaults.delay.x);
			expect(defaultEffect.delay.y).toBe(defaults.delay.y);
			expect(defaultEffect.delay.length()).toBeGreaterThan(0);
			expect(defaultEffect.duration.x).toBe(defaults.duration.x);
			expect(defaultEffect.duration.y).toBe(defaults.duration.y);
			expect(defaultEffect.duration.length()).toBeGreaterThan(0);
			expect(defaultEffect.strength.x).toBe(defaults.strength.x);
			expect(defaultEffect.strength.y).toBe(defaults.strength.y);
			expect(defaultEffect.strength.length()).toBeGreaterThan(0);

			defaults.dispose();

			// tuple options compile cleanly and populate Vector2, and GlitchMode.DISABLED (0) with active: true is respected
			host.options.set({
				active: true,
				mode: GlitchMode.DISABLED,
				delay: [2, 4],
				duration: [0.5, 1.5],
				strength: [0.2, 0.8],
				chromaticAberrationOffset: [0.01, 0.02],
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const updatedEffect = host.glitch().effect();
			expect(updatedEffect.delay.toArray()).toEqual([2, 4]);
			expect(updatedEffect.duration.toArray()).toEqual([0.5, 1.5]);
			expect(updatedEffect.strength.toArray()).toEqual([0.2, 0.8]);
			expect(updatedEffect.chromaticAberrationOffset.toArray()).toEqual([0.01, 0.02]);
			expect(updatedEffect.mode).toBe(GlitchMode.DISABLED);
		});

		it('supports strict template binding without active and preserves GlitchEffect identity across mode and active toggles', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-glitch #literalGlitch [options]="{ delay: [2, 4], duration: [0.5, 1] }" />
						<ngtp-glitch #toggledGlitch [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpGlitch],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<GlitchOptions>({ mode: GlitchMode.SPORADIC, active: true });
				literalGlitch = viewChild.required<NgtpGlitch>('literalGlitch');
				toggledGlitch = viewChild.required<NgtpGlitch>('toggledGlitch');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const literalEffect = host.literalGlitch().effect();
			expect(literalEffect.delay.toArray()).toEqual([2, 4]);
			expect(literalEffect.duration.toArray()).toEqual([0.5, 1]);
			expect(literalEffect.mode).toBe(GlitchMode.SPORADIC);

			const initial = host.toggledGlitch().effect();
			expect(initial.mode).toBe(GlitchMode.SPORADIC);

			// toggle mode: SPORADIC -> CONSTANT_MILD -> DISABLED
			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.CONSTANT_MILD);

			host.options.set({ mode: GlitchMode.DISABLED, active: true });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.DISABLED);

			// toggle active: true -> false -> true
			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: true });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.CONSTANT_MILD);

			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: false });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.DISABLED);

			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: true });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.CONSTANT_MILD);

			// transitioning explicit undefined constructor keys to omitted keys preserves GlitchEffect identity
			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: true, ratio: undefined });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.toggledGlitch().effect()).toBe(initial);

			host.options.set({ mode: GlitchMode.CONSTANT_MILD, active: false });
			fixture.detectChanges();
			TestBed.flushEffects();
			expect(host.toggledGlitch().effect()).toBe(initial);
			expect(initial.mode).toBe(GlitchMode.DISABLED);
		});
	});

	describe('NgtpAutofocus', () => {
		it('keeps DepthOfFieldEffect instance stable and invalidates demand frames on target-only updates', () => {
			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-autofocus #autofocus [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpAutofocus],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<{ target: [number, number, number]; smoothTime: number }>({
					target: [0, 0, 5],
					smoothTime: 0,
				});
				autofocus = viewChild.required<NgtpAutofocus>('autofocus');
			}

			const { fixture, sceneGraphComponentRef, store } = createPostprocessingTestBed(HostScene);
			const host = sceneGraphComponentRef.instance;
			const initialDof = host.autofocus().dofEffect();
			const invalidateSpy = vi.spyOn(store.snapshot, 'invalidate');

			host.options.set({ target: [1, 2, 3], smoothTime: 0 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.autofocus().dofEffect()).toBe(initialDof);
			expect(invalidateSpy).toHaveBeenCalled();
		});
	});

	describe('NgtpTexture', () => {
		it('mounts cleanly with direct texture (no textureSrc), updates opacity and texture in place, and resets opacity to 1 when omitted', () => {
			const tex1 = createPlainTexture();
			const tex2 = createPlainTexture();

			@Component({
				template: `
					<ngtp-effect-composer>
						<ngtp-texture #textureComp [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpTexture],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				options = signal<TextureOptions>({ texture: tex1, opacity: 0.6 });
				textureComp = viewChild.required<NgtpTexture>('textureComp');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const initialEffect = host.textureComp().effect();
			expect(initialEffect).not.toBeNull();
			expect(initialEffect?.texture).toBe(tex1);
			expect(initialEffect?.blendMode.opacity.value).toBe(0.6);

			host.options.set({ texture: tex2, opacity: 0.25 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.textureComp().effect()).toBe(initialEffect);
			expect(initialEffect?.texture).toBe(tex2);
			expect(initialEffect?.blendMode.opacity.value).toBe(0.25);

			// omitting opacity resets blendMode.opacity.value to 1 on the exact same TextureEffect instance
			host.options.set({ texture: tex2 });
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.textureComp().effect()).toBe(initialEffect);
			expect(initialEffect?.blendMode.opacity.value).toBe(1);
		});
	});

	describe('NgtpOutline', () => {
		it('updates live options, selection, and selectionLayer in place without reconstruction, reconstructs on camera change, and warns when autoClear !== false', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
			const meshA = new THREE.Mesh();
			const meshB = new THREE.Mesh();
			const nextCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);

			@Component({
				template: `
					<ngtp-effect-composer [options]="{ autoClear: true, camera: camera() }">
						<ngtp-outline #outline [options]="options()" />
					</ngtp-effect-composer>
				`,
				imports: [NgtpEffectComposer, NgtpOutline],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class HostScene {
				camera = signal<THREE.Camera | undefined>(undefined);
				options = signal<Partial<NgtpOutlineOptions>>({
					selection: [meshA],
					selectionLayer: 10,
					patternScale: 1,
					multisampling: 0,
				});
				outline = viewChild.required<NgtpOutline>('outline');
			}

			const { fixture, sceneGraphComponentRef } = createPostprocessingTestBed(HostScene);

			const host = sceneGraphComponentRef.instance;
			const initialEffect = host.outline().effect();

			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('autoClear to be false'));
			expect(initialEffect.selection.has(meshA)).toBe(true);
			expect(initialEffect.selection.layer).toBe(10);
			expect(initialEffect.patternScale).toBe(1);
			expect(initialEffect.multisampling).toBe(0);

			// updating selection and selectionLayer updates in place without reconstructing OutlineEffect
			host.options.set({
				selection: [meshB],
				selectionLayer: 14,
				patternScale: 1,
				multisampling: 0,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			expect(host.outline().effect()).toBe(initialEffect);
			expect(initialEffect.selection.has(meshA)).toBe(false);
			expect(initialEffect.selection.has(meshB)).toBe(true);
			expect(initialEffect.selection.layer).toBe(14);

			// updating patternScale and multisampling updates OutlineEffect in place
			host.options.set({
				selection: [meshB],
				selectionLayer: 14,
				patternScale: 3,
				multisampling: 4,
			});
			fixture.detectChanges();
			TestBed.flushEffects();

			const updatedEffect = host.outline().effect();
			expect(updatedEffect).toBe(initialEffect);
			expect(updatedEffect.patternScale).toBe(3);
			expect(updatedEffect.multisampling).toBe(4);
			expect(updatedEffect.selection.has(meshB)).toBe(true);
			expect(updatedEffect.selection.layer).toBe(14);

			// changing composer camera reconstructs OutlineEffect and disposes previous instance once
			const initialDisposeSpy = vi.spyOn(initialEffect, 'dispose');
			host.camera.set(nextCamera);
			fixture.detectChanges();
			TestBed.flushEffects();

			const rebuiltEffect = host.outline().effect();
			expect(rebuiltEffect).not.toBe(initialEffect);
			expect(initialDisposeSpy).toHaveBeenCalledTimes(1);
			expect(rebuiltEffect.patternScale).toBe(3);
			expect(rebuiltEffect.multisampling).toBe(4);
			expect(rebuiltEffect.selection.has(meshB)).toBe(true);
			expect(rebuiltEffect.selection.layer).toBe(14);
		});
	});
});
