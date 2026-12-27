import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, DestroyRef, inject, input } from '@angular/core';
import { NgtArgs, NgtAttachable, NgtThreeElements } from 'angular-three';
import { MeshDiscardMaterial } from 'angular-three-soba/vanilla-exports';

/**
 * Configuration options for the NgtsMeshDiscardMaterial component.
 * Extends Three.js shader material element properties, excluding attachment, disposal, and nested parameters.
 */
export type NgtsMeshDiscardMaterialOptions = Partial<
	Omit<NgtThreeElements['ngt-shader-material'], 'attach' | 'dispose' | 'parameters'>
>;

/**
 * A shader material that discards all fragments so the mesh renders completely invisible.
 *
 * Because every fragment is discarded in the fragment shader, meshes using this material write
 * neither color, depth, nor stencil buffers while remaining active in the scene graph for
 * raycasting, hitboxes, or shadow-casting setups.
 *
 * @example
 * ```html
 * <!-- Invisible hitbox mesh that still participates in raycasting -->
 * <ngt-mesh (click)="onHit($event)">
 *   <ngt-box-geometry />
 *   <ngts-mesh-discard-material />
 * </ngt-mesh>
 *
 * <!-- With custom shader material options -->
 * <ngt-mesh>
 *   <ngt-sphere-geometry />
 *   <ngts-mesh-discard-material [options]="{ transparent: true }" />
 * </ngt-mesh>
 * ```
 */
@Component({
	selector: 'ngts-mesh-discard-material',
	template: `
		<ngt-primitive *args="[material]" [attach]="attach()" [parameters]="options()">
			<ng-content />
		</ngt-primitive>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs],
})
export class NgtsMeshDiscardMaterial {
	/**
	 * How to attach the material to its parent object.
	 * @default 'material'
	 */
	attach = input<NgtAttachable>('material');

	/**
	 * Configuration options forwarded to the underlying shader material.
	 */
	options = input<NgtsMeshDiscardMaterialOptions>({});

	/**
	 * The underlying MeshDiscardMaterial instance.
	 */
	readonly material = new MeshDiscardMaterial();

	constructor() {
		inject(DestroyRef).onDestroy(() => this.material.dispose());
	}
}
