import type { NgtConstructorRepresentation, NgtThreeElement } from 'angular-three';
import { shaderMaterial } from 'angular-three-soba/vanilla-exports';
import type * as THREE from 'three';

/**
 * Factory for creating custom `THREE.ShaderMaterial` subclasses with typed uniform getters/setters
 * and a unique static `key`.
 *
 * Register the returned constructor with `extend(...)` to use it declaratively in Angular Three templates,
 * and augment `HTMLElementTagNameMap` using `NgtsShaderMaterialElement<typeof MyMaterial>`.
 *
 * @example
 * ```typescript
 * import { extend } from 'angular-three';
 * import { NgtsShaderMaterialElement, shaderMaterial } from 'angular-three-soba/shaders';
 * import * as THREE from 'three';
 *
 * const ColorShiftMaterial = shaderMaterial(
 *     { time: 0, color: new THREE.Color(0.2, 0.0, 0.1) },
 *     vertexShader,
 *     fragmentShader,
 * );
 *
 * extend({ ColorShiftMaterial });
 *
 * declare global {
 *     interface HTMLElementTagNameMap {
 *         'ngt-color-shift-material': NgtsShaderMaterialElement<typeof ColorShiftMaterial>;
 *     }
 * }
 * ```
 *
 * @example
 * ```html
 * <ngt-mesh>
 *     <ngt-plane-geometry />
 *     <ngt-color-shift-material [time]="time()" color="hotpink" />
 * </ngt-mesh>
 * ```
 */
export { shaderMaterial };

export type NgtsShaderMaterialUniforms = Parameters<typeof shaderMaterial>[0];

export type NgtsShaderMaterialConstructor<TUniforms extends NgtsShaderMaterialUniforms> = ReturnType<
	typeof shaderMaterial<TUniforms>
>;

export type NgtsShaderMaterialInstance<TUniforms extends NgtsShaderMaterialUniforms> = InstanceType<
	NgtsShaderMaterialConstructor<TUniforms>
>;

export type NgtsShaderMaterialParameters<TUniforms extends NgtsShaderMaterialUniforms> = ConstructorParameters<
	NgtsShaderMaterialConstructor<TUniforms>
>[0];

export type NgtsShaderMaterialElement<TMaterial extends NgtConstructorRepresentation<THREE.ShaderMaterial>> =
	NgtThreeElement<TMaterial>;
