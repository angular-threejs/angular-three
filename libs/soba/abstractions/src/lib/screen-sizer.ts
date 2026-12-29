import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, injectStore, NgtThreeElements, omit, pick } from 'angular-three';
import { calculateScaleFactor } from 'angular-three-soba/misc';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

/**
 * Configuration options for the {@link NgtsScreenSizer} component.
 */
export interface NgtsScreenSizerOptions extends Omit<Partial<NgtThreeElements['ngt-group']>, 'scale'> {
	/**
	 * Screen-space size in CSS pixels per local unit.
	 * Applied once to the group's world scale.
	 * @default 1
	 */
	scale: number;
}

const defaultScreenSizerOptions: NgtsScreenSizerOptions = {
	scale: 1,
};

/**
 * Scales its projected children each frame so one local unit matches `scale` CSS pixels
 * on screen, compensating for camera distance, zoom, and any inherited parent scale.
 *
 * @example
 * ```html
 * <ngts-screen-sizer [options]="{ scale: 40, position: [0, 1, 0] }">
 *     <ngt-mesh>
 *         <ngt-box-geometry />
 *         <ngt-mesh-basic-material color="hotpink" />
 *     </ngt-mesh>
 * </ngts-screen-sizer>
 * ```
 */
@Component({
	selector: 'ngts-screen-sizer',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ng-content />
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsScreenSizer {
	/**
	 * Screen-space pixel scale and group transform options.
	 */
	options = input(defaultScreenSizerOptions, { transform: mergeInputs(defaultScreenSizerOptions) });

	protected parameters = omit(this.options, ['scale']);
	private scale = pick(this.options, 'scale');

	/**
	 * Reference to the scaled `THREE.Group`.
	 */
	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');

	private store = injectStore();

	private readonly worldPos = new THREE.Vector3();
	private readonly parentMat3 = new THREE.Matrix3();
	private readonly axis = new THREE.Vector3();

	constructor() {
		extend({ Group });

		effect(() => {
			this.scale();
			this.store.snapshot.invalidate();
		});

		beforeRender(({ camera, size }) => {
			if (size.width <= 0 || size.height <= 0) return;

			const group = this.groupRef().nativeElement;
			if (!group) return;

			camera.updateWorldMatrix(true, false);
			group.parent?.updateWorldMatrix(true, false);
			group.updateWorldMatrix(false, false);

			group.getWorldPosition(this.worldPos);
			const sf = calculateScaleFactor(this.worldPos, this.scale(), camera, size);
			if (!Number.isFinite(sf) || sf <= 0) return;

			if (group.parent) {
				this.parentMat3.setFromMatrix4(group.parent.matrixWorld);
				const lx = this.axis
					.set(1, 0, 0)
					.applyQuaternion(group.quaternion)
					.applyMatrix3(this.parentMat3)
					.length();
				const ly = this.axis
					.set(0, 1, 0)
					.applyQuaternion(group.quaternion)
					.applyMatrix3(this.parentMat3)
					.length();
				const lz = this.axis
					.set(0, 0, 1)
					.applyQuaternion(group.quaternion)
					.applyMatrix3(this.parentMat3)
					.length();
				group.scale.set(lx > 1e-9 ? sf / lx : sf, ly > 1e-9 ? sf / ly : sf, lz > 1e-9 ? sf / lz : sf);
			} else {
				group.scale.setScalar(sf);
			}
		});
	}
}
