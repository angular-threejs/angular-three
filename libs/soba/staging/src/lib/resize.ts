import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	input,
	output,
	viewChild,
} from '@angular/core';
import { extend, getInstanceState, injectStore, is, NgtThreeElements, NgtVector3, omit, pick } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

/**
 * Target bounds or size accepted by `NgtsResize`'s `into` option.
 *
 * When a `THREE.Box3` or `THREE.Object3D` is provided, only its size is matched
 * (positioning remains on `NgtsResize`'s own outer group).
 */
export type NgtsResizeInto = number | NgtVector3 | THREE.Box3 | THREE.Object3D;

/**
 * Configuration options for the `NgtsResize` component.
 */
export interface NgtsResizeOptions extends Partial<NgtThreeElements['ngt-group']> {
	/** Constrain fit calculation to the X axis. */
	width?: boolean;
	/** Constrain fit calculation to the Y axis. */
	height?: boolean;
	/** Constrain fit calculation to the Z axis. */
	depth?: boolean;
	/** Explicit source bounds to measure instead of computing bounds from children. */
	sourceBounds?: THREE.Box3;
	/**
	 * Target size or bounds to fit into.
	 * When a `Box3` or `Object3D` is passed, only its size is matched.
	 * @default 1
	 */
	into?: NgtsResizeInto;
	/**
	 * Centers the resized content around `NgtsResize`'s local origin.
	 * @default false
	 */
	center?: boolean;
	/**
	 * Uses precise bounding box calculation.
	 * @default true
	 */
	precise: boolean;
	/** Optional cache key to force re-measurement when changed. */
	cacheKey?: unknown;
}

/**
 * Snapshot emitted by `NgtsResize` after measuring and scaling its content.
 */
export interface NgtsResizeState {
	/** Measured local bounding box before scaling. */
	bounds: THREE.Box3;
	/** Measured local size before scaling. */
	size: THREE.Vector3;
	/** Uniform scale applied to the inner container. */
	scale: number;
}

const defaultOptions: NgtsResizeOptions = {
	into: 1,
	center: false,
	precise: true,
};

/**
 * Uniformly scales its projected children to fit within a target size or bounds.
 *
 * Preserves aspect ratio by computing a single uniform scale across the active axes
 * (`width`, `height`, `depth`, or all three when none are specified). When `into` is a
 * `THREE.Box3` or `THREE.Object3D`, only its dimensions are matched; enable `center: true`
 * to center the resized content on `NgtsResize`'s local origin.
 *
 * @example
 * ```html
 * <ngts-resize [options]="{ into: 2, center: true }" (resize)="onResize($event)">
 *     <ngt-mesh>
 *         <ngt-box-geometry *args="[4, 2, 1]" />
 *         <ngt-mesh-standard-material />
 *     </ngt-mesh>
 * </ngts-resize>
 * ```
 */
@Component({
	selector: 'ngts-resize',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ngt-group #middle>
				<ngt-group #inner>
					<ng-content />
				</ngt-group>
			</ngt-group>
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsResize {
	/** Configuration options for resizing behavior and outer group props. */
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });
	protected parameters = omit(this.options, [
		'width',
		'height',
		'depth',
		'sourceBounds',
		'into',
		'center',
		'precise',
		'cacheKey',
	]);

	/** Emits a snapshot of measured bounds, size, and applied scale after resizing. */
	resize = output<NgtsResizeState>();

	/** Reference to the outer group owning user-provided transforms. */
	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');
	/** Reference to the middle group owning the computed uniform scale and center offset. */
	middleRef = viewChild.required<ElementRef<THREE.Group>>('middle');
	/** Reference to the inner group containing projected children. */
	innerRef = viewChild.required<ElementRef<THREE.Group>>('inner');

	private resizeOptions = pick(this.options, [
		'width',
		'height',
		'depth',
		'sourceBounds',
		'into',
		'center',
		'precise',
		'cacheKey',
	]);

	private store = injectStore();
	private box = new THREE.Box3();
	private targetBox = new THREE.Box3();
	private sourceSize = new THREE.Vector3();
	private sourceCenter = new THREE.Vector3();
	private targetSize = new THREE.Vector3();

	constructor() {
		extend({ Group });

		effect(() => {
			const group = this.groupRef().nativeElement;
			const middle = this.middleRef().nativeElement;
			const inner = this.innerRef().nativeElement;
			const innerInstanceState = getInstanceState(inner);

			// track both objects and nonObjects so deferred *args geometries trigger re-measurement
			const objects = innerInstanceState?.objects() ?? [];
			const nonObjects = innerInstanceState?.nonObjects() ?? [];
			const { width, height, depth, sourceBounds, into, center, precise } = this.resizeOptions();

			if (sourceBounds) {
				this.box.copy(sourceBounds);
			} else {
				const children = [...objects, ...nonObjects];
				if (!children.length && !inner.children.length) return;

				// reset middle before measuring so prior scale/center never feeds back into bounds
				middle.scale.setScalar(1);
				middle.position.set(0, 0, 0);
				middle.updateMatrix();
				middle.matrixWorld.identity();
				inner.updateWorldMatrix(false, true);

				this.box.setFromObject(inner, precise);
			}

			if (this.box.isEmpty()) {
				group.updateWorldMatrix(true, true);
				return;
			}

			this.box.getSize(this.sourceSize);
			this.box.getCenter(this.sourceCenter);

			const target = into ?? 1;
			if (typeof target === 'number') {
				this.targetSize.set(target, target, target);
			} else if (is.three<THREE.Vector3>(target, 'isVector3')) {
				this.targetSize.copy(target);
			} else if (Array.isArray(target)) {
				this.targetSize.set(target[0], target[1], target[2]);
			} else if (is.three<THREE.Box3>(target, 'isBox3')) {
				if (target.isEmpty()) {
					this.targetSize.set(0, 0, 0);
				} else {
					target.getSize(this.targetSize);
				}
			} else if (is.three<THREE.Object3D>(target, 'isObject3D')) {
				target.updateWorldMatrix(true, true);
				this.targetBox.setFromObject(target, precise);
				if (this.targetBox.isEmpty()) {
					this.targetSize.set(0, 0, 0);
				} else {
					this.targetBox.getSize(this.targetSize);
				}
			} else {
				this.targetSize.set(1, 1, 1);
			}

			const hasAxisSelection = !!(width || height || depth);
			const useX = !hasAxisSelection || !!width;
			const useY = !hasAxisSelection || !!height;
			const useZ = !hasAxisSelection || !!depth;

			let scale = Infinity;
			if (useX && this.sourceSize.x > 1e-9 && Number.isFinite(this.targetSize.x) && this.targetSize.x > 0) {
				scale = Math.min(scale, this.targetSize.x / this.sourceSize.x);
			}
			if (useY && this.sourceSize.y > 1e-9 && Number.isFinite(this.targetSize.y) && this.targetSize.y > 0) {
				scale = Math.min(scale, this.targetSize.y / this.sourceSize.y);
			}
			if (useZ && this.sourceSize.z > 1e-9 && Number.isFinite(this.targetSize.z) && this.targetSize.z > 0) {
				scale = Math.min(scale, this.targetSize.z / this.sourceSize.z);
			}

			if (!Number.isFinite(scale) || scale <= 0) {
				scale = 1;
			}

			middle.scale.setScalar(scale);

			if (center) {
				middle.position.set(
					-this.sourceCenter.x * scale,
					-this.sourceCenter.y * scale,
					-this.sourceCenter.z * scale,
				);
			} else {
				middle.position.set(0, 0, 0);
			}

			group.updateWorldMatrix(true, true);
			this.store.snapshot.invalidate();

			this.resize.emit({
				bounds: this.box.clone(),
				size: this.sourceSize.clone(),
				scale,
			});
		});
	}
}
