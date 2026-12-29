import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	inject,
	input,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { NgtsImage, NgtsImageOptions } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

function createProceduralTexture(width = 256, height = 160): THREE.DataTexture {
	const data = new Uint8Array(width * height * 4);

	for (let y = 0; y < height; y++) {
		const v = y / (height - 1);
		for (let x = 0; x < width; x++) {
			const u = x / (width - 1);
			const idx = (y * width + x) * 4;

			// vibrant indigo-cyan-coral gradient base
			let r = 24 + u * 210 * (1 - v * 0.45) + v * 45;
			let g = 34 + (1 - Math.abs(u - 0.5) * 1.4) * 165 + v * 40;
			let b = 96 + (1 - u) * 150 + v * 65;

			// subtle geometric checker tiles
			const tileX = Math.floor(u * 12);
			const tileY = Math.floor(v * 8);
			if ((tileX + tileY) % 2 === 0) {
				r += 16;
				g += 16;
				b += 20;
			}

			// concentric ring emblem centered on the texture
			const dx = (u - 0.5) * (width / height);
			const dy = v - 0.5;
			const dist = Math.hypot(dx, dy);
			const ring = Math.abs(Math.sin(dist * 24)) > 0.94 && dist < 0.42;
			if (ring) {
				r = 248;
				g = 250;
				b = 252;
			}

			// crisp grid accent lines
			const gx = Math.abs(((u * 12) % 1) - 0.5) > 0.47;
			const gy = Math.abs(((v * 8) % 1) - 0.5) > 0.47;
			if (gx || gy) {
				r = Math.min(255, r + 35);
				g = Math.min(255, g + 45);
				b = Math.min(255, b + 55);
			}

			data[idx] = Math.min(255, Math.max(0, Math.round(r)));
			data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
			data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
			data[idx + 3] = 255;
		}
	}

	const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.magFilter = THREE.LinearFilter;
	texture.minFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

@Component({
	template: `
		<ngts-image [texture]="texture" [options]="imageOptions()" />
	`,
	imports: [NgtsImage],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultImageStory {
	radius = input(0);
	zoom = input(1);
	grayscale = input(0);
	opacity = input(1);

	protected readonly texture = createProceduralTexture();

	protected imageOptions = computed<Partial<NgtsImageOptions>>(() => ({
		scale: [3.6, 2.25],
		radius: this.radius(),
		zoom: this.zoom(),
		grayscale: this.grayscale(),
		opacity: this.opacity(),
		side: THREE.DoubleSide,
	}));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.texture.dispose();
		});
	}
}

@Component({
	template: `
		<ngts-image [texture]="texture" [options]="imageOptions()" />
	`,
	imports: [NgtsImage],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class CustomGeometryImageStory {
	zoom = input(1.1);
	grayscale = input(0);
	opacity = input(1);

	protected readonly texture = createProceduralTexture();
	private readonly circleGeometry = new THREE.CircleGeometry(1.45, 64);

	protected imageOptions = computed<Partial<NgtsImageOptions>>(() => ({
		geometry: this.circleGeometry,
		zoom: this.zoom(),
		grayscale: this.grayscale(),
		opacity: this.opacity(),
		side: THREE.DoubleSide,
	}));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.texture.dispose();
			this.circleGeometry.dispose();
		});
	}
}

export default {
	title: 'Abstractions/Image',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultImageStory, {
	background: '#0b1020',
	lights: false,
	camera: { position: [0, 0, 4.2], fov: 50 },
	argsOptions: {
		radius: number(0, { range: true, min: 0, max: 0.5, step: 0.02 }),
		zoom: number(1, { range: true, min: 1, max: 2.5, step: 0.05 }),
		grayscale: number(0, { range: true, min: 0, max: 1, step: 0.05 }),
		opacity: number(1, { range: true, min: 0.1, max: 1, step: 0.05 }),
	},
});

export const CustomGeometry = storyObject(CustomGeometryImageStory, {
	background: '#0b1020',
	lights: false,
	camera: { position: [0, 0, 4.2], fov: 50 },
	argsOptions: {
		zoom: number(1.1, { range: true, min: 1, max: 2.5, step: 0.05 }),
		grayscale: number(0, { range: true, min: 0, max: 1, step: 0.05 }),
		opacity: number(1, { range: true, min: 0.1, max: 1, step: 0.05 }),
	},
});
