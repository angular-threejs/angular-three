import { createRequire } from 'node:module';
import * as THREE from 'three';
import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import {
	NgtsShaderMaterialConstructor,
	NgtsShaderMaterialElement,
	NgtsShaderMaterialInstance,
	NgtsShaderMaterialParameters,
	NgtsShaderMaterialUniforms,
	shaderMaterial,
} from './shader-material';

// Use the real shaderMaterial implementation without loading unrelated browser-only exports.
vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/shaderMaterial.cjs.js'),
);

const vertexShader = /* glsl */ `
	void main() {
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const fragmentShader = /* glsl */ `
	uniform float time;
	uniform vec3 color;
	uniform vec2 resolution;
	void main() {
		gl_FragColor = vec4(color, 1.0);
	}
`;

describe('shaderMaterial', () => {
	it('creates a THREE.ShaderMaterial subclass with a unique static key', () => {
		const MaterialA = shaderMaterial({ time: 0 }, vertexShader, fragmentShader);
		const MaterialB = shaderMaterial({ time: 0 }, vertexShader, fragmentShader);

		const instance = new MaterialA();

		expect(instance).toBeInstanceOf(THREE.ShaderMaterial);
		expect(instance).toBeInstanceOf(MaterialA);
		expect(typeof MaterialA.key).toBe('string');
		expect(MaterialA.key.length).toBeGreaterThan(0);
		expect(MaterialA.key).not.toBe(MaterialB.key);
		expect(instance.vertexShader).toBe(vertexShader);
		expect(instance.fragmentShader).toBe(fragmentShader);
	});

	it('overrides initial uniform values and ShaderMaterialParameters via constructor', () => {
		const CustomMaterial = shaderMaterial(
			{
				time: 0,
				color: new THREE.Color('#ff0000'),
				resolution: new THREE.Vector2(1, 1),
			},
			vertexShader,
			fragmentShader,
		);

		const overrideColor = new THREE.Color('#00ff00');
		const overrideResolution = new THREE.Vector2(800, 600);
		const instance = new CustomMaterial({
			time: 4.5,
			color: overrideColor,
			resolution: overrideResolution,
			transparent: true,
			depthWrite: false,
		});

		expect(instance.time).toBe(4.5);
		expect(instance.uniforms['time'].value).toBe(4.5);
		expect(instance.color).toBe(overrideColor);
		expect(instance.uniforms['color'].value).toBe(overrideColor);
		expect(instance.resolution).toBe(overrideResolution);
		expect(instance.uniforms['resolution'].value).toBe(overrideResolution);
		expect(instance.transparent).toBe(true);
		expect(instance.depthWrite).toBe(false);
	});

	it('clones initial uniforms and mutates getters/setters independently across instances', () => {
		const initialColor = new THREE.Color('#112233');
		const initialResolution = new THREE.Vector2(100, 200);
		const CustomMaterial = shaderMaterial(
			{
				time: 1,
				color: initialColor,
				resolution: initialResolution,
			},
			vertexShader,
			fragmentShader,
		);

		const first = new CustomMaterial();
		const second = new CustomMaterial();

		expect(first.color).not.toBe(initialColor);
		expect(first.color).not.toBe(second.color);
		expect(first.resolution).not.toBe(initialResolution);
		expect(first.resolution).not.toBe(second.resolution);

		first.time = 10;
		first.color.set('#ffffff');
		first.resolution.set(1920, 1080);

		expect(first.uniforms['time'].value).toBe(10);
		expect(second.time).toBe(1);
		expect(second.uniforms['time'].value).toBe(1);

		expect(first.uniforms['color'].value.getHexString()).toBe('ffffff');
		expect(second.color.getHexString()).toBe('112233');
		expect(second.uniforms['color'].value.getHexString()).toBe('112233');

		expect(first.uniforms['resolution'].value.x).toBe(1920);
		expect(first.uniforms['resolution'].value.y).toBe(1080);
		expect(second.resolution.x).toBe(100);
		expect(second.resolution.y).toBe(200);
		expect(second.uniforms['resolution'].value.x).toBe(100);
		expect(second.uniforms['resolution'].value.y).toBe(200);

		const replacedColor = new THREE.Color('#abcdef');
		second.color = replacedColor;
		expect(second.uniforms['color'].value).toBe(replacedColor);
		expect(first.uniforms['color'].value.getHexString()).toBe('ffffff');
	});

	it('invokes onInit callback with the created material instance', () => {
		const onInit = vi.fn();
		const CustomMaterial = shaderMaterial({ time: 0 }, vertexShader, fragmentShader, onInit);

		const instance = new CustomMaterial({ time: 2 });

		expect(onInit).toHaveBeenCalledTimes(1);
		expect(onInit).toHaveBeenCalledWith(instance);
	});

	it('exports accurate Angular Three helper types and rejects invalid uniform values', () => {
		const CustomMaterial = shaderMaterial(
			{
				time: 0,
				color: new THREE.Color('#ff0000'),
				resolution: new THREE.Vector2(1, 1),
			},
			vertexShader,
			fragmentShader,
		);

		type Uniforms = {
			time: number;
			color: THREE.Color;
			resolution: THREE.Vector2;
		};
		type Constructor = NgtsShaderMaterialConstructor<Uniforms>;
		type Instance = NgtsShaderMaterialInstance<Uniforms>;
		type Params = NgtsShaderMaterialParameters<Uniforms>;
		type Element = NgtsShaderMaterialElement<typeof CustomMaterial>;

		expectTypeOf<Uniforms>().toMatchTypeOf<NgtsShaderMaterialUniforms>();
		expectTypeOf(CustomMaterial).toEqualTypeOf<Constructor>();
		expectTypeOf<InstanceType<typeof CustomMaterial>>().toEqualTypeOf<Instance>();
		expectTypeOf<Instance['time']>().toEqualTypeOf<number>();
		expectTypeOf<Instance['color']>().toEqualTypeOf<THREE.Color>();
		expectTypeOf<Instance['resolution']>().toEqualTypeOf<THREE.Vector2>();
		expectTypeOf<NonNullable<Params>['time']>().toEqualTypeOf<number | undefined>();
		expectTypeOf<NonNullable<Params>['transparent']>().toEqualTypeOf<boolean | undefined>();
		expectTypeOf<Element['time']>().toEqualTypeOf<number | undefined>();
		expectTypeOf<Element['transparent']>().toEqualTypeOf<boolean | undefined>();
		expectTypeOf<THREE.Color | THREE.ColorRepresentation | undefined>().toMatchTypeOf<Element['color']>();

		if (false as boolean) {
			// @ts-expect-error functions are not valid uniform values
			shaderMaterial({ invalid: () => 42 }, vertexShader, fragmentShader);
		}
	});
});
