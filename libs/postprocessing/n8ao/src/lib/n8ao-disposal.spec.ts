// @ts-expect-error - n8ao is not typed
import { N8AOPostPass } from 'n8ao';

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_STORE } from 'angular-three';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpN8AO } from './n8ao';

vi.mock('angular-three-postprocessing', () => ({
	NgtpEffectComposer: class NgtpEffectComposer {},
}));

describe('NgtpN8AO (real n8ao lifecycle & disposal)', () => {
	let scene: THREE.Scene;
	let camera: THREE.PerspectiveCamera;
	let groupPasses: WeakSet<object>;
	let invalidateSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		scene = new THREE.Scene();
		camera = new THREE.PerspectiveCamera();
		groupPasses = new WeakSet<object>();
		invalidateSpy = vi.fn();

		TestBed.configureTestingModule({
			imports: [NgtpN8AO],
			providers: [
				{
					provide: NgtpEffectComposer,
					useValue: {
						scene: signal(scene),
						camera: signal(camera),
						groupPasses,
					},
				},
				{
					provide: NGT_STORE,
					useValue: {
						invalidate: signal(invalidateSpy),
						snapshot: { invalidate: invalidateSpy },
					},
				},
			],
		});
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('constructs a real N8AOPostPass directly and disposes cleanly', () => {
		const pass = new N8AOPostPass(scene, camera);
		expect(pass).toBeInstanceOf(N8AOPostPass);
		expect('depthMips' in pass.configuration).toBe(true);
		expect('neuralDenoise' in pass.configuration).toBe(true);
		expect(() => pass.dispose()).not.toThrow();
	});

	it('mounts NgtpN8AO with real n8ao, registers in groupPasses, applies v2 options without proxy refusal errors, and disposes cleanly on destroy', () => {
		const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', {
			depthMips: false,
			neuralDenoise: true,
			denoiseRadius: 6,
			intensity: 3,
		});
		fixture.detectChanges();

		const pass = (fixture.componentInstance as unknown as { effect: () => N8AOPostPass }).effect();
		expect(pass).toBeInstanceOf(N8AOPostPass);
		expect(groupPasses.has(pass)).toBe(true);
		expect(pass.enabled).toBe(true);
		expect(pass.configuration.depthMips).toBe(false);
		expect(pass.configuration.neuralDenoise).toBe(true);
		expect(pass.configuration.denoiseRadius).toBe(12);
		expect(pass.configuration.intensity).toBe(3);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', {
			quality: 'high',
			depthMips: false,
			neuralDenoise: true,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(pass.configuration.neuralDenoise).toBe(true);
		expect(pass.configuration.depthMips).toBe(false);
		expect(pass.configuration.intensity).toBe(4);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', {
			depthMips: true,
			neuralDenoise: false,
			denoiseRadius: 6,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(pass.configuration.neuralDenoise).toBe(false);
		expect(pass.configuration.depthMips).toBe(true);
		expect(pass.configuration.denoiseRadius).toBe(6);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();
		expect(pass.enabled).toBe(false);

		const disposeSpy = vi.spyOn(pass, 'dispose');
		expect(() => fixture.destroy()).not.toThrow();
		expect(disposeSpy).toHaveBeenCalledTimes(1);
		expect(consoleErrorSpy).not.toHaveBeenCalled();
	});

	it('protects borrowed composer depthTexture and disposes owned depthMipAtlas and quads once without double-disposing shared resources', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		const pass = (fixture.componentInstance as unknown as { effect: () => N8AOPostPass }).effect();
		const borrowedDepthTexture = new THREE.DepthTexture(64, 64);
		const depthDisposeSpy = vi.spyOn(borrowedDepthTexture, 'dispose');
		const depthMipAtlasDisposeSpy = vi.spyOn(pass.depthMipAtlas, 'dispose');
		const standardCompositerMaterialDisposeSpy = vi.spyOn(pass.standardCompositerMaterial, 'dispose');
		const standardDenoiseMaterialDisposeSpy = vi.spyOn(pass.standardDenoiseMaterial, 'dispose');
		const sharedQuadGeometry = (
			pass.effectShaderQuad.geometry ?? pass.effectShaderQuad._mesh.geometry
		) as THREE.BufferGeometry;
		const sharedQuadGeometryDisposeSpy = vi.spyOn(sharedQuadGeometry, 'dispose');
		const effectShaderMaterialDisposeSpy = vi.spyOn(pass.effectShaderQuad.material, 'dispose');
		const copyQuadMaterialDisposeSpy = vi.spyOn(pass.copyQuad.material, 'dispose');
		const passDisposeSpy = vi.spyOn(pass, 'dispose');

		pass.setDepthTexture(borrowedDepthTexture);
		expect(pass.depthTexture).toBe(borrowedDepthTexture);

		expect(() => fixture.destroy()).not.toThrow();

		expect(pass.depthTexture).toBeNull();
		expect(depthDisposeSpy).not.toHaveBeenCalled();
		expect(depthMipAtlasDisposeSpy).toHaveBeenCalledTimes(1);
		expect(standardCompositerMaterialDisposeSpy).toHaveBeenCalledTimes(1);
		expect(standardDenoiseMaterialDisposeSpy).toHaveBeenCalledTimes(1);
		expect(sharedQuadGeometryDisposeSpy).toHaveBeenCalledTimes(1);
		expect(effectShaderMaterialDisposeSpy).toHaveBeenCalledTimes(1);
		expect(copyQuadMaterialDisposeSpy).toHaveBeenCalledTimes(1);
		expect(passDisposeSpy).toHaveBeenCalledTimes(1);

		borrowedDepthTexture.dispose();
	});

	it('emits zero console.error refusals with out-of-range neural options on real n8ao@2.1.2 and restores them when neuralDenoise turns off', () => {
		const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseIterations: 1,
			denoiseRadius: 6,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 3,
		});
		fixture.detectChanges();

		const pass = (fixture.componentInstance as unknown as { effect: () => N8AOPostPass }).effect();
		expect(pass.configuration.neuralDenoise).toBe(true);
		expect(pass.configuration.denoiseRadius).toBe(12);
		expect(pass.configuration.denoiseIterations).toBe(2);
		expect(pass.configuration.aoSamples).toBe(16);
		expect(pass.configuration.denoiseSamples).toBe(8);
		expect(pass.configuration.intensity).toBe(3);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseIterations: 1,
			denoiseRadius: 6,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(pass.configuration.intensity).toBe(4);
		expect(pass.configuration.denoiseRadius).toBe(12);
		expect(pass.configuration.denoiseIterations).toBe(2);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', {
			neuralDenoise: false,
			denoiseIterations: 1,
			denoiseRadius: 6,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(pass.configuration.neuralDenoise).toBe(false);
		expect(pass.configuration.denoiseIterations).toBe(1);
		expect(pass.configuration.denoiseRadius).toBe(6);
		expect(pass.configuration.aoSamples).toBe(2);
		expect(pass.configuration.denoiseSamples).toBe(32);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.destroy();
		expect(consoleErrorSpy).not.toHaveBeenCalled();
	});

	it('resets needsFrame via firstFrame() on real n8ao@2.1.2 when re-enabled with accumulate: true', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { accumulate: true });
		fixture.detectChanges();

		const pass = (fixture.componentInstance as unknown as { effect: () => N8AOPostPass }).effect() as N8AOPostPass & {
			needsFrame: boolean;
			firstFrame: () => void;
		};
		const firstFrameSpy = vi.spyOn(pass, 'firstFrame');

		// Simulate rendered frames clearing needsFrame
		pass.needsFrame = false;

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();
		expect(firstFrameSpy).not.toHaveBeenCalled();
		expect(pass.needsFrame).toBe(false);

		fixture.componentRef.setInput('enabled', true);
		fixture.detectChanges();
		expect(firstFrameSpy).toHaveBeenCalledTimes(1);
		expect(pass.needsFrame).toBe(true);

		fixture.destroy();
	});
});
