import { Component, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import { beforeRender, injectBeforeRender } from './before-render';

describe('beforeRender', () => {
	it('runs the callback on every frame with the frame state', async () => {
		const deltas: number[] = [];

		@Component({ template: '' })
		class SceneGraph {
			constructor() {
				beforeRender((state) => deltas.push(state.delta));
			}
		}

		const { advance } = NgtTestBed.create(SceneGraph);
		await advance(3, [0.1, 0.2, 0.3]);

		expect(deltas).toEqual([0.1, 0.2, 0.3]);
	});

	it('runs callbacks from lowest to highest priority', async () => {
		const calls: string[] = [];

		@Component({ template: '' })
		class SceneGraph {
			constructor() {
				beforeRender(() => calls.push('high'), { priority: 2 });
				beforeRender(() => calls.push('default'));
				beforeRender(() => calls.push('low'), { priority: -1 });
			}
		}

		const { advance } = NgtTestBed.create(SceneGraph);
		await advance(1);

		expect(calls).toEqual(['low', 'default', 'high']);
	});

	it('takes over rendering while a positive priority callback is registered', () => {
		const stops: Array<() => void> = [];

		@Component({ template: '' })
		class SceneGraph {
			constructor() {
				stops.push(beforeRender(() => {}, { priority: 1 }));
				stops.push(beforeRender(() => {}));
			}
		}

		const { store } = NgtTestBed.create(SceneGraph);
		expect(store.snapshot.internal.priority).toEqual(1);

		stops.forEach((stop) => stop());
		expect(store.snapshot.internal.priority).toEqual(0);
	});

	it('re-subscribes when a signal priority changes', async () => {
		const calls: string[] = [];
		const priority = signal(-1);

		@Component({ template: '' })
		class SceneGraph {
			constructor() {
				beforeRender(() => calls.push('signal'), { priority });
				beforeRender(() => calls.push('static'));
			}
		}

		const { fixture, advance } = NgtTestBed.create(SceneGraph);
		await advance(1);
		expect(calls).toEqual(['signal', 'static']);

		calls.length = 0;
		priority.set(1);
		fixture.detectChanges();
		await advance(1);

		expect(calls).toEqual(['static', 'signal']);
	});

	it('stops running after the returned function is called', async () => {
		const callback = vi.fn();
		let stop!: () => void;

		@Component({ template: '' })
		class SceneGraph {
			constructor() {
				stop = beforeRender(callback);
			}
		}

		const { store, advance } = NgtTestBed.create(SceneGraph);
		await advance(1);
		expect(callback).toHaveBeenCalledTimes(1);

		stop();
		await advance(2);

		expect(callback).toHaveBeenCalledTimes(1);
		expect(store.snapshot.internal.subscribers.some((record) => record.callback === callback)).toBe(false);
	});

	it('unsubscribes when the host component is destroyed', async () => {
		const callback = vi.fn();

		@Component({ selector: 'before-render-probe', template: '' })
		class Probe {
			constructor() {
				beforeRender(callback);
			}
		}

		@Component({
			template: `
				@if (show()) {
					<before-render-probe />
				}
			`,
			imports: [Probe],
		})
		class SceneGraph {
			show = signal(true);
		}

		const { fixture, sceneGraphComponentRef, advance } = NgtTestBed.create(SceneGraph);
		await advance(1);
		expect(callback).toHaveBeenCalledTimes(1);

		sceneGraphComponentRef.instance.show.set(false);
		fixture.detectChanges();
		await advance(2);

		expect(callback).toHaveBeenCalledTimes(1);
	});

	it('requires an injection context unless an injector is passed', async () => {
		@Component({ template: '' })
		class SceneGraph {}

		const { advance } = NgtTestBed.create(SceneGraph);
		const callback = vi.fn();

		expect(() => beforeRender(callback)).toThrow();

		const stop = beforeRender(callback, { injector: TestBed.inject(Injector) });
		TestBed.flushEffects();
		await advance(1);
		expect(callback).toHaveBeenCalledTimes(1);

		stop();
		await advance(1);
		expect(callback).toHaveBeenCalledTimes(1);
	});

	it('keeps injectBeforeRender as a deprecated alias', () => {
		expect(injectBeforeRender).toBe(beforeRender);
	});
});
