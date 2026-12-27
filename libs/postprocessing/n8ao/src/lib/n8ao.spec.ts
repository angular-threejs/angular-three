import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import * as THREE from 'three';
import { vi } from 'vitest';
import { NgtpN8AO } from './n8ao';

interface MockN8AOPostPassInstance {
	scene: THREE.Scene;
	camera: THREE.Camera;
	configuration: Record<string, unknown>;
	setQualityMode: ReturnType<typeof vi.fn>;
	dispose: ReturnType<typeof vi.fn>;
}

const mockInstances = vi.hoisted(() => [] as MockN8AOPostPassInstance[]);

vi.mock('angular-three-postprocessing', () => ({
	NgtpEffectComposer: class NgtpEffectComposer {},
}));

vi.mock('n8ao', () => {
	class MockN8AOPostPass implements MockN8AOPostPassInstance {
		configuration: Record<string, unknown> = {};
		setQualityMode = vi.fn();
		dispose = vi.fn();

		constructor(
			public scene: THREE.Scene,
			public camera: THREE.Camera,
		) {
			mockInstances.push(this);
		}
	}

	return { N8AOPostPass: MockN8AOPostPass };
});

describe('NgtpN8AO', () => {
	beforeEach(() => {
		mockInstances.length = 0;

		TestBed.configureTestingModule({
			imports: [NgtpN8AO],
			providers: [
				{
					provide: NgtpEffectComposer,
					useValue: {
						scene: signal(new THREE.Scene()),
						camera: signal(new THREE.PerspectiveCamera()),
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

		expect(mockInstances).toHaveLength(1);
		const instance = mockInstances[0];
		expect(instance.configuration['aoSamples']).toBe(16);
		expect(instance.configuration['intensity']).toBe(5);
		expect('depthAwareUpsampling' in instance.configuration).toBe(false);
		expect(instance.setQualityMode).not.toHaveBeenCalled();
	});

	it('calls setQualityMode with title-cased quality when mounted with a quality option', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high' });
		fixture.detectChanges();

		expect(mockInstances).toHaveLength(1);
		const instance = mockInstances[0];
		expect(instance.setQualityMode).toHaveBeenCalledTimes(1);
		expect(instance.setQualityMode).toHaveBeenCalledWith('High');
	});

	it('re-applies non-preset configuration and quality preset on options update without resetting preset fields or disposing', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.componentRef.setInput('options', { quality: 'high', intensity: 5 });
		fixture.detectChanges();

		expect(mockInstances).toHaveLength(1);
		const instance = mockInstances[0];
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

		expect(mockInstances).toHaveLength(1);
		expect(instance.configuration['intensity']).toBe(2);
		expect('aoSamples' in instance.configuration).toBe(false);
		expect(instance.setQualityMode).toHaveBeenCalledTimes(2);
		expect(instance.setQualityMode).toHaveBeenLastCalledWith('High');
		expect(instance.dispose).not.toHaveBeenCalled();
	});

	it('disposes the pass when the component is destroyed', () => {
		const fixture = TestBed.createComponent(NgtpN8AO);
		fixture.detectChanges();

		expect(mockInstances).toHaveLength(1);
		const instance = mockInstances[0];
		expect(instance.dispose).not.toHaveBeenCalled();

		fixture.destroy();

		expect(instance.dispose).toHaveBeenCalledTimes(1);
	});
});
