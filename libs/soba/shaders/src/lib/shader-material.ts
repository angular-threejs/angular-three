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
 * 	{ time: 0, color: new THREE.Color(0.2, 0.0, 0.1) },
 * 	vertexShader,
 * 	fragmentShader,
 * );
 *
 * extend({ ColorShiftMaterial });
 *
 * declare global {
 * 	interface HTMLElementTagNameMap {
 * 		'ngt-color-shift-material': NgtsShaderMaterialElement<typeof ColorShiftMaterial>;
 * 	}
 * }
 * ```
 *
 * @example
 * ```html
 * <ngt-mesh>
 * 	<ngt-plane-geometry />
 * 	<ngt-color-shift-material [time]="time()" color="hotpink" />
 * </ngt-mesh>
 * ```
 */
export { shaderMaterial };

/**
 * Map of uniform names to valid uniform values accepted by {@link shaderMaterial}.
 */
export type NgtsShaderMaterialUniforms = Parameters<typeof shaderMaterial>[0];

/**
 * Constructor type returned by {@link shaderMaterial} for a given uniforms map,
 * including its static `key` identifier.
 */
export type NgtsShaderMaterialConstructor<TUniforms extends NgtsShaderMaterialUniforms> = ReturnType<
	typeof shaderMaterial<TUniforms>
>;

/**
 * Instance type produced by a {@link shaderMaterial} constructor,
 * combining `THREE.ShaderMaterial` with direct uniform property accessors.
 */
export type NgtsShaderMaterialInstance<TUniforms extends NgtsShaderMaterialUniforms> = InstanceType<
	NgtsShaderMaterialConstructor<TUniforms>
>;

/**
 * Constructor parameters type accepted by a {@link shaderMaterial} constructor,
 * combining `THREE.ShaderMaterialParameters` with optional initial uniform overrides.
 */
export type NgtsShaderMaterialParameters<TUniforms extends NgtsShaderMaterialUniforms> = ConstructorParameters<
	NgtsShaderMaterialConstructor<TUniforms>
>[0];

/**
 * Angular Three template element type for a custom {@link shaderMaterial} constructor.
 * Use this when augmenting `HTMLElementTagNameMap` after registering the material with `extend(...)`.
 *
 * @example
 * ```typescript
 * declare global {
 * 	interface HTMLElementTagNameMap {
 * 		'ngt-color-shift-material': NgtsShaderMaterialElement<typeof ColorShiftMaterial>;
 * 	}
 * }
 * ```
 */
export type NgtsShaderMaterialElement<TMaterial extends NgtConstructorRepresentation<THREE.ShaderMaterial>> =
	NgtThreeElement<TMaterial>;
