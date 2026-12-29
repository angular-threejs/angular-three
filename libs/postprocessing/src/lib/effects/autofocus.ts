import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	ElementRef,
	Signal,
	computed,
	effect,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { NgtArgs, NgtVector3, beforeRender, injectStore, pick, vector3 } from 'angular-three';
import { easing } from 'maath';
import { mergeInputs } from 'ngxtension/inject-inputs';
import { DepthOfFieldEffect, MaskFunction } from 'postprocessing';
import * as THREE from 'three';
import { NgtpDepthPicking } from '../depth-picking';
import { NgtpEffectComposer } from '../effect-composer';
import { applyResolution, buildDofParameters, syncDofMaskFunction } from './live-helpers';

type DOFOptions = NonNullable<ConstructorParameters<typeof DepthOfFieldEffect>[1]>;

/**
 * Configuration options for `NgtpAutofocus`.
 */
export type AutofocusOptions = DOFOptions & {
	target?: NgtVector3;
	mouse?: boolean;
	debug?: number;
	manual?: boolean;
	smoothTime?: number;
	maskFunction?: MaskFunction;
	opacity?: number;
};

/**
 * Imperative API exposed by `NgtpAutofocus`.
 */
export interface AutofocusApi {
	readonly hitpoint: THREE.Vector3;
	readonly dofEffect: Signal<DepthOfFieldEffect>;
	update(delta?: number, updateTarget?: boolean): Promise<void>;
}

const defaultOptions: AutofocusOptions = {
	mouse: false,
	manual: false,
	smoothTime: 0.25,
};

/**
 * Angular component that automatically focuses a `DepthOfFieldEffect` using GPU depth picking or an explicit target.
 *
 * @example
 * ```html
 * <ngtp-effect-composer>
 *     <ngtp-autofocus [options]="{ mouse: true, smoothTime: 0.25 }" />
 * </ngtp-effect-composer>
 * ```
 */
@Component({
	selector: 'ngtp-autofocus',
	template: `
		<ngtp-depth-picking />
		<ngt-primitive *args="[dofEffect()]" [parameters]="parameters()" />
		@if (debugSize(); as debugSize) {
			<ngt-mesh #hitpointMesh>
				<ngt-sphere-geometry *args="[debugSize, 16, 16]" />
				<ngt-mesh-basic-material color="#00ff00" transparent [depthWrite]="false" />
			</ngt-mesh>
			<ngt-mesh #targetMesh>
				<ngt-sphere-geometry *args="[debugSize / 2, 16, 16]" />
				<ngt-mesh-basic-material color="#00ff00" [opacity]="0.5" transparent [depthWrite]="false" />
			</ngt-mesh>
		}
	`,
	imports: [NgtArgs, NgtpDepthPicking],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpAutofocus implements AutofocusApi {
	/**
	 * Configuration options for the autofocus effect.
	 * @see AutofocusOptions
	 */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });

	private effectComposer = inject(NgtpEffectComposer);
	private store = injectStore();

	readonly hitpoint = new THREE.Vector3(0, 0, 0);
	private currentTarget = new THREE.Vector3(0, 0, 0);

	private depthPickingRef = viewChild.required(NgtpDepthPicking);
	private pickInFlight = false;
	private pickSourceVersion = 0;
	private autoSourceVersion = 0;
	private prevMouse: boolean | undefined;
	private prevManual: boolean | undefined;
	private destroyed = false;

	debugSize = pick(this.options, 'debug');

	private hitpointMeshRef = viewChild<ElementRef<THREE.Mesh>>('hitpointMesh');
	private targetMeshRef = viewChild<ElementRef<THREE.Mesh>>('targetMesh');

	private target = vector3(this.options, 'target', true);

	dofEffect = computed(() => {
		const dof = new DepthOfFieldEffect(this.effectComposer.camera());
		// temporary fix that restores DOF 6.21.3 behavior, everything since then lets shapes leak through the blur
		dof.maskFunction = MaskFunction.MULTIPLY_RGB_SET_ALPHA;
		dof.target = this.currentTarget.clone();
		return dof;
	});

	protected parameters = computed(() => buildDofParameters(this.options()));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
			this.pickSourceVersion++;
			this.autoSourceVersion++;
		});

		effect(() => {
			const dof = this.dofEffect();
			const opts = this.options();
			const changedMain = applyResolution(dof.resolution, opts, 0.5);
			const changedBlur = applyResolution(dof.blurPass.resolution, opts, 0.5);
			const changedMask = syncDofMaskFunction(dof, opts.maskFunction);
			if (changedMain || changedBlur || changedMask) {
				this.store.snapshot.invalidate();
			}
		});

		let lastFocusDof: DepthOfFieldEffect | undefined;
		let hadFocusOption = false;
		effect(() => {
			const [dof, opts] = [this.dofEffect(), this.options()];
			if (dof !== lastFocusDof) {
				lastFocusDof = dof;
				hadFocusOption = false;
			}
			const nextFocus = opts.focusDistance ?? opts.worldFocusDistance;
			if (nextFocus !== undefined) {
				hadFocusOption = true;
				if (dof.cocMaterial.focusDistance !== nextFocus) {
					dof.cocMaterial.focusDistance = nextFocus;
					this.store.snapshot.invalidate();
				}
			} else if (hadFocusOption) {
				hadFocusOption = false;
				if (dof.cocMaterial.focusDistance !== 3) {
					dof.cocMaterial.focusDistance = 3;
					this.store.snapshot.invalidate();
				}
			}
		});

		// cleanup dof effect
		effect((onCleanup) => {
			const dof = this.dofEffect();
			onCleanup(() => dof.dispose());
		});

		// invalidate composer and cancel stale picks when target, mouse, or manual mode changes
		effect(() => {
			const target = this.target();
			const { manual, mouse } = this.options();
			if (target !== undefined || (this.prevMouse !== undefined && this.prevMouse !== mouse)) {
				this.pickSourceVersion++;
				this.autoSourceVersion++;
			} else if (manual && !this.prevManual) {
				this.autoSourceVersion++;
			}
			this.prevMouse = mouse;
			this.prevManual = manual;
			this.store.snapshot.invalidate();
		});

		// wake idle demand loops on pointer movement while automatic mouse autofocus is active
		effect((onCleanup) => {
			const connected = this.store.events().connected;
			const { mouse, manual } = this.options();
			const target = this.target();
			if (!connected || !mouse || manual || target !== undefined) return;
			if (typeof connected.addEventListener !== 'function') return;

			const onPointerMove = () => {
				if (!this.destroyed && this.depthPickingRef()._isActive()) {
					this.store.snapshot.invalidate();
				}
			};
			connected.addEventListener('pointermove', onPointerMove, { passive: true });
			onCleanup(() => {
				connected.removeEventListener('pointermove', onPointerMove);
			});
		});

		beforeRender(({ delta }) => {
			const dof = this.dofEffect();
			if (!dof?.target) return;

			const { mouse: followMouse, smoothTime, manual } = this.options();
			if (manual) {
				this.syncHitpointMesh();
				this.syncTargetMesh(dof.target);
				return;
			}

			const target = this.target();
			if (target) {
				this.hitpoint.copy(target);
			} else if (!this.pickInFlight) {
				const version = this.autoSourceVersion;
				const { x, y } = followMouse ? this.store.snapshot.pointer : { x: 0, y: 0 };
				this.pickInFlight = true;
				void this.depthPickingRef()
					._pickWorldPosition(x, y, false)
					.then((hit) => {
						if (this.destroyed || this.autoSourceVersion !== version || !hit) return;
						if (this.hitpoint.distanceToSquared(hit) > 1e-10) {
							this.hitpoint.copy(hit);
							this.store.snapshot.invalidate();
						}
					})
					.finally(() => {
						this.pickInFlight = false;
					});
			}

			if (!smoothTime || smoothTime <= 0) {
				dof.target.copy(this.hitpoint);
			} else {
				if (delta > 0) {
					easing.damp3(dof.target, this.hitpoint, smoothTime, delta);
				}
				if (dof.target.distanceToSquared(this.hitpoint) <= 1e-8) {
					dof.target.copy(this.hitpoint);
				} else {
					this.store.snapshot.invalidate();
				}
			}

			this.currentTarget.copy(dof.target);
			this.syncHitpointMesh();
			this.syncTargetMesh(dof.target);
		});
	}

	/**
	 * Imperatively updates the autofocus hitpoint and optionally applies it to the DOF target.
	 */
	async update(delta = 0, updateTarget = true): Promise<void> {
		if (this.destroyed) return;

		const { mouse: followMouse, smoothTime } = this.options();
		const target = this.target();
		let hitpointChanged = false;

		if (target) {
			if (this.hitpoint.distanceToSquared(target) > 1e-10) {
				this.hitpoint.copy(target);
				hitpointChanged = true;
			}
		} else {
			const version = this.pickSourceVersion;
			const { x, y } = followMouse ? this.store.snapshot.pointer : { x: 0, y: 0 };
			const result = await this.depthPickingRef()._pickWorldPositionResult(x, y, true);
			if (this.destroyed || this.pickSourceVersion !== version || result.kind === 'canceled') return;
			if (result.kind === 'hit' && this.hitpoint.distanceToSquared(result.point) > 1e-10) {
				this.hitpoint.copy(result.point);
				hitpointChanged = true;
			}
		}

		this.syncHitpointMesh();

		let needsInvalidate = hitpointChanged && !!this.debugSize();

		if (updateTarget) {
			const dof = this.dofEffect();
			if (dof?.target) {
				const prevX = dof.target.x;
				const prevY = dof.target.y;
				const prevZ = dof.target.z;

				if (smoothTime && smoothTime > 0 && delta > 0) {
					easing.damp3(dof.target, this.hitpoint, smoothTime, delta);
				} else {
					dof.target.copy(this.hitpoint);
				}

				this.currentTarget.copy(dof.target);
				this.syncTargetMesh(dof.target);

				const dx = dof.target.x - prevX;
				const dy = dof.target.y - prevY;
				const dz = dof.target.z - prevZ;
				if (dx * dx + dy * dy + dz * dz > 1e-10) {
					needsInvalidate = true;
				}
			}
		}

		if (needsInvalidate) {
			this.store.snapshot.invalidate();
		}
	}

	private syncHitpointMesh() {
		const hitpointMesh = this.hitpointMeshRef()?.nativeElement;
		if (hitpointMesh) hitpointMesh.position.copy(this.hitpoint);
	}

	private syncTargetMesh(target: THREE.Vector3) {
		const targetMesh = this.targetMeshRef()?.nativeElement;
		if (targetMesh) targetMesh.position.copy(target);
	}
}
