import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	inject,
	input,
	Signal,
	untracked,
} from '@angular/core';
import { beforeRender, NgtArgs, NgtThreeElements, omit, pick } from 'angular-three';
import { Stars, type StarsProps } from 'angular-three-soba/vanilla-exports';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';

/**
 * Configuration options for the NgtsStars component.
 * Combines Three.js points element options with starfield-specific properties.
 */
export type NgtsStarsOptions = Partial<
	Omit<NgtThreeElements['ngt-points'], 'geometry' | 'material' | 'attach' | 'dispose' | 'children'>
> &
	StarsProps;

/**
 * Default options for the starfield effect.
 * @default { radius: 100, depth: 50, count: 5000, factor: 4, saturation: 0, fade: false, speed: 1 }
 */
const defaultStarsOptions: NgtsStarsOptions = {
	radius: 100,
	depth: 50,
	count: 5000,
	factor: 4,
	saturation: 0,
	fade: false,
	speed: 1,
};

/**
 * Renders a shader-based pulsing starfield in 3D space.
 * Generates stars distributed across a spherical shell with configurable radius,
 * depth, density, color saturation, soft circular fade, and pulsing speed.
 *
 * Structural options (`radius`, `depth`, `count`, `factor`, `saturation`) recreate
 * the underlying `Stars` geometry and dispose the previous resources. Updating
 * `speed` or `fade` mutates the existing instance in place without re-randomizing
 * star positions.
 *
 * @example
 * ```html
 * <ngts-stars
 *   [options]="{
 *     radius: 100,
 *     depth: 50,
 *     count: 5000,
 *     factor: 4,
 *     saturation: 0,
 *     fade: true,
 *     speed: 1
 *   }"
 * />
 * ```
 */
@Component({
	selector: 'ngts-stars',
	template: `
		<ngt-primitive *args="[stars()]" [parameters]="parameters()">
			<ng-content />
		</ngt-primitive>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	imports: [NgtArgs],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsStars {
	/** Configuration options for the starfield effect. */
	options = input(defaultStarsOptions, { transform: mergeInputs(defaultStarsOptions) });
	protected parameters = omit(this.options, ['radius', 'depth', 'count', 'factor', 'saturation', 'fade', 'speed']);

	private structuralOptions = pick(this.options, ['radius', 'depth', 'count', 'factor', 'saturation']);
	private fade = pick(this.options, 'fade');
	private speed = pick(this.options, 'speed');

	private currentStars: Stars | null = null;
	private disposedStars = new WeakSet<Stars>();

	/**
	 * The underlying `Stars` instance containing the starfield `BufferGeometry` and `ShaderMaterial`.
	 * Recreated only when structural geometry options change.
	 */
	readonly stars: Signal<Stars> = computed(() => {
		const { radius, depth, count, factor, saturation } = this.structuralOptions();

		if (this.currentStars) {
			this.disposeStars(this.currentStars);
			this.currentStars = null;
		}

		const fade = untracked(this.fade) ?? false;
		const speed = untracked(this.speed) ?? 1;
		const instance = new Stars({
			radius,
			depth,
			count,
			factor,
			saturation,
			fade,
			speed,
		});
		instance.speed = speed;

		this.currentStars = instance;
		return instance;
	});

	constructor() {
		effect(() => {
			const stars = this.stars();
			const speed = this.speed() ?? 1;
			const fade = this.fade() ?? false;
			stars.speed = speed;
			(stars.material as THREE.ShaderMaterial).uniforms['fade'].value = fade;
		});

		inject(DestroyRef).onDestroy(() => {
			if (this.currentStars) {
				this.disposeStars(this.currentStars);
				this.currentStars = null;
			}
		});

		beforeRender(({ clock }) => {
			this.stars().update(clock.elapsedTime);
		});
	}

	private disposeStars(stars: Stars) {
		if (this.disposedStars.has(stars)) return;
		this.disposedStars.add(stars);
		stars.geometry.dispose();
		(stars.material as THREE.Material).dispose();
	}
}
