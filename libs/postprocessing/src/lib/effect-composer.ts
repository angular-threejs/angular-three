import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	ElementRef,
	Renderer2,
	computed,
	effect,
	inject,
	input,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, getInstanceState, injectStore, pick } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import {
	CopyPass,
	DepthCopyPass,
	DepthDownsamplingPass,
	EffectComposer,
	EffectPass,
	NormalPass,
	Pass,
	RenderPass,
} from 'postprocessing';
import * as THREE from 'three';
import { Group } from 'three';
import { isWebGL2Available } from 'three-stdlib';
import {
	EffectGroupSlot,
	GeneratedEffectPass,
	NgtpEffectComposerMergeMode,
	PassEntry,
	areNodeListsEqual,
	orderedNodes,
	partitionEffects,
	registerComposerRebuildNotifier,
} from './pass-utils';
import { acquireAutoClearGuard, acquireToneMappingGuard, withPreservedAutoClear } from './renderer-guards';

export type { NgtpEffectComposerMergeMode } from './pass-utils';

/**
 * Configuration options for the effect composer.
 */
export interface NgtpEffectComposerOptions {
	/**
	 * Whether the effect composer is enabled.
	 * @default true
	 */
	enabled: boolean;

	/**
	 * Whether to use a depth buffer.
	 * @default undefined
	 */
	depthBuffer?: boolean;

	/**
	 * Whether to enable the normal pass.
	 * Only used for SSGI currently, leave it disabled for everything else unless it's needed.
	 * @default undefined
	 */
	enableNormalPass?: boolean;

	/**
	 * Whether to use a stencil buffer.
	 * @default undefined
	 */
	stencilBuffer?: boolean;

	/**
	 * Whether to auto-clear before rendering.
	 * @default true
	 */
	autoClear: boolean;

	/**
	 * Resolution scale for the effect composer.
	 * @default undefined
	 */
	resolutionScale?: number;

	/**
	 * Number of samples for multisampling anti-aliasing.
	 * Set to 0 to disable multisampling.
	 * @default 8
	 */
	multisampling: number;

	/**
	 * The texture data type for the frame buffer.
	 * @default THREE.HalfFloatType
	 */
	frameBufferType: THREE.TextureDataType;

	/**
	 * The render priority for the effect composer.
	 * Higher values render later.
	 * @default 1
	 */
	renderPriority: number;

	/**
	 * Custom camera to use for rendering effects.
	 * If not provided, uses the default camera from the store.
	 * @default undefined
	 */
	camera?: THREE.Camera;

	/**
	 * Custom scene to use for rendering effects.
	 * If not provided, uses the default scene from the store.
	 * @default undefined
	 */
	scene?: THREE.Scene;

	/**
	 * Whether the last pass automatically renders to screen.
	 * Set to `false` when rendering into an offscreen target or manually controlling `renderToScreen`.
	 * @default true
	 */
	autoRenderToScreen?: boolean;

	/**
	 * Strategy for merging contiguous effects into `EffectPass` instances.
	 *
	 * - `'auto'`: merges contiguous effects with at most one convolution effect and without
	 *   mixing convolution and `mainUv` effects in the same pass.
	 * - `'all'`: merges all contiguous effects unconditionally into a single pass
	 *   (incompatible combinations may throw in `postprocessing`).
	 * - `'none'`: creates a separate `EffectPass` per effect.
	 * @default 'auto'
	 */
	mergeMode?: NgtpEffectComposerMergeMode;

	/**
	 * Custom factory for creating the initial render pass instead of the default `RenderPass`.
	 * @default undefined
	 */
	renderPass?: (scene: THREE.Scene, camera: THREE.Camera) => Pass;
}

const defaultOptions: NgtpEffectComposerOptions = {
	enabled: true,
	renderPriority: 1,
	autoClear: true,
	multisampling: 8,
	frameBufferType: THREE.HalfFloatType,
	autoRenderToScreen: true,
	mergeMode: 'auto',
};

interface ComposerGeneration {
	composer: EffectComposer;
	initialRenderPass: Pass;
	initialRenderPassNeedsDepthBlit: boolean;
	normalPass: NormalPass | null;
	downSamplingPass: DepthDownsamplingPass | null;
	ownedBasePasses: Set<Pass>;
	disposed: boolean;
}

/**
 * Angular component that manages postprocessing effects for a Three.js scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-bloom [options]="{ intensity: 1, luminanceThreshold: 0.9 }" />
 *     <ngtp-vignette [options]="{ darkness: 0.5 }" />
 * </ngtp-effect-composer>
 * ```
 *
 * @example
 * ```html
 * <!-- with custom options -->
 * <ngtp-effect-composer [options]="{ multisampling: 4, autoClear: false }">
 *     <ngtp-smaa />
 *     <ngtp-tone-mapping />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-effect-composer',
	template: `
		<ngt-group #group>
			<ng-content />
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpEffectComposer {
	/**
	 * Configuration options for the effect composer.
	 * @see NgtpEffectComposerOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private store = injectStore();
	private renderer = inject(Renderer2);
	private destroyRef = inject(DestroyRef);

	private depthBuffer = pick(this.options, 'depthBuffer');
	private stencilBuffer = pick(this.options, 'stencilBuffer');
	private multisampling = pick(this.options, 'multisampling');
	private frameBufferType = pick(this.options, 'frameBufferType');
	private enableNormalPass = pick(this.options, 'enableNormalPass');
	private enabled = pick(this.options, 'enabled');
	private renderPriority = pick(this.options, 'renderPriority');
	private autoRenderToScreen = pick(this.options, 'autoRenderToScreen');
	private renderPass = pick(this.options, 'renderPass');

	private rebuildVersion = signal(0);
	private activeComposerGenerations = new Set<ComposerGeneration>();
	private activeTrailingCopyPass: CopyPass | null = null;
	private evictedGroupSlots = new Set<EffectGroupSlot>();

	/**
	 * Whether auto-clear is enabled for this composer.
	 */
	autoClear = pick(this.options, 'autoClear');

	/**
	 * Resolution scale configured on this composer.
	 */
	resolutionScale = pick(this.options, 'resolutionScale');

	/**
	 * Strategy for merging contiguous effects into `EffectPass` instances.
	 */
	mergeMode = computed<NgtpEffectComposerMergeMode>(() => this.options().mergeMode ?? 'auto');

	/**
	 * Registry of toggleable borrowed passes (such as those created by `NgtpEffectGroup` or `NgtpN8AO`).
	 * When a registered pass is terminal and `autoRenderToScreen` is enabled, the composer manages a
	 * trailing `CopyPass` fallback so toggling `pass.enabled` never blanks the screen.
	 */
	readonly groupPasses = new WeakSet<Pass>();

	/**
	 * The scene used for rendering effects.
	 * Uses custom scene from options if provided, otherwise uses the store's scene.
	 */
	scene = computed(() => this.options().scene ?? this.store.scene());

	/**
	 * The camera used for rendering effects.
	 * Uses custom camera from options if provided, otherwise uses the store's camera.
	 */
	camera = computed(() => this.options().camera ?? this.store.camera());

	private groupRef = viewChild.required<ElementRef<THREE.Group>>('group');

	private orderedChildren = computed(
		() => {
			const group = this.groupRef().nativeElement;
			const instanceState = getInstanceState(group);
			if (!instanceState) return [];
			return orderedNodes(group, instanceState.nonObjects(), this.renderer);
		},
		{ equal: areNodeListsEqual },
	);

	private priority = computed(() => {
		const enabled = this.enabled();
		if (!enabled) return 0;
		return this.renderPriority();
	});

	private composerData = computed<ComposerGeneration>(() => {
		const webGL2Available = isWebGL2Available();
		const [
			gl,
			scene,
			camera,
			depthBuffer,
			stencilBuffer,
			multisampling,
			frameBufferType,
			enableNormalPass,
			resolutionScale,
			renderPassFactory,
		] = [
			this.store.gl(),
			this.scene(),
			this.camera(),
			this.depthBuffer(),
			this.stencilBuffer(),
			this.multisampling(),
			this.frameBufferType(),
			this.enableNormalPass(),
			this.resolutionScale(),
			this.renderPass(),
		];

		const autoRenderToScreen = untracked(this.autoRenderToScreen) ?? true;

		// initialize composer without leaving gl.autoClear mutated if disabled
		const composer = withPreservedAutoClear(
			gl,
			() =>
				new EffectComposer(gl, {
					depthBuffer,
					stencilBuffer,
					multisampling: multisampling > 0 && webGL2Available ? multisampling : 0,
					frameBufferType,
				}),
		);

		let initialRenderPass: Pass | null = null;
		let downSamplingPass: DepthDownsamplingPass | null = null;
		let normalPass: NormalPass | null = null;
		const ownedBasePasses = new Set<Pass>();

		try {
			composer.autoRenderToScreen = autoRenderToScreen;

			// add initial render pass
			initialRenderPass = renderPassFactory ? renderPassFactory(scene, camera) : new RenderPass(scene, camera);
			composer.addPass(initialRenderPass);
			ownedBasePasses.add(initialRenderPass);

			// create normal pass
			if (enableNormalPass) {
				normalPass = new NormalPass(scene, camera);
				normalPass.enabled = false;
				composer.addPass(normalPass);
				ownedBasePasses.add(normalPass);
				if (resolutionScale !== undefined && webGL2Available) {
					downSamplingPass = new DepthDownsamplingPass({ normalBuffer: normalPass.texture, resolutionScale });
					downSamplingPass.enabled = false;
					composer.addPass(downSamplingPass);
					ownedBasePasses.add(downSamplingPass);
				}
			}
		} catch (err) {
			for (const pass of [downSamplingPass, normalPass, initialRenderPass]) {
				if (pass && !composer.passes.includes(pass)) {
					pass.dispose();
				}
			}
			composer.dispose();
			throw err;
		}

		const initialRenderPassNeedsDepthBlit = Boolean(
			(initialRenderPass as unknown as { needsDepthBlit?: boolean }).needsDepthBlit,
		);

		const generation: ComposerGeneration = {
			composer,
			initialRenderPass,
			initialRenderPassNeedsDepthBlit,
			normalPass,
			downSamplingPass,
			ownedBasePasses,
			disposed: false,
		};
		this.activeComposerGenerations.add(generation);

		return generation;
	});

	/**
	 * The underlying postprocessing EffectComposer instance.
	 * Can be used to access the composer directly for advanced use cases.
	 */
	effectComposer = pick(this.composerData, 'composer');
	normalPass = pick(this.composerData, 'normalPass');
	downSamplingPass = pick(this.composerData, 'downSamplingPass');

	/**
	 * Signals the composer to reconcile its pass list on the next effect flush.
	 * Any effect groups whose passes were evicted after an earlier initialization
	 * failure are also scheduled to regenerate their passes.
	 */
	requestRebuild(): void {
		if (this.evictedGroupSlots.size > 0) {
			for (const slot of this.evictedGroupSlots) {
				if (slot.needsRebuild) {
					slot.needsRebuild = false;
					slot.requestRebuild?.();
				}
			}
			this.evictedGroupSlots.clear();
		}
		this.rebuildVersion.update((v) => v + 1);
	}

	private disposeGeneration(gen: ComposerGeneration): void {
		if (gen.disposed) return;
		gen.disposed = true;
		this.activeComposerGenerations.delete(gen);

		const composerDepth =
			(gen.composer as unknown as { stableDepthTexture?: THREE.Texture | null }).stableDepthTexture ??
			gen.composer.inputBuffer?.depthTexture ??
			null;

		for (const pass of [...gen.composer.passes]) {
			if (!gen.ownedBasePasses.has(pass)) {
				gen.composer.removePass(pass);
				if (pass instanceof EffectPass) {
					const passDepth = pass.getDepthTexture();
					if (composerDepth !== null && passDepth === composerDepth) {
						pass.setDepthTexture(null as unknown as THREE.Texture);
					}
				} else if (pass instanceof DepthCopyPass) {
					pass.setDepthTexture(null as unknown as THREE.Texture);
				}
			}
		}

		gen.composer.dispose();
	}

	private syncRenderToScreen(
		gen: ComposerGeneration,
		trailingCopyPass: CopyPass | null,
		autoRenderToScreen: boolean,
	): void {
		const {
			composer,
			initialRenderPass,
			initialRenderPassNeedsDepthBlit,
			normalPass,
			downSamplingPass,
			ownedBasePasses,
		} = gen;
		const passes = composer.passes;

		const isAuxiliaryPass = (pass: Pass) =>
			pass === normalPass || pass === downSamplingPass || pass instanceof DepthCopyPass;

		const hasEnabledChildPass = passes.some(
			(pass) => !ownedBasePasses.has(pass) && pass !== trailingCopyPass && !isAuxiliaryPass(pass) && pass.enabled,
		);
		if (normalPass) normalPass.enabled = hasEnabledChildPass;
		if (downSamplingPass) downSamplingPass.enabled = hasEnabledChildPass;

		const syncInitialDepthBlit = () => {
			if (initialRenderPassNeedsDepthBlit) {
				(initialRenderPass as unknown as { needsDepthBlit: boolean }).needsDepthBlit =
					!initialRenderPass.renderToScreen;
			}
		};

		composer.autoRenderToScreen = autoRenderToScreen;
		if (!autoRenderToScreen) {
			syncInitialDepthBlit();
			return;
		}

		if (passes.length === 0) return;

		if (trailingCopyPass && passes[passes.length - 1] === trailingCopyPass) {
			const terminalPass = passes.length > 1 ? passes[passes.length - 2] : null;
			if (terminalPass && !isAuxiliaryPass(terminalPass) && terminalPass.enabled) {
				trailingCopyPass.enabled = false;
				for (const pass of passes) {
					pass.renderToScreen = pass === terminalPass;
				}
			} else {
				const hasEnabledUpstreamPass = passes.some(
					(pass) => pass !== trailingCopyPass && !isAuxiliaryPass(pass) && pass.enabled,
				);
				trailingCopyPass.enabled = hasEnabledUpstreamPass;
				for (const pass of passes) {
					pass.renderToScreen = hasEnabledUpstreamPass && pass === trailingCopyPass;
				}
			}
			syncInitialDepthBlit();
			return;
		}

		if (trailingCopyPass) {
			trailingCopyPass.enabled = false;
		}

		let lastEnabledPass: Pass | null = null;
		for (let i = passes.length - 1; i >= 0; i--) {
			const pass = passes[i];
			if (pass.enabled && !isAuxiliaryPass(pass)) {
				lastEnabledPass = pass;
				break;
			}
		}

		for (const pass of passes) {
			pass.renderToScreen = pass === lastEnabledPass;
		}
		syncInitialDepthBlit();
	}

	constructor() {
		extend({ Group });

		registerComposerRebuildNotifier(this, () => {
			this.rebuildVersion.update((v) => v + 1);
		});

		this.destroyRef.onDestroy(() => {
			this.evictedGroupSlots.clear();
			for (const gen of [...this.activeComposerGenerations]) {
				this.disposeGeneration(gen);
			}
		});

		// disable tone mapping and autoClear only while composer is enabled,
		// ref-counted per WebGLRenderer so multiple composers and user overrides stay safe.
		effect((onCleanup) => {
			if (!this.enabled()) return;
			const gl = this.store.gl();
			const releaseToneMapping = acquireToneMappingGuard(gl);
			const releaseAutoClear = acquireAutoClearGuard(gl);
			onCleanup(() => {
				releaseToneMapping();
				releaseAutoClear();
			});
		});

		const tempSize = new THREE.Vector2();
		effect(() => {
			const [composer, width, height, dpr, gl] = [
				this.effectComposer(),
				this.store.size.width(),
				this.store.size.height(),
				this.store.viewport.dpr(),
				this.store.gl(),
			];
			if (composer && gl) {
				if (gl.xr?.isPresenting) {
					const currentSize = gl.getSize(tempSize);
					composer.setSize(currentSize.width, currentSize.height);
				} else {
					let ownerStore = this.store;
					while (ownerStore.snapshot.previousRoot && ownerStore.snapshot.previousRoot.snapshot.gl === gl) {
						ownerStore = ownerStore.snapshot.previousRoot;
					}
					const ownerDpr = ownerStore === this.store ? dpr : ownerStore.snapshot.viewport.dpr;
					const ownerWidth = ownerStore === this.store ? width : ownerStore.snapshot.size.width;
					const ownerHeight = ownerStore === this.store ? height : ownerStore.snapshot.size.height;
					const currentSize = gl.getSize(tempSize);
					const dprChanged = gl.getPixelRatio() !== ownerDpr;
					const sizeChanged = currentSize.width !== ownerWidth || currentSize.height !== ownerHeight;
					if (dprChanged || sizeChanged) {
						const updateStyle =
							typeof HTMLCanvasElement !== 'undefined' && gl.domElement instanceof HTMLCanvasElement;
						if (dprChanged) {
							gl.setPixelRatio(ownerDpr);
						}
						gl.setSize(ownerWidth, ownerHeight, updateStyle);
					}
					composer.setSize(ownerWidth, ownerHeight);
				}
				this.store.snapshot.invalidate();
			}
		});

		effect((onCleanup) => {
			const [gen, camera, children, mergeMode, autoRenderToScreen] = [
				this.composerData(),
				this.camera(),
				this.orderedChildren(),
				this.mergeMode(),
				this.autoRenderToScreen() ?? true,
				this.rebuildVersion(),
			];
			const { composer, normalPass, downSamplingPass } = gen;

			const prevAutoRenderToScreen = composer.autoRenderToScreen;
			composer.autoRenderToScreen = autoRenderToScreen;
			if (prevAutoRenderToScreen && !autoRenderToScreen) {
				for (const pass of composer.passes) {
					pass.renderToScreen = false;
				}
			}

			const entries: PassEntry[] = partitionEffects(camera, children, mergeMode);
			const addedPasses: Pass[] = [];
			const addedBorrowedPasses = new Set<Pass>();
			let trailingCopyPass: CopyPass | null = null;
			let cleanedUp = false;

			const rollbackAndCleanup = () => {
				if (cleanedUp) return;
				cleanedUp = true;

				if (trailingCopyPass && this.activeTrailingCopyPass === trailingCopyPass) {
					this.activeTrailingCopyPass = null;
				}

				const composerDepth =
					(composer as unknown as { stableDepthTexture?: THREE.Texture | null }).stableDepthTexture ??
					composer.inputBuffer?.depthTexture ??
					null;

				for (let i = addedPasses.length - 1; i >= 0; i--) {
					composer.removePass(addedPasses[i]);
				}

				if (trailingCopyPass) {
					trailingCopyPass.dispose();
				}

				for (let i = entries.length - 1; i >= 0; i--) {
					const entry = entries[i];
					if (entry.owned) {
						entry.pass.dispose();
					} else if (addedBorrowedPasses.has(entry.pass) && entry.pass instanceof EffectPass) {
						const passDepth = entry.pass.getDepthTexture();
						if (composerDepth !== null && passDepth === composerDepth) {
							entry.pass.setDepthTexture(null as unknown as THREE.Texture);
						}
					} else if (addedBorrowedPasses.has(entry.pass) && entry.pass instanceof DepthCopyPass) {
						entry.pass.setDepthTexture(null as unknown as THREE.Texture);
					}
				}

				if (normalPass) normalPass.enabled = false;
				if (downSamplingPass) downSamplingPass.enabled = false;
			};

			onCleanup(rollbackAndCleanup);

			let failedEntry: PassEntry | null = null;
			try {
				for (const entry of entries) {
					if (autoRenderToScreen && this.groupPasses.has(entry.pass)) {
						entry.pass.renderToScreen = false;
					}
					addedPasses.push(entry.pass);
					if (!entry.owned) {
						addedBorrowedPasses.add(entry.pass);
					}
					failedEntry = entry;
					composer.addPass(entry.pass);
					failedEntry = null;
				}

				if (entries.length > 0 && autoRenderToScreen) {
					const lastEntry = entries[entries.length - 1];
					if (
						this.groupPasses.has(lastEntry.pass) ||
						lastEntry.pass instanceof DepthCopyPass ||
						(!lastEntry.owned && entries.some((entry) => entry.pass instanceof DepthCopyPass))
					) {
						trailingCopyPass = new CopyPass();
						addedPasses.push(trailingCopyPass);
						composer.addPass(trailingCopyPass);
					}
				}

				this.activeTrailingCopyPass = trailingCopyPass;
				this.syncRenderToScreen(gen, trailingCopyPass, autoRenderToScreen);
				this.store.snapshot.invalidate();
			} catch (err) {
				if (failedEntry?.groupSlot && failedEntry.pass instanceof GeneratedEffectPass) {
					const failedPass = failedEntry.pass;
					failedEntry.groupSlot.passes = failedEntry.groupSlot.passes.filter((pass) => pass !== failedPass);
					failedEntry.groupSlot.needsRebuild = true;
					this.evictedGroupSlots.add(failedEntry.groupSlot);
					failedPass.dispose();
				}
				rollbackAndCleanup();
				throw err;
			}
		});

		effect((onCleanup) => {
			const gen = this.composerData();
			for (const other of [...this.activeComposerGenerations]) {
				if (other !== gen) {
					this.disposeGeneration(other);
				}
			}
			onCleanup(() => {
				this.disposeGeneration(gen);
			});
		});

		beforeRender(
			({ delta }) => {
				const [gen, { enabled, autoClear, stencilBuffer, autoRenderToScreen }, gl] = [
					this.composerData(),
					this.options(),
					this.store.snapshot.gl,
				];

				if (enabled) {
					this.syncRenderToScreen(gen, this.activeTrailingCopyPass, autoRenderToScreen ?? true);
					const currentAutoClear = gl.autoClear;
					gl.autoClear = autoClear;
					try {
						if (stencilBuffer && !autoClear) gl.clearStencil();
						gen.composer.render(delta);
					} finally {
						gl.autoClear = currentAutoClear;
					}
				}
			},
			{ priority: this.priority },
		);
	}
}
