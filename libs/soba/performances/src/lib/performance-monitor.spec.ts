import { Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { describe, expect, it, vi } from 'vitest';
import {
	injectPerformanceMonitor,
	NgtsPerformanceMonitor,
	NgtsPerformanceMonitorCallbacks,
	NgtsPerformanceMonitorOptions,
	NgtsPerformanceMonitorState,
} from './performance-monitor';

function getInstance<T>(ref: { instance: unknown }): T {
	return ref.instance as T;
}

@Component({
	selector: 'test-perf-child',
	template: '',
})
class PerfChild {
	inclineSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	declineSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	changeSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	fallbackSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();

	perf = injectPerformanceMonitor({
		incline: (state) => this.inclineSpy(state),
		decline: (state) => this.declineSpy(state),
		change: (state) => this.changeSpy(state),
		fallback: (state) => this.fallbackSpy(state),
	});
}

@Component({
	template: `
		<ngts-performance-monitor
			[options]="options()"
			(incline)="inclineSpy($event)"
			(decline)="declineSpy($event)"
			(change)="changeSpy($event)"
			(fallback)="fallbackSpy($event)"
		>
			@if (showChild()) {
				<test-perf-child />
			}
		</ngts-performance-monitor>
	`,
	imports: [NgtsPerformanceMonitor, PerfChild],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class MonitorScene {
	options = signal<Partial<NgtsPerformanceMonitorOptions>>({});
	showChild = signal(false);

	monitor = viewChild.required(NgtsPerformanceMonitor);
	child = viewChild(PerfChild);

	inclineSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	declineSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	changeSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
	fallbackSpy = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
}

@Component({
	template: `
		<ngts-performance-monitor [options]="{ factor: 0.8 }" />
	`,
	imports: [NgtsPerformanceMonitor],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class InitialFactorScene {
	monitor = viewChild.required(NgtsPerformanceMonitor);
}

@Component({
	template: '',
})
class OrphanConsumer {
	perf = injectPerformanceMonitor();
}

describe(NgtsPerformanceMonitor.name, () => {
	it('preserves literal initial [options]="{ factor: 0.8 }" on creation', () => {
		const { sceneGraphComponentRef } = NgtTestBed.create(InitialFactorScene);
		expect(getInstance<InitialFactorScene>(sceneGraphComponentRef).monitor().factor()).toBe(0.8);
	});

	it('updates factor when option changes, suppresses redundant change at bounds, and never mutates DPR automatically', async () => {
		const { fixture, sceneGraphComponentRef, store, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);
		const setDprSpy = vi.spyOn(store.snapshot, 'setDpr');

		instance.options.set({ factor: 0.8 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.monitor().factor()).toBe(0.8);

		// advance steady 60 Hz frames to trigger incline
		await advance(150, 1 / 60);
		expect(instance.monitor().factor()).toBe(0.9);
		expect(setDprSpy).not.toHaveBeenCalled();

		// changing options.factor overrides linkedSignal with clamped value
		instance.options.set({ factor: 1.5 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(instance.monitor().factor()).toBe(1);

		// inclining while already at 1 emits incline but not change
		const changeCallsBefore = instance.changeSpy.mock.calls.length;
		await advance(150, 1 / 60);
		expect(instance.inclineSpy).toHaveBeenCalledTimes(2);
		expect(instance.changeSpy).toHaveBeenCalledTimes(changeCallsBefore);

		instance.options.set({ factor: -0.25 });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(instance.monitor().factor()).toBe(0);
	});

	it('triggers incline and change under steady 60 Hz', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 10 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// 15 frames at 1/60s = 250ms per bucket; 10 buckets = 150 frames
		await advance(150, 1 / 60);

		expect(instance.inclineSpy).toHaveBeenCalledTimes(1);
		expect(instance.changeSpy).toHaveBeenCalledTimes(1);
		expect(instance.declineSpy).not.toHaveBeenCalled();

		const emitted = instance.inclineSpy.mock.calls[0][0];
		expect(emitted.fps).toBe(60);
		expect(emitted.refreshrate).toBe(60);
		expect(emitted.factor).toBe(0.6);
		expect(emitted.frames.length).toBe(15);
		expect(emitted.averages.length).toBe(10);
		expect(instance.monitor().factor()).toBe(0.6);
		expect(instance.monitor().fps()).toBe(60);
		expect(instance.monitor().refreshrate()).toBe(60);
	});

	it('triggers decline and change under steady 20 Hz', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 10 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// 5 frames at 1/20s = 250ms per bucket; 10 buckets = 50 frames
		await advance(50, 1 / 20);

		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
		expect(instance.changeSpy).toHaveBeenCalledTimes(1);
		expect(instance.inclineSpy).not.toHaveBeenCalled();

		const emitted = instance.declineSpy.mock.calls[0][0];
		expect(emitted.fps).toBe(20);
		expect(emitted.factor).toBe(0.4);
		expect(instance.monitor().factor()).toBe(0.4);
	});

	it('does not discard severe 4 FPS stalls (delta = 0.25) and triggers decline', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 5 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// 1 frame at 0.25s = 250ms per bucket; 5 buckets = 5 frames
		await advance(5, 0.25);

		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
		expect(instance.changeSpy).toHaveBeenCalledTimes(1);
		expect(instance.monitor().fps()).toBe(4);
		expect(instance.monitor().factor()).toBe(0.4);
	});

	it('discards suspended gaps (delta = 2.0) and hidden document frames without false decline', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 3 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// suspended 2-second gaps exceed max(1000, ms * 4) and must be discarded
		await advance(10, 2.0);
		expect(instance.declineSpy).not.toHaveBeenCalled();
		expect(instance.changeSpy).not.toHaveBeenCalled();
		expect(instance.monitor().fps()).toBe(0);
		expect(instance.monitor().factor()).toBe(0.5);

		// frames while document is hidden must also be discarded
		const hiddenSpy = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
		try {
			await advance(30, 1 / 20);
		} finally {
			hiddenSpy.mockRestore();
		}

		expect(instance.declineSpy).not.toHaveBeenCalled();
		expect(instance.monitor().factor()).toBe(0.5);
	});

	it('emits fallback once when flipflops limit is reached and freezes further emissions', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 2, flipflops: 1 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// first transition: decline (lastDirection = -1, flips = 0)
		await advance(10, 1 / 20);
		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
		expect(instance.fallbackSpy).not.toHaveBeenCalled();
		expect(instance.monitor().factor()).toBe(0.4);

		// reversal to incline: flips increments to 1 >= flipflops -> emits fallback and freezes
		await advance(30, 1 / 60);
		expect(instance.fallbackSpy).toHaveBeenCalledTimes(1);
		expect(instance.inclineSpy).not.toHaveBeenCalled();
		expect(instance.changeSpy).toHaveBeenCalledTimes(1);
		expect(instance.monitor().factor()).toBe(0.4);

		// further frames in either direction emit nothing after fallback
		await advance(60, 1 / 60);
		await advance(20, 1 / 20);
		expect(instance.fallbackSpy).toHaveBeenCalledTimes(1);
		expect(instance.inclineSpy).not.toHaveBeenCalled();
		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
		expect(instance.changeSpy).toHaveBeenCalledTimes(1);
	});

	it('resets rolling window when sampling config changes', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, ms: 250, iterations: 4 });
		fixture.detectChanges();
		TestBed.flushEffects();

		// fill 3 of 4 decline buckets (not yet enough to emit)
		await advance(15, 1 / 20);
		expect(instance.monitor().state().averages.length).toBe(3);
		expect(instance.declineSpy).not.toHaveBeenCalled();

		// changing iterations resets rolling window and clears buffered averages
		instance.options.set({ factor: 0.5, ms: 250, iterations: 3 });
		fixture.detectChanges();
		TestBed.flushEffects();

		expect(instance.monitor().state().averages.length).toBe(0);
		expect(instance.monitor().state().frames.length).toBe(0);

		// 2 more buckets should NOT emit since window was reset (needs full 3 buckets)
		await advance(10, 1 / 20);
		expect(instance.declineSpy).not.toHaveBeenCalled();

		// 3rd bucket completes the fresh window and emits decline
		await advance(5, 1 / 20);
		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
	});

	it('streams signals and callbacks via injectPerformanceMonitor and unregisters on child destroy', async () => {
		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(MonitorScene);
		const instance = getInstance<MonitorScene>(sceneGraphComponentRef);

		instance.options.set({ factor: 0.5, step: 0.1, ms: 250, iterations: 2 });
		instance.showChild.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();

		const child = instance.child()!;
		expect(child).toBeDefined();
		expect(child.perf.factor()).toBe(0.5);

		// trigger incline while child is mounted
		await advance(30, 1 / 60);
		expect(child.perf.factor()).toBe(0.6);
		expect(child.perf.fps()).toBe(60);
		expect(child.perf.refreshrate()).toBe(60);
		expect(child.perf.state().factor).toBe(0.6);
		expect(child.inclineSpy).toHaveBeenCalledTimes(1);
		expect(child.changeSpy).toHaveBeenCalledTimes(1);

		// unmount child and verify callbacks stop firing (no leak)
		instance.showChild.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		await advance(10, 1 / 20);
		expect(instance.declineSpy).toHaveBeenCalledTimes(1);
		expect(child.declineSpy).not.toHaveBeenCalled();
		expect(child.changeSpy).toHaveBeenCalledTimes(1);
	});

	it('throws a descriptive error when injectPerformanceMonitor is called outside a monitor scope', () => {
		expect(() => NgtTestBed.create(OrphanConsumer)).toThrowError(
			'[NGT Soba] injectPerformanceMonitor() must be called inside an <ngts-performance-monitor> scope.',
		);
	});

	it('keeps surviving subscriber active when two children register the same callback object reference and one destroys', async () => {
		const sharedIncline = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
		const sharedDecline = vi.fn<(state: NgtsPerformanceMonitorState) => void>();
		const sharedCallbacks: NgtsPerformanceMonitorCallbacks = {
			incline: sharedIncline,
			decline: sharedDecline,
		};

		@Component({
			selector: 'test-shared-perf-child-a',
			template: '',
		})
		class SharedPerfChildA {
			perf = injectPerformanceMonitor(sharedCallbacks);
		}

		@Component({
			selector: 'test-shared-perf-child-b',
			template: '',
		})
		class SharedPerfChildB {
			perf = injectPerformanceMonitor(sharedCallbacks);
		}

		@Component({
			template: `
				<ngts-performance-monitor [options]="{ factor: 0.5, step: 0.1, ms: 250, iterations: 2 }">
					@if (showA()) {
						<test-shared-perf-child-a />
					}
					@if (showB()) {
						<test-shared-perf-child-b />
					}
				</ngts-performance-monitor>
			`,
			imports: [NgtsPerformanceMonitor, SharedPerfChildA, SharedPerfChildB],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SharedCallbacksScene {
			showA = signal(true);
			showB = signal(true);
		}

		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(SharedCallbacksScene);
		const instance = getInstance<SharedCallbacksScene>(sceneGraphComponentRef);

		// both children active -> shared callback fires twice per incline
		await advance(30, 1 / 60);
		expect(sharedIncline).toHaveBeenCalledTimes(2);

		// destroy first child -> surviving second child must still receive callbacks
		instance.showA.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		await advance(10, 1 / 20);
		expect(sharedDecline).toHaveBeenCalledTimes(1);

		// destroy second child -> callbacks stop completely
		instance.showB.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();

		await advance(30, 1 / 60);
		expect(sharedIncline).toHaveBeenCalledTimes(2);
	});
});
