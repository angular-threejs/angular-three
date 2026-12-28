// @ts-expect-error - n8ao is not typed
import { N8AOPostPass } from 'n8ao';

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NGT_STORE } from 'angular-three';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpN8AO } from './n8ao';

interface N8AOPostPassLike {
	scene: THREE.Scene;
	camera: THREE.Camera;
	enabled: boolean;
	configuration: Record<string, unknown>;
	setQualityMode: (mode: string) => void;
	dispose: () => void;
	firstFrame?: () => void;
}

function getPass(fixture: ComponentFixture<NgtpN8AO>): N8AOPostPassLike {
	return (fixture.componentInstance as unknown as { effect: () => N8AOPostPassLike }).effect();
}

describe('NgtpN8AO', () => {
	let groupPasses: WeakSet<object>;
	let invalidateSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		groupPasses = new WeakSet<object>();
		invalidateSpy = vi.fn();

		TestBed.configureTestingModule({
			imports: [NgtpN8AO],
			providers: [
				{
					provide: NgtpEffectComposer,
					useValue: {
						scene: signal(new THREE.Scene()),
						camera: signal(new THREE.PerspectiveCamera()),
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

	it('applies default configuration without setting depthAwareUpsampling or calling setQualityMode', () => {
		const setQualitySpy = vi.spyOn(N8AOPostPass.prototype, 'setQualityMode');
		const writtenKeys: string[] = [];
		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				writtenKeys.push(String(prop));
				return Reflect.set(target, prop, value, receiver);
			},
		});
		fixture.detectChanges();

		expect(pass).toBeInstanceOf(N8AOPostPass);
		expect(pass.configuration['aoSamples']).toBe(16);
		expect(pass.configuration['intensity']).toBe(5);
		expect(writtenKeys).not.toContain('depthAwareUpsampling');
		expect(setQualitySpy).not.toHaveBeenCalled();

		fixture.destroy();
	});

	it('calls setQualityMode with title-cased quality when mounted with a quality option', () => {
		const setQualitySpy = vi.spyOn(N8AOPostPass.prototype, 'setQualityMode');
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high' });
		fixture.detectChanges();

		expect(setQualitySpy).toHaveBeenCalledTimes(1);
		expect(setQualitySpy).toHaveBeenCalledWith('High');

		fixture.destroy();
	});

	it('re-applies non-preset configuration on options update without resetting preset fields, thrashing quality, or disposing', () => {
		const setQualitySpy = vi.spyOn(N8AOPostPass.prototype, 'setQualityMode');
		const writtenKeys: string[] = [];
		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				writtenKeys.push(String(prop));
				return Reflect.set(target, prop, value, receiver);
			},
		});

		fixture.componentRef.setInput('options', { quality: 'high', intensity: 5 });
		fixture.detectChanges();

		const disposeSpy = vi.spyOn(pass, 'dispose');
		const highAoSamples = pass.configuration['aoSamples'];
		const highDenoiseSamples = pass.configuration['denoiseSamples'];
		const highDenoiseRadius = pass.configuration['denoiseRadius'];
		const highDenoiseIterations = pass.configuration['denoiseIterations'];

		expect(pass.configuration['intensity']).toBe(5);
		expect(setQualitySpy).toHaveBeenCalledTimes(1);
		expect(setQualitySpy).toHaveBeenLastCalledWith('High');
		expect(disposeSpy).not.toHaveBeenCalled();

		writtenKeys.length = 0;

		fixture.componentRef.setInput('options', {
			quality: 'high',
			intensity: 2,
			aoSamples: 4,
			denoiseSamples: 4,
			denoiseRadius: 4,
			denoiseIterations: 1,
		});
		fixture.detectChanges();

		expect(getPass(fixture)).toBe(pass);
		expect(pass.configuration['intensity']).toBe(2);
		expect(pass.configuration['aoSamples']).toBe(highAoSamples);
		expect(pass.configuration['denoiseSamples']).toBe(highDenoiseSamples);
		expect(pass.configuration['denoiseRadius']).toBe(highDenoiseRadius);
		expect(pass.configuration['denoiseIterations']).toBe(highDenoiseIterations);
		expect(writtenKeys).not.toContain('aoSamples');
		expect(writtenKeys).not.toContain('denoiseSamples');
		expect(writtenKeys).not.toContain('denoiseRadius');
		expect(writtenKeys).not.toContain('denoiseIterations');
		expect(setQualitySpy).toHaveBeenCalledTimes(1);
		expect(setQualitySpy).toHaveBeenLastCalledWith('High');
		expect(disposeSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', { quality: 'ultra', intensity: 2 });
		fixture.detectChanges();

		expect(getPass(fixture)).toBe(pass);
		expect(setQualitySpy).toHaveBeenCalledTimes(2);
		expect(setQualitySpy).toHaveBeenLastCalledWith('Ultra');
		expect(disposeSpy).not.toHaveBeenCalled();

		fixture.destroy();
	});

	it('disposes the pass when the component is destroyed', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		const pass = getPass(fixture);
		const disposeSpy = vi.spyOn(pass, 'dispose');
		expect(disposeSpy).not.toHaveBeenCalled();

		fixture.destroy();

		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});

	it('registers pass in groupPasses and toggles pass.enabled with invalidate on [enabled] updates', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();

		const pass = getPass(fixture);
		expect(groupPasses.has(pass)).toBe(true);
		expect(pass.enabled).toBe(false);
		expect(invalidateSpy).toHaveBeenCalled();

		invalidateSpy.mockClear();

		fixture.componentRef.setInput('enabled', true);
		fixture.detectChanges();

		expect(pass.enabled).toBe(true);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();

		expect(pass.enabled).toBe(false);
		expect(invalidateSpy).toHaveBeenCalledTimes(2);

		fixture.destroy();
	});

	it('calls invalidate on configuration updates', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		invalidateSpy.mockClear();

		fixture.componentRef.setInput('options', { intensity: 8 });
		fixture.detectChanges();

		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		fixture.destroy();
	});

	it('ignores depthMips and neuralDenoise on n8ao v1 when keys are absent from configuration', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		// simulate n8ao v1 configuration shape before effects run
		pass.configuration = { logarithmicDepthBuffer: false };

		fixture.componentRef.setInput('options', {
			depthMips: false,
			neuralDenoise: true,
			logarithmicDepthBuffer: true,
		});
		fixture.detectChanges();

		expect('depthMips' in pass.configuration).toBe(false);
		expect('neuralDenoise' in pass.configuration).toBe(false);
		expect(pass.configuration['logarithmicDepthBuffer']).toBe(true);

		fixture.destroy();
	});

	it('applies and resets depthMips and neuralDenoise on n8ao v2', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { depthMips: false, neuralDenoise: true });
		fixture.detectChanges();

		const pass = getPass(fixture);
		expect(pass.configuration['depthMips']).toBe(false);
		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect('logarithmicDepthBuffer' in pass.configuration).toBe(false);

		fixture.componentRef.setInput('options', {});
		fixture.detectChanges();

		expect(pass.configuration['neuralDenoise']).toBe(false);
		expect(pass.configuration['depthMips']).toBe(true);

		fixture.destroy();
	});

	it('turns neuralDenoise off before applying denoiseRadius overrides', () => {
		const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const writes: Array<[string, unknown]> = [];

		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				writes.push([String(prop), value]);
				return Reflect.set(target, prop, value, receiver);
			},
		});

		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 12 });
		fixture.detectChanges();

		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		writes.length = 0;

		fixture.componentRef.setInput('options', { neuralDenoise: false, denoiseRadius: 6 });
		fixture.detectChanges();

		expect(consoleErrorSpy).not.toHaveBeenCalled();
		expect(pass.configuration['neuralDenoise']).toBe(false);
		expect(pass.configuration['denoiseRadius']).toBe(6);

		const neuralOffIdx = writes.findIndex(([k, v]) => k === 'neuralDenoise' && v === false);
		const radiusIdx = writes.findIndex(([k, v]) => k === 'denoiseRadius' && v === 6);
		expect(neuralOffIdx).toBeGreaterThanOrEqual(0);
		expect(radiusIdx).toBeGreaterThan(neuralOffIdx);

		fixture.destroy();
	});

	it('omits denoiseRadius while neuralDenoise is enabled so proxy refusal is never triggered', () => {
		const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const radiusWrites: unknown[] = [];

		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				if (String(prop) === 'denoiseRadius') {
					radiusWrites.push(value);
				}
				return Reflect.set(target, prop, value, receiver);
			},
		});

		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 6, intensity: 3 });
		fixture.detectChanges();

		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect(pass.configuration['intensity']).toBe(3);
		expect(radiusWrites).toEqual([]);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 6, intensity: 4 });
		fixture.detectChanges();

		expect(pass.configuration['intensity']).toBe(4);
		expect(radiusWrites).toEqual([]);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		fixture.destroy();
	});

	it('does not re-run setQualityMode or thrash neuralDenoise on intensity updates when quality is unchanged', () => {
		const setQualitySpy = vi.spyOn(N8AOPostPass.prototype, 'setQualityMode');
		let neuralWrites = 0;

		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				if (String(prop) === 'neuralDenoise') {
					neuralWrites++;
				}
				return Reflect.set(target, prop, value, receiver);
			},
		});

		fixture.componentRef.setInput('options', { quality: 'high', neuralDenoise: true, intensity: 3 });
		fixture.detectChanges();

		expect(setQualitySpy).toHaveBeenCalledTimes(1);
		expect(setQualitySpy).toHaveBeenCalledWith('High');
		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect(pass.configuration['intensity']).toBe(3);

		const writesAfterMount = neuralWrites;

		fixture.componentRef.setInput('options', { quality: 'high', neuralDenoise: true, intensity: 4 });
		fixture.detectChanges();

		expect(setQualitySpy).toHaveBeenCalledTimes(1);
		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect(pass.configuration['intensity']).toBe(4);
		expect(neuralWrites).toBe(writesAfterMount);

		fixture.destroy();
	});

	it('filters denoiseIterations and out-of-range aoSamples/denoiseSamples while neuralDenoise is enabled and applies them once disabled', () => {
		const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const writes: Array<[string, unknown]> = [];

		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const realConfig = pass.configuration;
		pass.configuration = new Proxy(realConfig, {
			set(target, prop, value, receiver) {
				writes.push([String(prop), value]);
				return Reflect.set(target, prop, value, receiver);
			},
		});

		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseRadius: 6,
			denoiseIterations: 1,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 3,
		});
		fixture.detectChanges();

		expect(pass.configuration['neuralDenoise']).toBe(true);
		expect(pass.configuration['denoiseRadius']).toBe(12);
		expect(pass.configuration['denoiseIterations']).toBe(2);
		expect(pass.configuration['aoSamples']).toBe(16);
		expect(pass.configuration['denoiseSamples']).toBe(8);
		expect(pass.configuration['intensity']).toBe(3);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		// in-range aoSamples (4..64) and denoiseSamples (2..16) are applied while neuralDenoise is on
		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseRadius: 6,
			denoiseIterations: 1,
			aoSamples: 32,
			denoiseSamples: 16,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(pass.configuration['aoSamples']).toBe(32);
		expect(pass.configuration['denoiseSamples']).toBe(16);
		expect(pass.configuration['denoiseRadius']).toBe(12);
		expect(pass.configuration['denoiseIterations']).toBe(2);
		expect(pass.configuration['intensity']).toBe(4);
		expect(consoleErrorSpy).not.toHaveBeenCalled();

		// turning neuralDenoise off writes neuralDenoise=false first, then applies all configured values
		writes.length = 0;
		fixture.componentRef.setInput('options', {
			neuralDenoise: false,
			denoiseRadius: 6,
			denoiseIterations: 1,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(consoleErrorSpy).not.toHaveBeenCalled();
		expect(pass.configuration['neuralDenoise']).toBe(false);
		expect(pass.configuration['denoiseRadius']).toBe(6);
		expect(pass.configuration['denoiseIterations']).toBe(1);
		expect(pass.configuration['aoSamples']).toBe(2);
		expect(pass.configuration['denoiseSamples']).toBe(32);

		const neuralOffIdx = writes.findIndex(([k, v]) => k === 'neuralDenoise' && v === false);
		expect(neuralOffIdx).toBeGreaterThanOrEqual(0);
		expect(writes.findIndex(([k, v]) => k === 'denoiseIterations' && v === 1)).toBeGreaterThan(neuralOffIdx);
		expect(writes.findIndex(([k, v]) => k === 'aoSamples' && v === 2)).toBeGreaterThan(neuralOffIdx);
		expect(writes.findIndex(([k, v]) => k === 'denoiseSamples' && v === 32)).toBeGreaterThan(neuralOffIdx);

		fixture.destroy();
	});

	it('calls firstFrame() only when enabled transitions false -> true and stays v1-safe when absent', () => {
		// 1) initial mount with enabled=true: firstFrame() not called on mount or true->false; called on false->true
		const fixture = TestBed.createComponent(NgtpN8AO);
		const pass = getPass(fixture);
		const firstFrameSpy = vi.spyOn(pass as Required<N8AOPostPassLike>, 'firstFrame');
		fixture.detectChanges();

		expect(firstFrameSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();
		expect(firstFrameSpy).not.toHaveBeenCalled();

		fixture.componentRef.setInput('enabled', true);
		fixture.detectChanges();
		expect(firstFrameSpy).toHaveBeenCalledTimes(1);

		fixture.destroy();

		// 2) initial mount with enabled=false, then enabled=true: calls firstFrame() once
		const disabledFirstFixture = TestBed.createComponent(NgtpN8AO);
		const disabledFirstPass = getPass(disabledFirstFixture);
		const disabledFirstSpy = vi.spyOn(disabledFirstPass as Required<N8AOPostPassLike>, 'firstFrame');
		disabledFirstFixture.componentRef.setInput('enabled', false);
		disabledFirstFixture.detectChanges();

		expect(disabledFirstSpy).not.toHaveBeenCalled();

		disabledFirstFixture.componentRef.setInput('enabled', true);
		disabledFirstFixture.detectChanges();
		expect(disabledFirstSpy).toHaveBeenCalledTimes(1);

		disabledFirstFixture.destroy();

		// 3) v1 pass without firstFrame(): re-enabling does not throw
		const v1Fixture = TestBed.createComponent(NgtpN8AO);
		const v1Pass = getPass(v1Fixture);
		Object.defineProperty(v1Pass, 'firstFrame', { value: undefined, configurable: true });
		v1Fixture.componentRef.setInput('enabled', false);
		v1Fixture.detectChanges();

		expect(v1Pass.firstFrame).toBeUndefined();

		expect(() => {
			v1Fixture.componentRef.setInput('enabled', true);
			v1Fixture.detectChanges();
		}).not.toThrow();
		expect(v1Pass.enabled).toBe(true);

		v1Fixture.destroy();
	});
});
