import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	ElementRef,
	computed,
	effect,
	inject,
	input,
	untracked,
	viewChild,
} from '@angular/core';
import { NgtArgs, NgtVector3, extend, vector3 } from 'angular-three';
import { ShockWaveEffect } from 'postprocessing';
import * as THREE from 'three';
import { NgtpEffect, NgtpEffectBlendMode } from '../effect';

/**
 * Configuration options for the shock wave effect.
 * Derived from ShockWaveEffect constructor parameters.
 */
export type ShockWaveEffectOptions = Partial<NonNullable<ConstructorParameters<typeof ShockWaveEffect>[2]>>;

/**
 * Angular component that applies a shock wave distortion effect.
 *
 * This effect creates an expanding ring distortion that simulates a
 * shock wave or explosion ripple emanating from a point in the scene.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *   <ngtp-shock-wave
 *     [options]="{ speed: 2, maxRadius: 1, waveSize: 0.2, amplitude: 0.05 }"
 *   />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-shock-wave',
	template: `
		<ngt-shock-wave-effect #effect *args="ctorArgs()">
			<ngtp-effect-blend-mode />
			<ng-content />
		</ngt-shock-wave-effect>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtpEffectBlendMode],
	hostDirectives: [{ directive: NgtpEffect, inputs: ['blendFunction', 'opacity'] }],
})
export class NgtpShockWave {
	/**
	 * World-space origin of the shock wave.
	 * @default [0, 0, 0]
	 */
	position = input<NgtVector3>([0, 0, 0]);

	/**
	 * Configuration options for the shock wave effect.
	 * @see ShockWaveEffectOptions
	 */
	options = input({} as Omit<ShockWaveEffectOptions, 'blendFunction'>);

	/** Reference to the host NgtpEffect directive */
	protected hostEffect = inject(NgtpEffect, { host: true });

	effectRef = viewChild<ElementRef<ShockWaveEffect>>('effect');

	private resolvedPosition = vector3(this.position);

	protected ctorArgs = computed<[THREE.Camera, THREE.Vector3, Omit<ShockWaveEffectOptions, 'blendFunction'>]>(() => {
		const camera = this.hostEffect.camera();
		const pos = new THREE.Vector3().copy(untracked(this.resolvedPosition));
		const opts = untracked(this.options);
		return [camera, pos, opts];
	});

	constructor() {
		extend({ ShockWaveEffect });

		effect(() => {
			const shockWaveEffect = this.effectRef()?.nativeElement;
			const pos = this.resolvedPosition();
			const opts = this.options();
			if (!shockWaveEffect) return;

			shockWaveEffect.position.copy(pos);
			shockWaveEffect.speed = opts.speed ?? 2;
			shockWaveEffect.maxRadius = opts.maxRadius ?? 1;
			shockWaveEffect.waveSize = opts.waveSize ?? 0.2;
			shockWaveEffect.amplitude = opts.amplitude ?? 0.05;
			this.hostEffect.invalidate()();
		});
	}
}
