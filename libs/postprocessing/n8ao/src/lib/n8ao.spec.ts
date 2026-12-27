import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NGT_STORE } from 'angular-three';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpN8AO } from './n8ao';

interface MockN8AOPostPassInstance {
	scene: THREE.Scene;
	camera: THREE.Camera;
	enabled: boolean;
	configuration: Record<string, unknown>;
	setQualityMode: ReturnType<typeof vi.fn>;
	dispose: ReturnType<typeof vi.fn>;
	firstFrame?: ReturnType<typeof vi.fn>;
}

const mockState = vi.hoisted(() => ({
	instances: [] as MockN8AOPostPassInstance[],
	createConfiguration: (): Record<string, unknown> => ({}),
	onSetQualityMode: null as ((instance: MockN8AOPostPassInstance, mode: string) => void) | null,
	includeFirstFrame: true,
}));

vi.mock('angular-three-postprocessing', () => ({
	NgtpEffectComposer: class NgtpEffectComposer {},
}));

vi.mock('n8ao', () => {
	class MockN8AOPostPass implements MockN8AOPostPassInstance {
		enabled = true;
		configuration: Record<string, unknown>;
		setQualityMode = vi.fn((mode: string) => {
			mockState.onSetQualityMode?.(this, mode);
		});
		dispose = vi.fn();
		firstFrame?: ReturnType<typeof vi.fn>;

		constructor(
			public scene: THREE.Scene,
			public camera: THREE.Camera,
		) {
			this.configuration = mockState.createConfiguration();
			if (mockState.includeFirstFrame) {
				this.firstFrame = vi.fn();
			}
			mockState.instances.push(this);
		}
	}

	return { N8AOPostPass: MockN8AOPostPass };
});

describe('NgtpN8AO', () => {
	let groupPasses: WeakSet<object>;
	let invalidateSpy: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		mockState.instances.length = 0;
		mockState.createConfiguration = () => ({});
		mockState.onSetQualityMode = null;
		mockState.includeFirstFrame = true;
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
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		const instance = mockState.instances[0];
		expect(instance.configuration['aoSamples']).toBe(16);
		expect(instance.configuration['intensity']).toBe(5);
		expect('depthAwareUpsampling' in instance.configuration).toBe(false);
		expect(instance.setQualityMode).not.toHaveBeenCalled();
	});

	it('calls setQualityMode with title-cased quality when mounted with a quality option', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high' });
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		const instance = mockState.instances[0];
		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.setQualityMode).toHaveBeenCalledWith('High');
	});

	it('re-applies non-preset configuration on options update without resetting preset fields, thrashing quality, or disposing', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high', intensity: 5 });
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		const instance = mockState.instances[0];
		expect(instance.configuration['intensity']).toBe(5);
		expect('aoSamples' in instance.configuration).toBe(false);
		expect('denoiseSamples' in instance.configuration).toBe(false);
		expect('denoiseRadius' in instance.configuration).toBe(false);
		expect('denoiseIterations' in instance.configuration).toBe(false);
		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.setQualityMode).toHaveBeenLastCalledWith('High');
		expect(instance.dispose).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', { quality: 'high', intensity: 2 });
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		expect(instance.configuration['intensity']).toBe(2);
		expect('aoSamples' in instance.configuration).toBe(false);
		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.setQualityMode).toHaveBeenLastCalledWith('High');
		expect(instance.dispose).not.toHaveBeenCalled();

		fixture.componentRef.setInput('options', { quality: 'ultra', intensity: 2 });
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		expect(instance.setQualityMode).toHaveBeenCalledTimes(2);
		expect(instance.setQualityMode).toHaveBeenLastCalledWith('Ultra');
		expect(instance.dispose).not.toHaveBeenCalled();
	});

	it('disposes the pass when the component is destroyed', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		const instance = mockState.instances[0];
		expect(instance.dispose).not.toHaveBeenCalled();

		fixture.destroy();

		expect(instance.dispose).toHaveBeenCalledTimes(1);
	});

	it('registers pass in groupPasses and toggles pass.enabled with invalidate on [enabled] updates', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();

		expect(mockState.instances).toHaveLength(1);
		const instance = mockState.instances[0];
		expect(groupPasses.has(instance)).toBe(true);
		expect(instance.enabled).toBe(false);
		expect(invalidateSpy).toHaveBeenCalled();

		invalidateSpy.mockClear();

		fixture.componentRef.setInput('enabled', true);
		fixture.detectChanges();

		expect(instance.enabled).toBe(true);
		expect(invalidateSpy).toHaveBeenCalledTimes(1);

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();

		expect(instance.enabled).toBe(false);
		expect(invalidateSpy).toHaveBeenCalledTimes(2);
	});

	it('calls invalidate on configuration updates', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		invalidateSpy.mockClear();

		fixture.componentRef.setInput('options', { intensity: 8 });
		fixture.detectChanges();

		expect(invalidateSpy).toHaveBeenCalledTimes(1);
	});

	it('ignores depthMips and neuralDenoise on n8ao v1 when keys are absent from configuration', () => {
		mockState.createConfiguration = () => ({
			logarithmicDepthBuffer: false,
		});

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', {
			depthMips: false,
			neuralDenoise: true,
			logarithmicDepthBuffer: true,
		});
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect('depthMips' in instance.configuration).toBe(false);
		expect('neuralDenoise' in instance.configuration).toBe(false);
		expect(instance.configuration['logarithmicDepthBuffer']).toBe(true);
	});

	it('applies and resets depthMips and neuralDenoise on n8ao v2', () => {
		mockState.createConfiguration = () => ({
			depthMips: true,
			neuralDenoise: false,
			denoiseRadius: 12,
		});

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { depthMips: false, neuralDenoise: true });
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.configuration['depthMips']).toBe(false);
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect('logarithmicDepthBuffer' in instance.configuration).toBe(false);

		fixture.componentRef.setInput('options', {});
		fixture.detectChanges();

		expect(instance.configuration['neuralDenoise']).toBe(false);
		expect(instance.configuration['depthMips']).toBe(true);
	});

	it('turns neuralDenoise off before applying denoiseRadius overrides', () => {
		const writes: Array<[string, unknown]> = [];
		const refusals: string[] = [];

		mockState.createConfiguration = () =>
			new Proxy<Record<string, unknown>>(
				{
					depthMips: true,
					neuralDenoise: false,
					denoiseRadius: 12,
				},
				{
					set(target, prop, value) {
						const key = String(prop);
						writes.push([key, value]);
						if (target['neuralDenoise'] && key === 'denoiseRadius' && value !== 12) {
							refusals.push(`refused ${key}=${String(value)}`);
							return true;
						}
						target[key] = value;
						return true;
					},
				},
			);

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 12 });
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect(refusals).toEqual([]);

		writes.length = 0;

		fixture.componentRef.setInput('options', { neuralDenoise: false, denoiseRadius: 6 });
		fixture.detectChanges();

		expect(refusals).toEqual([]);
		expect(instance.configuration['neuralDenoise']).toBe(false);
		expect(instance.configuration['denoiseRadius']).toBe(6);

		const neuralOffIdx = writes.findIndex(([k, v]) => k === 'neuralDenoise' && v === false);
		const radiusIdx = writes.findIndex(([k, v]) => k === 'denoiseRadius' && v === 6);
		expect(neuralOffIdx).toBeGreaterThanOrEqual(0);
		expect(radiusIdx).toBeGreaterThan(neuralOffIdx);
	});

	it('omits denoiseRadius while neuralDenoise is enabled so proxy refusal is never triggered', () => {
		const refusals: string[] = [];
		const radiusWrites: unknown[] = [];

		mockState.createConfiguration = () =>
			new Proxy<Record<string, unknown>>(
				{
					depthMips: true,
					neuralDenoise: false,
					denoiseRadius: 12,
					intensity: 5,
				},
				{
					set(target, prop, value) {
						const key = String(prop);
						if (key === 'denoiseRadius') {
							radiusWrites.push(value);
							if (target['neuralDenoise'] && value !== 12) {
								refusals.push(`refused denoiseRadius=${String(value)}`);
								return true;
							}
						}
						target[key] = value;
						return true;
					},
				},
			);

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 6, intensity: 3 });
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect(instance.configuration['intensity']).toBe(3);
		expect(radiusWrites).toEqual([]);
		expect(refusals).toEqual([]);

		fixture.componentRef.setInput('options', { neuralDenoise: true, denoiseRadius: 6, intensity: 4 });
		fixture.detectChanges();

		expect(instance.configuration['intensity']).toBe(4);
		expect(radiusWrites).toEqual([]);
		expect(refusals).toEqual([]);
	});

	it('does not re-run setQualityMode or thrash neuralDenoise on intensity updates when quality is unchanged', () => {
		let neuralWrites = 0;

		mockState.createConfiguration = () =>
			new Proxy<Record<string, unknown>>(
				{
					depthMips: true,
					neuralDenoise: false,
					denoiseRadius: 12,
					intensity: 5,
				},
				{
					set(target, prop, value) {
						const key = String(prop);
						if (key === 'neuralDenoise') {
							neuralWrites++;
						}
						target[key] = value;
						return true;
					},
				},
			);

		mockState.onSetQualityMode = (instance) => {
			instance.configuration['neuralDenoise'] = false;
			instance.configuration['denoiseRadius'] = 6;
		};

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high', neuralDenoise: true, intensity: 3 });
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.setQualityMode).toHaveBeenCalledWith('High');
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect(instance.configuration['intensity']).toBe(3);

		const writesAfterMount = neuralWrites;

		fixture.componentRef.setInput('options', { quality: 'high', neuralDenoise: true, intensity: 4 });
		fixture.detectChanges();

		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect(instance.configuration['intensity']).toBe(4);
		expect(neuralWrites).toBe(writesAfterMount);
	});

	it('filters denoiseIterations and out-of-range aoSamples/denoiseSamples while neuralDenoise is enabled and applies them once disabled', () => {
		const refusals: string[] = [];
		const writes: Array<[string, unknown]> = [];

		mockState.createConfiguration = () =>
			new Proxy<Record<string, unknown>>(
				{
					depthMips: true,
					neuralDenoise: false,
					denoiseRadius: 12,
					denoiseIterations: 2,
					aoSamples: 16,
					denoiseSamples: 8,
					intensity: 5,
				},
				{
					set(target, prop, value) {
						const key = String(prop);
						writes.push([key, value]);
						if (target['neuralDenoise']) {
							if (key === 'denoiseRadius' && value !== 12) {
								refusals.push(`refused ${key}=${String(value)}`);
								return true;
							}
							if (key === 'denoiseIterations' && value !== 2) {
								refusals.push(`refused ${key}=${String(value)}`);
								return true;
							}
							if (key === 'aoSamples' && (typeof value !== 'number' || value < 4 || value > 64)) {
								refusals.push(`refused ${key}=${String(value)}`);
								return true;
							}
							if (key === 'denoiseSamples' && (typeof value !== 'number' || value < 2 || value > 16)) {
								refusals.push(`refused ${key}=${String(value)}`);
								return true;
							}
						}
						target[key] = value;
						return true;
					},
				},
			);

		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseRadius: 6,
			denoiseIterations: 1,
			aoSamples: 2,
			denoiseSamples: 32,
			intensity: 3,
		});
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.configuration['neuralDenoise']).toBe(true);
		expect(instance.configuration['denoiseRadius']).toBe(12);
		expect(instance.configuration['denoiseIterations']).toBe(2);
		expect(instance.configuration['aoSamples']).toBe(16);
		expect(instance.configuration['denoiseSamples']).toBe(8);
		expect(instance.configuration['intensity']).toBe(3);
		expect(refusals).toEqual([]);

		// In-range aoSamples (4..64) and denoiseSamples (2..16) are applied while neuralDenoise is on
		fixture.componentRef.setInput('options', {
			neuralDenoise: true,
			denoiseRadius: 6,
			denoiseIterations: 1,
			aoSamples: 32,
			denoiseSamples: 16,
			intensity: 4,
		});
		fixture.detectChanges();

		expect(instance.configuration['aoSamples']).toBe(32);
		expect(instance.configuration['denoiseSamples']).toBe(16);
		expect(instance.configuration['denoiseRadius']).toBe(12);
		expect(instance.configuration['denoiseIterations']).toBe(2);
		expect(instance.configuration['intensity']).toBe(4);
		expect(refusals).toEqual([]);

		// Turning neuralDenoise off writes neuralDenoise=false first, then applies all configured values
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

		expect(refusals).toEqual([]);
		expect(instance.configuration['neuralDenoise']).toBe(false);
		expect(instance.configuration['denoiseRadius']).toBe(6);
		expect(instance.configuration['denoiseIterations']).toBe(1);
		expect(instance.configuration['aoSamples']).toBe(2);
		expect(instance.configuration['denoiseSamples']).toBe(32);

		const neuralOffIdx = writes.findIndex(([k, v]) => k === 'neuralDenoise' && v === false);
		expect(neuralOffIdx).toBeGreaterThanOrEqual(0);
		expect(writes.findIndex(([k, v]) => k === 'denoiseIterations' && v === 1)).toBeGreaterThan(neuralOffIdx);
		expect(writes.findIndex(([k, v]) => k === 'aoSamples' && v === 2)).toBeGreaterThan(neuralOffIdx);
		expect(writes.findIndex(([k, v]) => k === 'denoiseSamples' && v === 32)).toBeGreaterThan(neuralOffIdx);
	});

	it('calls firstFrame() only when enabled transitions false -> true and stays v1-safe when absent', () => {
		// 1) Initial mount with enabled=true: firstFrame() not called on mount or true->false; called on false->true
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		const instance = mockState.instances[0];
		expect(instance.firstFrame).toBeDefined();
		expect(instance.firstFrame).not.toHaveBeenCalled();

		fixture.componentRef.setInput('enabled', false);
		fixture.detectChanges();
		expect(instance.firstFrame).not.toHaveBeenCalled();

		fixture.componentRef.setInput('enabled', true);
		fixture.detectChanges();
		expect(instance.firstFrame).toHaveBeenCalledTimes(1);

		fixture.destroy();

		// 2) Initial mount with enabled=false, then enabled=true: calls firstFrame() once
		const disabledFirstFixture = TestBed.createComponent(NgtpN8AO);
		disabledFirstFixture.componentRef.setInput('enabled', false);
		disabledFirstFixture.detectChanges();

		const disabledFirstInstance = mockState.instances[1];
		expect(disabledFirstInstance.firstFrame).not.toHaveBeenCalled();

		disabledFirstFixture.componentRef.setInput('enabled', true);
		disabledFirstFixture.detectChanges();
		expect(disabledFirstInstance.firstFrame).toHaveBeenCalledTimes(1);

		disabledFirstFixture.destroy();

		// 3) v1 pass without firstFrame(): re-enabling does not throw
		mockState.includeFirstFrame = false;
		const v1Fixture = TestBed.createComponent(NgtpN8AO);
		v1Fixture.componentRef.setInput('enabled', false);
		v1Fixture.detectChanges();

		const v1Instance = mockState.instances[2];
		expect(v1Instance.firstFrame).toBeUndefined();

		expect(() => {
			v1Fixture.componentRef.setInput('enabled', true);
			v1Fixture.detectChanges();
		}).not.toThrow();
		expect(v1Instance.enabled).toBe(true);

		v1Fixture.destroy();
	});
});
