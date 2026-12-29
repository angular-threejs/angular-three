import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { extend } from 'angular-three';
import { getVersion } from 'angular-three-soba/misc';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ImageMaterial } from './image-material';

describe('ImageMaterial', () => {
	it('exposes a static key and default uniform values without mutating transparent', () => {
		const material = new ImageMaterial();

		expect(material).toBeInstanceOf(THREE.ShaderMaterial);
		expect(material).toBeInstanceOf(ImageMaterial);
		expect(typeof ImageMaterial.key).toBe('string');
		expect(ImageMaterial.key.length).toBeGreaterThan(0);

		expect(material.color.getHexString()).toBe('ffffff');
		expect(material.scale.toArray()).toEqual([1, 1]);
		expect(material.imageBounds.toArray()).toEqual([1, 1]);
		expect(material.radius).toBe(0);
		expect(material.map).toBeNull();
		expect(material.zoom).toBe(1);
		expect(material.grayscale).toBe(0);
		expect(material.opacity).toBe(1);
		expect(material.transparent).toBe(false);
	});

	it('updates uniform getters/setters reactively and isolates instances', () => {
		const first = new ImageMaterial();
		const second = new ImageMaterial();
		const texture = new THREE.Texture();

		first.color.set('#ff3366');
		first.scale.set(4, 2);
		first.imageBounds.set(1920, 1080);
		first.radius = 0.25;
		first.map = texture;
		first.zoom = 1.5;
		first.grayscale = 0.75;
		first.opacity = 0.5;

		expect(first.uniforms['color'].value.getHexString()).toBe('ff3366');
		expect(first.uniforms['scale'].value.toArray()).toEqual([4, 2]);
		expect(first.uniforms['imageBounds'].value.toArray()).toEqual([1920, 1080]);
		expect(first.uniforms['radius'].value).toBe(0.25);
		expect(first.uniforms['map'].value).toBe(texture);
		expect(first.uniforms['zoom'].value).toBe(1.5);
		expect(first.uniforms['grayscale'].value).toBe(0.75);
		expect(first.uniforms['opacity'].value).toBe(0.5);

		// second instance remains untouched
		expect(second.color.getHexString()).toBe('ffffff');
		expect(second.scale.toArray()).toEqual([1, 1]);
		expect(second.imageBounds.toArray()).toEqual([1, 1]);
		expect(second.radius).toBe(0);
		expect(second.map).toBeNull();
		expect(second.zoom).toBe(1);
		expect(second.grayscale).toBe(0);
		expect(second.opacity).toBe(1);
	});

	it('includes tonemapping and version-matched colorspace shader chunks', () => {
		const material = new ImageMaterial();
		const expectedColorspaceChunk = getVersion() >= 154 ? 'colorspace_fragment' : 'encodings_fragment';

		expect(material.vertexShader).toContain('varying vec2 vUv;');
		expect(material.fragmentShader).toContain('#include <tonemapping_fragment>');
		expect(material.fragmentShader).toContain(`#include <${expectedColorspaceChunk}>`);
		expect(material.fragmentShader).toContain('vec3(0.2126, 0.7152, 0.0722)');
		expect(material.fragmentShader).toContain('fwidth(d)');
		expect(material.fragmentShader).toContain('max(zoom, 1.0)');
	});

	it('renders in Angular Three templates via extend({ ImageMaterial })', () => {
		extend({ Mesh: THREE.Mesh, PlaneGeometry: THREE.PlaneGeometry, ImageMaterial });

		const texture = new THREE.Texture();

		@Component({
			template: `
				<ngt-mesh name="image-plane">
					<ngt-plane-geometry />
					<ngt-image-material
						[color]="color()"
						[scale]="scale()"
						[imageBounds]="imageBounds()"
						[radius]="radius()"
						[map]="map"
						[zoom]="zoom()"
						[grayscale]="grayscale()"
						[opacity]="opacity()"
						transparent
					/>
				</ngt-mesh>
			`,
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class Scene {
			color = signal('#00ccff');
			scale = signal<[number, number]>([3, 2]);
			imageBounds = signal<[number, number]>([1600, 900]);
			radius = signal(0.2);
			map = texture;
			zoom = signal(1.25);
			grayscale = signal(0.5);
			opacity = signal(0.8);
		}

		const { scene, fixture, sceneGraphComponentRef } = NgtTestBed.create(Scene);
		const mesh = scene.getObjectByName('image-plane') as THREE.Mesh;
		const material = mesh.material as InstanceType<typeof ImageMaterial>;

		expect(material).toBeInstanceOf(ImageMaterial);
		expect(material.color.getHexString()).toBe('00ccff');
		expect(material.scale.toArray()).toEqual([3, 2]);
		expect(material.imageBounds.toArray()).toEqual([1600, 900]);
		expect(material.radius).toBe(0.2);
		expect(material.map).toBe(texture);
		expect(material.zoom).toBe(1.25);
		expect(material.grayscale).toBe(0.5);
		expect(material.opacity).toBe(0.8);
		expect(material.transparent).toBe(true);

		sceneGraphComponentRef.instance.zoom.set(2);
		sceneGraphComponentRef.instance.grayscale.set(1);
		fixture.detectChanges();

		expect(material.zoom).toBe(2);
		expect(material.uniforms['zoom'].value).toBe(2);
		expect(material.grayscale).toBe(1);
		expect(material.uniforms['grayscale'].value).toBe(1);
	});
});
