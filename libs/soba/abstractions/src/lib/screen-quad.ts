import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { extend, NgtThreeElements } from 'angular-three';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';
import { Mesh } from 'three';

function createScreenQuadGeometry(): THREE.BufferGeometry {
	const geometry = new THREE.BufferGeometry();
	const positions = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
	const uvs = new Float32Array([0, 0, 2, 0, 0, 2]);
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
	return geometry;
}

/**
 * Configuration options for the {@link NgtsScreenQuad} component.
 */
export type NgtsScreenQuadOptions = Omit<Partial<NgtThreeElements['ngt-mesh']>, 'geometry' | 'frustumCulled'>;

const defaultScreenQuadOptions: NgtsScreenQuadOptions = {};

/**
 * Renders a fullscreen 3-vertex clip-space triangle with frustum culling disabled,
 * ideal for fullscreen shader backgrounds and post-processing passes.
 *
 * Projected shader materials must output clip-space positions directly in their
 * vertex shader, e.g. `gl_Position = vec4(position.xy, 0.0, 1.0);`.
 *
 * @example
 * ```html
 * <ngts-screen-quad>
 *     <ngt-shader-material [vertexShader]="vertexShader" [fragmentShader]="fragmentShader" />
 * </ngts-screen-quad>
 * ```
 */
@Component({
	selector: 'ngts-screen-quad',
	template: `
		<ngt-mesh #mesh [geometry]="geometry" [frustumCulled]="false" [parameters]="parameters()">
			<ng-content />
		</ngt-mesh>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsScreenQuad {
	/**
	 * Mesh options forwarded to the underlying fullscreen `<ngt-mesh>`.
	 */
	options = input(defaultScreenQuadOptions, { transform: mergeInputs(defaultScreenQuadOptions) });

	protected parameters = this.options;
	protected readonly geometry = createScreenQuadGeometry();

	/**
	 * Reference to the underlying fullscreen `THREE.Mesh`.
	 */
	meshRef = viewChild.required<ElementRef<THREE.Mesh>>('mesh');

	constructor() {
		extend({ Mesh });

		inject(DestroyRef).onDestroy(() => {
			this.geometry.dispose();
		});
	}
}
