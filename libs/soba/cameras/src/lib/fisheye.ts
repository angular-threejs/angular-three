import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	Signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, injectStore, NgtComputeFunction, NgtThreeElements, omit, pick } from 'angular-three';
import { Fisheye, FisheyeProps } from 'angular-three-soba/vanilla-exports';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

/**
 * Configuration options for the NgtsFisheye component.
 *
 * Combines Three.js group element properties with `@pmndrs/vanilla` `FisheyeProps`
 * and an optional `renderPriority` for the fisheye render pass.
 */
export type NgtsFisheyeOptions = Partial<Omit<NgtThreeElements['ngt-group'], 'attach' | 'dispose' | 'children'>> &
	FisheyeProps & {
		/**
		 * Render loop priority for the fisheye pass.
		 * Clamped to at least `1` so the fisheye pass replaces Angular Three's default render pass.
		 * @default 1
		 */
		renderPriority?: number;
	};

const defaultFisheyeOptions: NgtsFisheyeOptions = {
	resolution: 896,
	segments: 64,
	zoom: 0,
	renderPriority: 1,
};

/**
 * Renders the scene through a fisheye lens using a cube camera projected onto an orthographic sphere,
 * and remaps pointer raycasting to match the distorted fisheye projection.
 *
 * The fisheye pass runs in `beforeRender` with priority `>= 1` so it takes over rendering from Angular Three's
 * default pass. Pointer events are intercepted via `store.events.compute` to reflect rays off the fisheye sphere
 * and discard rays outside the projected circle.
 *
 * @example
 * ```html
 * <ngts-fisheye [options]="{ zoom: 0.25, resolution: 512, segments: 64 }">
 *   <ngt-mesh>
 *     <ngt-box-geometry />
 *     <ngt-mesh-normal-material />
 *   </ngt-mesh>
 * </ngts-fisheye>
 * ```
 */
@Component({
	selector: 'ngts-fisheye',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ng-content />
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsFisheye {
	/**
	 * Configuration options for the fisheye lens and wrapper group.
	 */
	options = input(defaultFisheyeOptions, { transform: mergeInputs(defaultFisheyeOptions) });

	/** Group parameters excluding fisheye-specific options. */
	protected parameters = omit(this.options, ['resolution', 'segments', 'zoom', 'renderPriority']);

	/**
	 * Reference to the wrapper group element containing projected scene content.
	 */
	groupRef = viewChild<ElementRef<THREE.Group>>('group');

	private store = injectStore();
	private resolution = pick(this.options, 'resolution');
	private segments = pick(this.options, 'segments');
	private zoom = pick(this.options, 'zoom');
	private renderPriority = pick(this.options, 'renderPriority');
	private effectiveRenderPriority = computed(() => Math.max(1, this.renderPriority() ?? 1));

	private activeFisheye: Fisheye | null = null;
	private disposedFisheyes = new WeakSet<Fisheye>();

	/**
	 * The underlying `@pmndrs/vanilla` `Fisheye` instance.
	 * Recreated only when `segments` changes; previous instances are disposed automatically.
	 */
	readonly fisheye: Signal<Fisheye> = computed(() => {
		const previous = this.activeFisheye;
		const next = new Fisheye({
			resolution: untracked(this.resolution) ?? 896,
			segments: this.segments() ?? 64,
			zoom: untracked(this.zoom) ?? 0,
		});
		this.activeFisheye = next;
		if (previous) {
			this.disposeFisheye(previous);
		}
		return next;
	});

	constructor() {
		extend({ Group });

		inject(DestroyRef).onDestroy(() => {
			if (this.activeFisheye) {
				this.disposeFisheye(this.activeFisheye);
				this.activeFisheye = null;
			}
		});

		effect(() => {
			const [fisheye, resolution] = [this.fisheye(), this.resolution() ?? 896];
			fisheye.updateResolution(resolution);
		});

		effect(() => {
			const [fisheye, width, height, zoom] = [
				this.fisheye(),
				this.store.size.width(),
				this.store.size.height(),
				this.zoom() ?? 0,
			];
			fisheye.zoom = zoom;
			if (width > 0 && height > 0) {
				fisheye.onResize(width, height);
				fisheye.orthoCamera.updateMatrixWorld();
			}
		});

		beforeRender(
			({ gl, scene, camera }) => {
				camera.updateWorldMatrix(true, false);
				this.fisheye().render(gl, scene, camera);
			},
			{ priority: this.effectiveRenderPriority },
		);

		effect((onCleanup) => {
			const oldCompute = this.store.snapshot.events.compute;

			const fisheyeCompute: NgtComputeFunction = (event, root, previous) => {
				const state = root.snapshot;
				if (oldCompute) {
					oldCompute(event, root, previous);
					if (!state.raycaster.camera) return;
				} else if (state.size.width > 0 && state.size.height > 0) {
					state.pointer.set(
						(event.offsetX / state.size.width) * 2 - 1,
						-(event.offsetY / state.size.height) * 2 + 1,
					);
				}

				const fisheye = untracked(this.fisheye);
				state.camera.updateWorldMatrix(true, false);
				state.camera.matrixWorld.decompose(fisheye.temp.t, fisheye.temp.r, fisheye.temp.s);
				fisheye.cubeCamera.position.copy(fisheye.temp.t);
				fisheye.cubeCamera.quaternion.setFromEuler(fisheye.temp.e).premultiply(fisheye.temp.r);
				fisheye.cubeCamera.updateMatrixWorld();

				fisheye.orthoCamera.updateMatrixWorld();
				state.raycaster.setFromCamera(state.pointer, fisheye.orthoCamera);
				const hit = state.raycaster.ray.intersectSphere(fisheye.temp.sphere, fisheye.temp.normal);
				if (!hit) {
					state.raycaster.camera = undefined as unknown as THREE.Camera;
					return;
				}

				fisheye.computeRaycastRayDirection(state.raycaster, state.pointer);
				state.raycaster.camera = state.camera;
			};

			this.store.update((prevState) => ({
				events: { ...prevState.events, compute: fisheyeCompute },
			}));

			onCleanup(() => {
				this.store.update((prevState) =>
					prevState.events.compute === fisheyeCompute
						? { events: { ...prevState.events, compute: oldCompute } }
						: {},
				);
			});
		});
	}

	private disposeFisheye(fisheye: Fisheye) {
		if (this.disposedFisheyes.has(fisheye)) return;
		this.disposedFisheyes.add(fisheye);
		fisheye.renderTarget.dispose();
		fisheye.sphereMesh.geometry.dispose();
		(fisheye.sphereMesh.material as THREE.Material).dispose();
	}
}
