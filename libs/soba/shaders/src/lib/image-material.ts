import { getVersion } from 'angular-three-soba/misc';
import * as THREE from 'three';
import { NgtsShaderMaterialElement, shaderMaterial } from './shader-material';

/**
 * Uniform definitions for {@link ImageMaterial}.
 */
export interface ImageMaterialUniforms {
	color: THREE.Color;
	scale: THREE.Vector2;
	imageBounds: THREE.Vector2;
	radius: number;
	map: THREE.Texture | null;
	zoom: number;
	grayscale: number;
	opacity: number;
}

const vertexShader = /* language=glsl glsl */ `
	varying vec2 vUv;

	void main() {
		vUv = uv;
		gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
	}
`;

const fragmentShader = /* language=glsl glsl */ `
	uniform vec3 color;
	uniform vec2 scale;
	uniform vec2 imageBounds;
	uniform float radius;
	uniform sampler2D map;
	uniform float zoom;
	uniform float grayscale;
	uniform float opacity;

	varying vec2 vUv;

	float roundedBoxSDF(vec2 p, vec2 halfExtents, float cornerRadius) {
		vec2 q = abs(p) - halfExtents + cornerRadius;
		return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cornerRadius;
	}

	void main() {
		vec2 safeScale = max(scale, vec2(1e-6));
		vec2 safeBounds = max(imageBounds, vec2(1e-6));

		float planeAspect = safeScale.x / safeScale.y;
		float imageAspect = safeBounds.x / safeBounds.y;
		vec2 uvScale = planeAspect < imageAspect
			? vec2(planeAspect / imageAspect, 1.0)
			: vec2(1.0, imageAspect / planeAspect);
		vec2 uv = (vUv - 0.5) * uvScale / max(zoom, 1.0) + 0.5;

		vec4 texColor = texture2D(map, uv);
		texColor.rgb *= color;

		float luma = dot(texColor.rgb, vec3(0.2126, 0.7152, 0.0722));
		vec3 finalRgb = mix(texColor.rgb, vec3(luma), clamp(grayscale, 0.0, 1.0));

		float alpha = texColor.a * opacity;
		if (radius > 0.0) {
			vec2 p = (vUv - 0.5) * safeScale;
			vec2 halfExtents = safeScale * 0.5;
			float cornerRadius = min(radius, min(safeScale.x, safeScale.y) * 0.5);
			float d = roundedBoxSDF(p, halfExtents, cornerRadius);
			float aa = fwidth(d);
			float mask = aa > 0.0 ? 1.0 - smoothstep(-aa * 0.5, aa * 0.5, d) : step(d, 0.0);
			alpha *= mask;
		}

		gl_FragColor = vec4(finalRgb, alpha);
		#include <tonemapping_fragment>
		#include <${getVersion() >= 154 ? 'colorspace_fragment' : 'encodings_fragment'}>
	}
`;

/**
 * Shader material for cover-fitted images with tinting, zoom, grayscale, opacity, and rounded corners.
 *
 * @example
 * ```typescript
 * extend({ ImageMaterial });
 * ```
 *
 * @example
 * ```html
 * <ngt-mesh>
 *     <ngt-plane-geometry />
 *     <ngt-image-material [map]="texture()" [scale]="[2, 1]" [radius]="0.1" transparent />
 * </ngt-mesh>
 * ```
 */
export const ImageMaterial = shaderMaterial(
	{
		color: new THREE.Color('white'),
		scale: new THREE.Vector2(1, 1),
		imageBounds: new THREE.Vector2(1, 1),
		radius: 0,
		map: null as THREE.Texture | null,
		zoom: 1,
		grayscale: 0,
		opacity: 1,
	},
	vertexShader,
	fragmentShader,
);

export type NgtImageMaterial = NgtsShaderMaterialElement<typeof ImageMaterial>;

declare global {
	interface HTMLElementTagNameMap {
		'ngt-image-material': NgtImageMaterial;
	}
}
