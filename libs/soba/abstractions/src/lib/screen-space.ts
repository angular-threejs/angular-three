import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, NgtThreeElements, omit, pick } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Group } from 'three';

/**
 * Configuration options for the {@link NgtsScreenSpace} component.
 */
export interface NgtsScreenSpaceOptions extends Partial<NgtThreeElements['ngt-group']> {
	/**
	 * Distance in front of the camera along the view direction.
	 * Positive values place content in front of the camera via `[position.z]="-depth()"`
	 * (differs from drei's `-1` default).
	 * @default 1
	 */
	depth: number;
}

const defaultScreenSpaceOptions: NgtsScreenSpaceOptions = {
	depth: 1,
};

/**
 * Locks its projected children to the active camera's world pose at a fixed `depth`
 * in front of the camera, compensating for any transformed parent groups.
 *
 * Positive `depth` values place content in front of the camera (`z = -depth` in camera space),
 * which differs from drei's `-1` convention.
 *
 * @example
 * ```html
 * <ngts-screen-space [options]="{ depth: 3 }">
 *     <ngt-mesh>
 *         <ngt-box-geometry />
 *         <ngt-mesh-normal-material />
 *     </ngt-mesh>
 * </ngts-screen-space>
 * ```
 */
@Component({
	selector: 'ngts-screen-space',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ngt-group #inner [position.z]="-depth()">
				<ng-content />
			</ngt-group>
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsScreenSpace {
	/**
	 * Screen-space depth and outer group options.
	 */
	options = input(defaultScreenSpaceOptions, { transform: mergeInputs(defaultScreenSpaceOptions) });

	protected parameters = omit(this.options, ['depth']);
	protected depth = pick(this.options, 'depth');

	/**
	 * Reference to the outer camera-locked `THREE.Group`.
	 */
	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');

	/**
	 * Reference to the inner depth-offset `THREE.Group`.
	 */
	innerRef = viewChild.required<ElementRef<THREE.Group>>('inner');

	private readonly matrix = new THREE.Matrix4();

	constructor() {
		extend({ Group });

		beforeRender(({ camera }) => {
			const outer = this.groupRef().nativeElement;
			if (!outer) return;

			camera.updateWorldMatrix(true, false);

			if (outer.parent) {
				outer.parent.updateWorldMatrix(true, false);
				if (Math.abs(outer.parent.matrixWorld.determinant()) <= 1e-12) return;
				this.matrix.copy(outer.parent.matrixWorld).invert().multiply(camera.matrixWorld);
				outer.matrixAutoUpdate = false;
				outer.matrix.copy(this.matrix);
			} else {
				outer.matrixAutoUpdate = false;
				outer.matrix.copy(camera.matrixWorld);
			}

			outer.updateMatrixWorld(true);
		});
	}
}
