import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	computed,
	effect,
	inject,
	input,
	untracked,
} from '@angular/core';
import { NgtArgs, NgtVector2, injectStore } from 'angular-three';
import { DepthCopyMode, DepthPickingPass } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffectComposer } from './effect-composer';
import { areOptionsEqual } from './pass-utils';

export type NgtpDepthPickingPacking = typeof THREE.RGBADepthPacking | typeof THREE.BasicDepthPacking;

/**
 * Configuration options for `NgtpDepthPicking`.
 */
export interface NgtpDepthPickingOptions {
	/**
	 * Output depth packing strategy.
	 * @default THREE.RGBADepthPacking
	 */
	depthPacking?: NgtpDepthPickingPacking;

	/**
	 * Depth copy mode.
	 * @default DepthCopyMode.SINGLE
	 */
	mode?: DepthCopyMode;
}

/** @internal */
export type DepthPickResult = { kind: 'hit'; point: THREE.Vector3 } | { kind: 'miss' } | { kind: 'canceled' };

interface PendingDepthRequest {
	x: number;
	y: number;
	cancelled: boolean;
	promise: Promise<number | null>;
	resolve: (depth: number | null) => void;
}

interface DepthPickingMaterialInternals {
	mode: DepthCopyMode;
	texelPosition: THREE.Vector2;
}

class ManagedDepthPickingPass extends DepthPickingPass {
	declare callback: ((depth: number) => void) | null;
	declare renderTarget: THREE.WebGLRenderTarget;

	private _enabled = true;
	private active: PendingDepthRequest | null = null;
	private inFlight: PendingDepthRequest | null = null;
	private queued: PendingDepthRequest | null = null;
	private activeNdc = new THREE.Vector2();
	private onQueuePromoted: () => void;

	constructor(options: NgtpDepthPickingOptions | undefined, onQueuePromoted: () => void) {
		super(options);
		this.onQueuePromoted = onQueuePromoted;

		// intercept enabled toggles without triggering TS2611 against Pass.enabled
		Object.defineProperty(this, 'enabled', {
			get: () => this._enabled,
			set: (value: boolean) => {
				this._enabled = value;
				if (!value) this.cancelPending();
			},
			configurable: true,
			enumerable: true,
		});
	}

	enqueue(x: number, y: number): Promise<number | null> {
		if (!this.inFlight && this.active && Object.is(this.active.x, x) && Object.is(this.active.y, y)) {
			if (this.queued) {
				const superseded = this.queued;
				this.queued = null;
				superseded.cancelled = true;
				superseded.resolve(null);
			}
			return this.active.promise;
		}

		if (this.queued && Object.is(this.queued.x, x) && Object.is(this.queued.y, y)) {
			return this.queued.promise;
		}

		let resolve!: (depth: number | null) => void;
		const promise = new Promise<number | null>((res) => {
			resolve = res;
		});
		const req: PendingDepthRequest = { x, y, cancelled: false, promise, resolve };

		if (!this.inFlight && !this.active) {
			this.active = req;
		} else {
			if (this.queued) {
				const superseded = this.queued;
				this.queued = null;
				superseded.cancelled = true;
				superseded.resolve(null);
			}
			this.queued = req;
		}

		return req.promise;
	}

	override render(
		renderer: THREE.WebGLRenderer,
		inputBuffer: THREE.WebGLRenderTarget | null,
		outputBuffer: THREE.WebGLRenderTarget | null,
		deltaTime?: number,
		stencilTest?: boolean,
	): void {
		if (!this.active) {
			super.render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest);
			return;
		}

		const req = this.active;
		this.active = null;
		this.inFlight = req;
		let pickedDepth = 0;
		let hasPicked = false;

		try {
			this.activeNdc.set(req.x, req.y);
			void super.readDepth(this.activeNdc);

			// clamp FULL-mode texelPosition so upstream Math.round(uv * size) stays inside [0, size - 1]
			const material = this.fullscreenMaterial as unknown as DepthPickingMaterialInternals;
			if (material.mode === DepthCopyMode.FULL) {
				const { width, height } = this.renderTarget;
				const px =
					width > 0 ? Math.min(Math.max(Math.floor(material.texelPosition.x * width), 0), width - 1) : 0;
				const py =
					height > 0 ? Math.min(Math.max(Math.floor(material.texelPosition.y * height), 0), height - 1) : 0;
				material.texelPosition.set(width > 0 ? px / width : 0, height > 0 ? py / height : 0);
			}

			this.callback = (depth: number) => {
				pickedDepth = depth;
				hasPicked = true;
			};
			super.render(renderer, inputBuffer, outputBuffer, deltaTime, stencilTest);
		} finally {
			this.callback = null;
			this.inFlight = null;
			if (!req.cancelled) {
				req.resolve(hasPicked ? pickedDepth : null);
			}
			if (!this.active && this.queued) {
				this.active = this.queued;
				this.queued = null;
				if (this._enabled) {
					this.onQueuePromoted();
				}
			}
		}
	}

	cancelPending(): void {
		// preserve capture callback while upstream super.render() is executing synchronously
		if (!this.inFlight) {
			this.callback = null;
		}
		const inFlight = this.inFlight;
		const active = this.active;
		const queued = this.queued;
		this.active = null;
		this.queued = null;

		if (inFlight && !inFlight.cancelled) {
			inFlight.cancelled = true;
			inFlight.resolve(null);
		}
		if (active && !active.cancelled) {
			active.cancelled = true;
			active.resolve(null);
		}
		if (queued && !queued.cancelled) {
			queued.cancelled = true;
			queued.resolve(null);
		}
	}
}

/**
 * Angular component that mounts a `DepthPickingPass` for GPU depth readback.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-depth-picking #depthPicking />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-depth-picking',
	template: `
		<ngt-primitive *args="[pass()]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpDepthPicking {
	/**
	 * Configuration options for the depth picking pass.
	 * @see NgtpDepthPickingOptions
	 */
	options = input<NgtpDepthPickingOptions>({});

	private passOptions = computed(
		() => {
			const { depthPacking, mode } = this.options();
			return { depthPacking, mode };
		},
		{ equal: areOptionsEqual },
	);

	private effectComposer = inject(NgtpEffectComposer, { optional: true });
	private store = injectStore();
	private destroyed = false;
	private composerEnabled = computed(() => this.effectComposer?.options().enabled ?? false);

	/**
	 * The underlying depth picking pass instance.
	 */
	protected pass = computed(
		() =>
			new ManagedDepthPickingPass(this.passOptions(), () => {
				if (!this.destroyed) this.store.snapshot.invalidate();
			}),
	);

	constructor() {
		effect((onCleanup) => {
			const pass = this.pass();
			onCleanup(() => {
				pass.cancelPending();
				pass.setDepthTexture(null as unknown as THREE.Texture);
				pass.dispose();
			});
		});

		effect((onCleanup) => {
			void this.effectComposer?.effectComposer();
			onCleanup(() => {
				untracked(this.pass).cancelPending();
			});
		});

		effect(() => {
			if (!this.composerEnabled()) {
				untracked(this.pass).cancelPending();
			}
		});

		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			untracked(this.pass).cancelPending();
		});
	}

	/**
	 * Reads the normalized depth value (`[0, 1]`) at the given NDC coordinates on the next rendered frame.
	 * Returns `null` if the request is superseded, canceled, or invalid.
	 */
	readDepth(ndc: NgtVector2 | THREE.Vector3): Promise<number | null> {
		return this._readDepth(ndc, true);
	}

	/**
	 * Reads depth at the given NDC coordinates and unprojects it into world space
	 * (assumes standard WebGL `[0, 1]` depth encoding).
	 * Returns `false` for background/far-plane hits or if the readback is canceled.
	 */
	async pickWorldPosition(x: number, y: number): Promise<THREE.Vector3 | false> {
		const result = await this._pickWorldPositionResult(x, y, true);
		return result.kind === 'hit' ? result.point : false;
	}

	/** @internal */
	_isActive(): boolean {
		return (
			!this.destroyed &&
			!!this.effectComposer &&
			!!untracked(this.effectComposer.effectComposer) &&
			untracked(this.composerEnabled) &&
			untracked(this.pass).enabled
		);
	}

	/** @internal */
	_readDepth(ndc: NgtVector2 | THREE.Vector3, invalidate: boolean): Promise<number | null> {
		if (!this._isActive()) {
			return Promise.resolve(null);
		}

		const pass = untracked(this.pass);

		let x: number;
		let y: number;
		if (typeof ndc === 'number') {
			x = ndc;
			y = ndc;
		} else if (Array.isArray(ndc)) {
			[x, y] = ndc;
		} else {
			x = ndc.x;
			y = ndc.y;
		}

		if (!Number.isFinite(x) || !Number.isFinite(y) || x < -1 || x > 1 || y < -1 || y > 1) {
			return Promise.resolve(null);
		}

		const promise = pass.enqueue(x, y);
		if (invalidate) this.store.snapshot.invalidate();
		return promise;
	}

	/** @internal */
	async _pickWorldPosition(x: number, y: number, invalidate: boolean): Promise<THREE.Vector3 | false> {
		const result = await this._pickWorldPositionResult(x, y, invalidate);
		return result.kind === 'hit' ? result.point : false;
	}

	/** @internal */
	async _pickWorldPositionResult(x: number, y: number, invalidate: boolean): Promise<DepthPickResult> {
		const camera = this.effectComposer ? untracked(this.effectComposer.camera) : null;
		if (!camera) return { kind: 'canceled' };

		const depth = await this._readDepth([x, y], invalidate);
		if (
			depth === null ||
			this.destroyed ||
			!this.effectComposer ||
			untracked(this.effectComposer.camera) !== camera
		) {
			return { kind: 'canceled' };
		}

		const ndcZ = depth * 2.0 - 1.0;
		if (1 - ndcZ <= 1e-7) return { kind: 'miss' };

		return { kind: 'hit', point: new THREE.Vector3(x, y, ndcZ).unproject(camera) };
	}
}
