import {
	computed,
	DestroyRef,
	Directive,
	DOCUMENT,
	effect,
	inject,
	Injector,
	input,
	linkedSignal,
	output,
	Signal,
	signal,
	untracked,
} from '@angular/core';
import { beforeRender, pick } from 'angular-three';
import { assertInjector } from 'ngxtension/assert-injector';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';

/**
 * Configuration options for {@link NgtsPerformanceMonitor}.
 */
export interface NgtsPerformanceMonitorOptions {
	/**
	 * Sampling interval in milliseconds used to average frame rates.
	 * @default 250
	 */
	ms: number;
	/**
	 * Number of sampling buckets collected before evaluating incline or decline.
	 * @default 10
	 */
	iterations: number;
	/**
	 * Fraction of buckets that must cross a bound to trigger a transition.
	 * @default 0.75
	 */
	threshold: number;
	/**
	 * Increment/decrement applied to `factor` on each incline or decline.
	 * @default 0.1
	 */
	step: number;
	/**
	 * Initial performance factor clamped to `[0, 1]`.
	 * @default 0.5
	 */
	factor: number;
	/**
	 * Maximum number of incline/decline direction reversals before emitting `fallback` and freezing.
	 * @default Infinity
	 */
	flipflops: number;
	/**
	 * Returns `[lower, upper]` FPS thresholds for the observed refresh rate.
	 * @default (refreshrate) => (refreshrate > 100 ? [60, 100] : [40, 60])
	 */
	bounds: (refreshrate: number) => [lower: number, upper: number];
}

/**
 * Snapshot of the current performance monitor measurements.
 */
export interface NgtsPerformanceMonitorState {
	fps: number;
	refreshrate: number;
	factor: number;
	frames: readonly number[];
	averages: readonly number[];
}

/**
 * Callback hooks for {@link injectPerformanceMonitor}.
 */
export interface NgtsPerformanceMonitorCallbacks {
	incline?: (state: NgtsPerformanceMonitorState) => void;
	decline?: (state: NgtsPerformanceMonitorState) => void;
	change?: (state: NgtsPerformanceMonitorState) => void;
	fallback?: (state: NgtsPerformanceMonitorState) => void;
}

const defaultOptions: NgtsPerformanceMonitorOptions = {
	ms: 250,
	iterations: 10,
	threshold: 0.75,
	step: 0.1,
	factor: 0.5,
	flipflops: Infinity,
	bounds: (refreshrate) => (refreshrate > 100 ? [60, 100] : [40, 60]),
};

/**
 * Monitors frame rate over rolling sampling buckets and emits `incline`, `decline`,
 * `change`, and `fallback` signals without mutating renderer DPR automatically.
 *
 * Descendant components can subscribe to signals and lifecycle callbacks via
 * {@link injectPerformanceMonitor}.
 *
 * @example
 * ```html
 * <ngts-performance-monitor
 *     [options]="{ factor: 0.8 }"
 *     (incline)="onIncline($event)"
 *     (decline)="onDecline($event)"
 * >
 *     <app-scene />
 * </ngts-performance-monitor>
 * ```
 */
@Directive({ selector: 'ngts-performance-monitor' })
export class NgtsPerformanceMonitor {
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	incline = output<NgtsPerformanceMonitorState>();
	decline = output<NgtsPerformanceMonitorState>();
	change = output<NgtsPerformanceMonitorState>();
	fallback = output<NgtsPerformanceMonitorState>();

	private msOption = pick(this.options, 'ms');
	private iterationsOption = pick(this.options, 'iterations');
	private thresholdOption = pick(this.options, 'threshold');
	private factorOption = pick(this.options, 'factor');
	private flipflopsOption = pick(this.options, 'flipflops');
	private boundsOption = pick(this.options, 'bounds');

	private _factor = linkedSignal(() => THREE.MathUtils.clamp(this.factorOption(), 0, 1));
	readonly factor = this._factor.asReadonly();

	private _fps = signal(0);
	readonly fps = this._fps.asReadonly();

	private _refreshrate = signal(0);
	readonly refreshrate = this._refreshrate.asReadonly();

	private _frames = signal<readonly number[]>([]);
	private _averages = signal<readonly number[]>([]);

	readonly state = computed<NgtsPerformanceMonitorState>(() => ({
		fps: this.fps(),
		refreshrate: this.refreshrate(),
		factor: this.factor(),
		frames: this._frames(),
		averages: this._averages(),
	}));

	private document = inject(DOCUMENT, { optional: true });
	private subscribers = new Map<symbol, NgtsPerformanceMonitorCallbacks>();

	constructor() {
		let bucketElapsedMs = 0;
		let bucketFrames = 0;
		let framesBuffer: number[] = [];
		let averagesBuffer: number[] = [];
		let flips = 0;
		let lastDirection: -1 | 0 | 1 = 0;
		let hasFallenBack = false;

		effect(() => {
			// reset rolling window when sampling configuration changes
			this.msOption();
			this.iterationsOption();
			this.thresholdOption();
			this.boundsOption();
			this.flipflopsOption();

			bucketElapsedMs = 0;
			bucketFrames = 0;
			framesBuffer = [];
			averagesBuffer = [];
			flips = 0;
			lastDirection = 0;
			hasFallenBack = false;
			this._frames.set([]);
			this._averages.set([]);
		});

		beforeRender(({ delta }) => {
			const { ms, iterations, threshold, step, flipflops, bounds } = untracked(this.options);
			const deltaMs = delta * 1000;

			// discard suspended or background-tab gaps while keeping genuine low-fps stalls
			if (deltaMs <= 0 || deltaMs >= Math.max(1000, ms * 4) || this.document?.hidden) return;

			bucketElapsedMs += deltaMs;
			bucketFrames += 1;
			framesBuffer.push(Math.round(1000 / deltaMs));

			// small epsilon prevents floating-point drift on exact fractional frame deltas (e.g. 1/60)
			if (bucketElapsedMs < ms - 1e-6) return;

			const bucketFps = Math.round((bucketFrames * 1000) / bucketElapsedMs);
			const nextRefreshrate = Math.max(untracked(this._refreshrate), bucketFps);

			averagesBuffer.push(bucketFps);
			if (averagesBuffer.length > iterations) {
				averagesBuffer.shift();
			}

			this._fps.set(bucketFps);
			this._refreshrate.set(nextRefreshrate);
			this._frames.set(framesBuffer);
			framesBuffer = [];
			this._averages.set(averagesBuffer.slice());

			bucketElapsedMs = 0;
			bucketFrames = 0;

			if (averagesBuffer.length < iterations || hasFallenBack) return;

			const [lower, upper] = bounds(nextRefreshrate);
			const required = iterations * threshold;
			let inclineCount = 0;
			let declineCount = 0;

			for (const avg of averagesBuffer) {
				if (avg >= upper) inclineCount += 1;
				if (avg < lower) declineCount += 1;
			}

			if (inclineCount >= required) {
				if (lastDirection === -1) flips += 1;
				lastDirection = 1;

				if (flips >= flipflops) {
					hasFallenBack = true;
					this.notify('fallback', untracked(this.state));
					return;
				}

				const currentFactor = untracked(this._factor);
				const nextFactor = THREE.MathUtils.clamp(+(currentFactor + step).toFixed(10), 0, 1);
				this._factor.set(nextFactor);

				const snapshot = untracked(this.state);
				this.notify('incline', snapshot);
				if (nextFactor !== currentFactor) {
					this.notify('change', snapshot);
				}
				averagesBuffer = [];
			} else if (declineCount >= required) {
				if (lastDirection === 1) flips += 1;
				lastDirection = -1;

				if (flips >= flipflops) {
					hasFallenBack = true;
					this.notify('fallback', untracked(this.state));
					return;
				}

				const currentFactor = untracked(this._factor);
				const nextFactor = THREE.MathUtils.clamp(+(currentFactor - step).toFixed(10), 0, 1);
				this._factor.set(nextFactor);

				const snapshot = untracked(this.state);
				this.notify('decline', snapshot);
				if (nextFactor !== currentFactor) {
					this.notify('change', snapshot);
				}
				averagesBuffer = [];
			}
		});

		inject(DestroyRef).onDestroy(() => {
			this.subscribers.clear();
		});
	}

	/** @internal */
	register(callbacks: NgtsPerformanceMonitorCallbacks): () => void {
		const token = Symbol('ngts-perf-monitor-sub');
		this.subscribers.set(token, callbacks);
		return () => {
			this.subscribers.delete(token);
		};
	}

	private notify(event: keyof NgtsPerformanceMonitorCallbacks, state: NgtsPerformanceMonitorState) {
		this[event].emit(state);
		for (const subscriber of Array.from(this.subscribers.values())) {
			subscriber[event]?.(state);
		}
	}
}

/**
 * Injects the nearest ancestor {@link NgtsPerformanceMonitor} state signals and
 * optionally subscribes to its performance callbacks until the caller is destroyed.
 *
 * @param callbacks - Optional incline, decline, change, and fallback callbacks
 * @param options - Optional custom injector
 * @returns Readonly signals for `fps`, `factor`, `refreshrate`, and `state`
 *
 * @example
 * ```typescript
 * const perf = injectPerformanceMonitor({
 *     decline: ({ factor }) => console.log('declined to', factor),
 *     incline: ({ factor }) => console.log('inclined to', factor),
 * });
 * ```
 */
export function injectPerformanceMonitor(
	callbacks?: NgtsPerformanceMonitorCallbacks,
	options?: { injector?: Injector },
): {
	fps: Signal<number>;
	factor: Signal<number>;
	refreshrate: Signal<number>;
	state: Signal<NgtsPerformanceMonitorState>;
} {
	return assertInjector(injectPerformanceMonitor, options?.injector, () => {
		const monitor = inject(NgtsPerformanceMonitor, { optional: true });
		if (!monitor) {
			throw new Error(
				'[NGT Soba] injectPerformanceMonitor() must be called inside an <ngts-performance-monitor> scope.',
			);
		}

		if (callbacks) {
			const unregister = monitor.register(callbacks);
			inject(DestroyRef).onDestroy(unregister);
		}

		return {
			fps: monitor.fps,
			factor: monitor.factor,
			refreshrate: monitor.refreshrate,
			state: monitor.state,
		};
	});
}
