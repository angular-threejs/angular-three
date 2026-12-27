import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	input,
	output,
	Signal,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, injectStore, NgtArgs, NgtThreeElements, omit, pick } from 'angular-three';
import { SpriteAnimator, type SpriteAnimatorProps, type SpriteAnimatorType } from 'angular-three-soba/vanilla-exports';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

/**
 * Event payload emitted by `NgtsSpriteAnimator` lifecycle outputs (`started`, `ended`, `loopEnded`, `frame`).
 */
export interface NgtsSpriteAnimatorEvent {
	/**
	 * Active animation frame name, if configured.
	 */
	currentFrameName: string | undefined;
	/**
	 * Current zero-based frame index.
	 */
	currentFrame: number;
}

/**
 * Configuration options for the `NgtsSpriteAnimator` component.
 * Combines Three.js group element options with vanilla `SpriteAnimator` configuration.
 */
export type NgtsSpriteAnimatorOptions = Partial<
	Omit<NgtThreeElements['ngt-group'], 'attach' | 'dispose' | 'children'>
> &
	Omit<SpriteAnimatorProps, 'textureImageURL' | 'position' | 'onStart' | 'onEnd' | 'onLoopEnd' | 'onFrame'>;

const defaultSpriteAnimatorOptions: NgtsSpriteAnimatorOptions = {
	fps: 30,
	loop: true,
	autoPlay: true,
	asSprite: true,
	flipX: false,
	alphaTest: 0,
};

interface SpriteAnimatorInitConfig {
	textureImageURL: string;
	textureDataURL: string | undefined;
	numberOfFrames: number | undefined;
	animationNames: string[] | undefined;
	fps: number;
	loop: boolean;
	startFrame: number | undefined;
	endFrame: number | undefined;
	flipX: boolean;
	asSprite: boolean;
	alphaTest: number;
	autoPlay: boolean;
	restartCount: number;
}

function resolveValidFrameName(
	requested: string | undefined,
	animationNames: string[] | undefined,
): string | undefined {
	const nonEmpty = animationNames?.filter((n) => n.length > 0);
	if (nonEmpty && nonEmpty.length > 0) {
		if (requested && nonEmpty.includes(requested)) {
			return requested;
		}
		return nonEmpty[0];
	}
	return requested || undefined;
}

function isValidFrameNameUpdate(name: string | undefined, animationNames: string[] | undefined): name is string {
	if (!name) return false;
	if (animationNames && animationNames.length > 0) {
		return animationNames.includes(name);
	}
	return true;
}

function areStringArraysEqual(a: string[] | undefined, b: string[] | undefined): boolean {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}

function areInitConfigsEqual(a: SpriteAnimatorInitConfig, b: SpriteAnimatorInitConfig): boolean {
	return (
		a.textureImageURL === b.textureImageURL &&
		a.textureDataURL === b.textureDataURL &&
		a.numberOfFrames === b.numberOfFrames &&
		areStringArraysEqual(a.animationNames, b.animationNames) &&
		a.fps === b.fps &&
		a.loop === b.loop &&
		a.startFrame === b.startFrame &&
		a.endFrame === b.endFrame &&
		a.flipX === b.flipX &&
		a.asSprite === b.asSprite &&
		a.alphaTest === b.alphaTest &&
		a.autoPlay === b.autoPlay &&
		a.restartCount === b.restartCount
	);
}

const disposedResources = new WeakSet<object>();

function disposeOnce(resource: { dispose: () => void } | null | undefined) {
	if (!resource || disposedResources.has(resource)) return;
	disposedResources.add(resource);
	resource.dispose();
}

function disposeSpriteAnimator(instance: SpriteAnimatorType) {
	instance.group.traverse((child) => {
		if (child instanceof THREE.Mesh) {
			disposeOnce(child.geometry);
		}

		if (child instanceof THREE.Mesh || child instanceof THREE.Sprite) {
			const materials = Array.isArray(child.material) ? child.material : [child.material];
			for (const material of materials) {
				if (!material) continue;
				if ('map' in material && material.map instanceof THREE.Texture) {
					disposeOnce(material.map);
				}
				disposeOnce(material);
			}
		}
	});
}

/**
 * Animates a 2D sprite sheet either as a camera-facing `THREE.Sprite` (`asSprite: true`)
 * or as a double-sided `THREE.Mesh` plane (`asSprite: false`).
 * Supports horizontal image strips (`numberOfFrames`) and JSON atlas data (`textureDataURL`).
 *
 * Note: In JSON mode (`textureDataURL` set), `@pmndrs/vanilla`'s internal `TextureLoader.load` call
 * omits an error callback upstream, so a missing image texture in JSON mode remains pending without
 * rejecting `init()` (and therefore will not emit `loadError`).
 *
 * @example
 * ```html
 * <ngts-sprite-animator
 *   #animator="spriteAnimator"
 *   textureImageURL="/assets/sprites/explosion.png"
 *   [options]="{ numberOfFrames: 8, fps: 16, loop: true }"
 *   (loopEnded)="onLoop($event)"
 * />
 * ```
 */
@Component({
	selector: 'ngts-sprite-animator',
	exportAs: 'spriteAnimator',
	template: `
		<ngt-group #group [parameters]="parameters()">
			@if (animator(); as animator) {
				<ngt-primitive *args="[animator.group]" />
			}
			<ng-content />
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsSpriteAnimator {
	/**
	 * URL of the sprite sheet texture image to load.
	 */
	textureImageURL = input.required<string>();

	/**
	 * Configuration options for sprite sheet playback, frame layout, and group transform properties.
	 */
	options = input(defaultSpriteAnimatorOptions, { transform: mergeInputs(defaultSpriteAnimatorOptions) });

	/**
	 * Emitted once the sprite texture (and optional JSON atlas) has loaded and initial frame UVs are ready.
	 */
	started = output<NgtsSpriteAnimatorEvent>();

	/**
	 * Emitted when a non-looping animation finishes its final frame.
	 */
	ended = output<NgtsSpriteAnimatorEvent>();

	/**
	 * Emitted each time a looping animation wraps around to its starting frame.
	 */
	loopEnded = output<NgtsSpriteAnimatorEvent>();

	/**
	 * Emitted on each render frame while the animation is actively playing.
	 */
	frame = output<NgtsSpriteAnimatorEvent>();

	/**
	 * Emitted if loading the sprite sheet texture or JSON atlas rejects.
	 */
	loadError = output<unknown>();

	/**
	 * Reference to the outer Three.js `Group` element.
	 */
	groupRef = viewChild<ElementRef<THREE.Group>>('group');

	protected parameters = omit(this.options, [
		'startFrame',
		'endFrame',
		'fps',
		'frameName',
		'textureDataURL',
		'loop',
		'numberOfFrames',
		'autoPlay',
		'animationNames',
		'play',
		'pause',
		'flipX',
		'alphaTest',
		'asSprite',
	]);

	private frameName = pick(this.options, 'frameName');
	private playOption = pick(this.options, 'play');
	private pauseOption = pick(this.options, 'pause');

	private store = injectStore();
	private restartCount = signal(0);
	private animatorSignal = signal<SpriteAnimatorType | null>(null);
	private readySignal = signal(false);

	/**
	 * Read-only signal exposing the active vanilla `SpriteAnimator` instance, or `null` when disposed.
	 */
	readonly animator: Signal<SpriteAnimatorType | null> = this.animatorSignal.asReadonly();

	private generation = 0;
	private ready = false;
	private hasEnded = false;
	private playOnRestart = false;
	private isPlayingImperatively = false;
	private isPausedState = false;
	private prevPlay: boolean | undefined;
	private prevPause: boolean | undefined;

	private initConfig = computed<SpriteAnimatorInitConfig>(
		() => {
			const options = this.options();
			return {
				textureImageURL: this.textureImageURL(),
				textureDataURL: options.textureDataURL,
				numberOfFrames: options.numberOfFrames,
				animationNames: options.animationNames,
				fps: options.fps ?? 30,
				loop: options.loop ?? true,
				startFrame: options.startFrame,
				endFrame: options.endFrame,
				flipX: options.flipX ?? false,
				asSprite: options.asSprite ?? true,
				alphaTest: options.alphaTest ?? 0,
				autoPlay: options.autoPlay ?? true,
				restartCount: this.restartCount(),
			};
		},
		{ equal: areInitConfigsEqual },
	);

	constructor() {
		extend({ Group });

		effect((onCleanup) => {
			const config = this.initConfig();
			const numberOfFrames =
				!config.textureDataURL && config.numberOfFrames === undefined ? 1 : config.numberOfFrames;
			const initialFrameName = resolveValidFrameName(untracked(this.frameName), config.animationNames);

			const gen = ++this.generation;
			this.ready = false;
			this.readySignal.set(false);
			this.hasEnded = false;
			this.prevPlay = undefined;
			this.prevPause = undefined;

			let pendingStart: NgtsSpriteAnimatorEvent | undefined;
			const shouldPlay = this.playOnRestart || untracked(this.playOption);
			this.playOnRestart = false;
			this.isPlayingImperatively = shouldPlay === true;
			this.isPausedState = untracked(this.pauseOption) === true;

			const instance = SpriteAnimator({
				textureImageURL: config.textureImageURL,
				textureDataURL: config.textureDataURL,
				numberOfFrames,
				animationNames: config.animationNames,
				fps: config.fps,
				loop: config.loop,
				startFrame: config.startFrame,
				endFrame: config.endFrame,
				flipX: config.flipX,
				asSprite: config.asSprite,
				alphaTest: config.alphaTest,
				autoPlay: config.autoPlay,
				frameName: initialFrameName,
				play: shouldPlay,
				pause: untracked(this.pauseOption),
				onStart: (event: NgtsSpriteAnimatorEvent) => {
					if (gen !== this.generation) return;
					if (this.ready) {
						this.started.emit(event);
					} else {
						pendingStart = event;
					}
				},
				onEnd: (event: NgtsSpriteAnimatorEvent) => {
					if (gen !== this.generation) return;
					this.hasEnded = true;
					this.ended.emit(event);
				},
				onLoopEnd: (event: NgtsSpriteAnimatorEvent) => {
					if (gen !== this.generation) return;
					this.loopEnded.emit(event);
				},
				onFrame: (event: NgtsSpriteAnimatorEvent) => {
					if (gen !== this.generation) return;
					this.frame.emit(event);
				},
			});

			this.animatorSignal.set(instance);

			Promise.resolve(instance.init()).then(
				() => {
					if (gen !== this.generation) {
						disposeSpriteAnimator(instance);
						return;
					}
					this.ready = true;
					this.readySignal.set(true);
					this.store.snapshot.invalidate();
					if (pendingStart) {
						const ev = pendingStart;
						pendingStart = undefined;
						this.started.emit(ev);
					}
				},
				(err) => {
					if (gen !== this.generation) {
						disposeSpriteAnimator(instance);
						return;
					}
					this.ready = false;
					this.readySignal.set(false);
					this.loadError.emit(err);
				},
			);

			onCleanup(() => {
				this.generation++;
				this.ready = false;
				this.readySignal.set(false);
				disposeSpriteAnimator(instance);
				if (untracked(this.animatorSignal) === instance) {
					this.animatorSignal.set(null);
				}
			});
		});

		effect(() => {
			const animator = this.animator();
			const frameName = this.frameName();
			if (!animator || !this.readySignal()) return;
			const animationNames = untracked(this.initConfig).animationNames;
			if (!isValidFrameNameUpdate(frameName, animationNames)) return;
			animator.setFrameName(frameName);
			this.store.snapshot.invalidate();
		});

		effect(() => {
			const animator = this.animator();
			const play = this.playOption();
			const pause = this.pauseOption();
			const autoPlay = untracked(this.initConfig).autoPlay;
			if (!animator) return;

			if (pause === true) {
				this.isPausedState = true;
				animator.pauseAnimation();
			} else if (this.prevPause === true && !pause) {
				this.isPausedState = false;
				if (play !== false && (play === true || autoPlay !== false || this.isPlayingImperatively)) {
					if (this.hasEnded) {
						this.playOnRestart = true;
						this.restart();
					} else {
						animator.playAnimation();
						this.store.snapshot.invalidate();
					}
				}
			} else if (play === false && this.prevPlay === true) {
				this.isPlayingImperatively = false;
				this.isPausedState = true;
				animator.pauseAnimation();
			} else if (play === true) {
				this.isPausedState = false;
				if (this.hasEnded) {
					this.playOnRestart = true;
					this.restart();
				} else {
					animator.playAnimation();
					this.store.snapshot.invalidate();
				}
			}

			this.prevPlay = play;
			this.prevPause = pause;
		});

		beforeRender(() => {
			if (!this.ready || this.hasEnded) return;
			const animator = this.animator();
			if (!animator) return;
			try {
				animator.update();
			} catch (err) {
				this.ready = false;
				this.readySignal.set(false);
				this.loadError.emit(err);
				return;
			}
			if (
				this.ready &&
				!this.hasEnded &&
				!this.isPausedState &&
				this.store.snapshot.frameloop === 'demand' &&
				(untracked(this.initConfig).autoPlay !== false ||
					untracked(this.playOption) === true ||
					this.isPlayingImperatively)
			) {
				this.store.snapshot.invalidate();
			}
		});
	}

	/**
	 * Starts or resumes sprite animation playback.
	 * If a non-looping animation has already ended, recreates and restarts the animator cleanly.
	 */
	play(): void {
		this.isPlayingImperatively = true;
		this.isPausedState = false;
		if (this.hasEnded) {
			this.playOnRestart = true;
			this.restart();
			return;
		}
		this.animator()?.playAnimation();
		this.store.snapshot.invalidate();
	}

	/**
	 * Pauses sprite animation playback at the current frame.
	 */
	pause(): void {
		this.isPlayingImperatively = false;
		this.isPausedState = true;
		this.animator()?.pauseAnimation();
	}

	/**
	 * Recreates and re-initializes the underlying `SpriteAnimator` instance from its starting frame.
	 */
	restart(): void {
		this.restartCount.update((count) => count + 1);
	}

	/**
	 * Switches the active animation frame name in-place without reloading textures.
	 */
	setFrameName(name: string): void {
		const animator = this.animator();
		if (!animator) return;
		const animationNames = untracked(this.initConfig).animationNames;
		if (!isValidFrameNameUpdate(name, animationNames)) return;
		animator.setFrameName(name);
		this.store.snapshot.invalidate();
	}
}
