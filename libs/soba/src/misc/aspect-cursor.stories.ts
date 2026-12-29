import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	signal,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { aspect, cursor } from 'angular-three-soba/misc';
import * as THREE from 'three';
import {
	AmbientLight,
	BoxGeometry,
	DirectionalLight,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	OctahedronGeometry,
	PlaneGeometry,
	TorusGeometry,
} from 'three';
import { storyDecorators, storyObject } from '../setup-canvas';

function createBackdropGridTexture(width = 256, height = 144): THREE.DataTexture {
	const data = new Uint8Array(width * height * 4);

	for (let y = 0; y < height; y++) {
		const v = y / (height - 1);
		for (let x = 0; x < width; x++) {
			const u = x / (width - 1);
			const idx = (y * width + x) * 4;

			// subtle slate-to-indigo studio backdrop gradient with 16:9 grid cells
			let r = 10 + u * 22 + v * 16;
			let g = 16 + (1 - Math.abs(u - 0.5)) * 26 + v * 14;
			let b = 36 + (1 - u) * 34 + v * 28;

			const gx = Math.abs(((u * 16) % 1) - 0.5) > 0.47;
			const gy = Math.abs(((v * 9) % 1) - 0.5) > 0.47;
			if (gx || gy) {
				r += 24;
				g += 38;
				b += 54;
			}

			data[idx] = Math.min(255, Math.round(r));
			data[idx + 1] = Math.min(255, Math.round(g));
			data[idx + 2] = Math.min(255, Math.round(b));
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
		<ngt-ambient-light [intensity]="0.65" />
		<ngt-directional-light [position]="[5, 6, 6]" [intensity]="2.2" />

		<!-- full-viewport cover-fitted 16:9 backdrop plane at z = 0 (viewport measurement plane) sized by aspect() -->
		<ngt-mesh [scale]="backdropScale()" [renderOrder]="-1">
			<ngt-plane-geometry *args="[1, 1]" />
			<ngt-mesh-basic-material [map]="backdropTexture" [depthTest]="false" [depthWrite]="false" />
		</ngt-mesh>

		<!-- outer plate claiming 'grab' cursor -->
		<ngt-mesh
			[position]="[-0.75, 0, -0.2]"
			(pointerover)="outerHovered.set(true)"
			(pointerout)="outerHovered.set(false)"
		>
			<ngt-box-geometry *args="[2.4, 1.8, 0.16]" />
			<ngt-mesh-standard-material
				[color]="outerHovered() ? '#1e3a5f' : '#1e293b'"
				[emissive]="outerHovered() ? '#0284c7' : '#000000'"
				[emissiveIntensity]="0.3"
				[roughness]="0.35"
				[metalness]="0.4"
			/>
		</ngt-mesh>

		<!-- overlapping front crystal claiming 'pointer' cursor (LIFO restores 'grab' on pointerout) -->
		<ngt-mesh
			#crystal
			[position]="[-0.75, 0, 0.45]"
			[scale]="innerHovered() ? 1.18 : 1"
			(pointerover)="innerHovered.set(true)"
			(pointerout)="innerHovered.set(false)"
		>
			<ngt-octahedron-geometry *args="[0.58, 0]" />
			<ngt-mesh-standard-material
				[color]="innerHovered() ? '#fb7185' : '#22d3ee'"
				[emissive]="innerHovered() ? '#be123c' : '#0891b2'"
				[emissiveIntensity]="0.45"
				[roughness]="0.2"
				[metalness]="0.6"
			/>
		</ngt-mesh>

		<!-- separate ring claiming 'zoom-in' cursor -->
		<ngt-mesh
			#ring
			[position]="[1.65, 0, 0.1]"
			[scale]="ringHovered() ? 1.14 : 1"
			(pointerover)="$event.stopPropagation(); ringHovered.set(true)"
			(pointerout)="ringHovered.set(false)"
		>
			<ngt-torus-geometry *args="[0.65, 0.18, 20, 48]" />
			<ngt-mesh-standard-material
				[color]="ringHovered() ? '#fbbf24' : '#818cf8'"
				[emissive]="ringHovered() ? '#b45309' : '#312e81'"
				[emissiveIntensity]="0.4"
				[roughness]="0.25"
				[metalness]="0.55"
			/>
		</ngt-mesh>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class AspectAndCursorStory {
	protected readonly backdropTexture = createBackdropGridTexture();
	protected backdropScale = aspect(() => [16, 9, 1]);

	protected outerHovered = signal(false);
	protected innerHovered = signal(false);
	protected ringHovered = signal(false);

	private crystalRef = viewChild<ElementRef<THREE.Mesh>>('crystal');
	private ringRef = viewChild<ElementRef<THREE.Mesh>>('ring');

	constructor() {
		extend({
			AmbientLight,
			BoxGeometry,
			DirectionalLight,
			Mesh,
			MeshBasicMaterial,
			MeshStandardMaterial,
			OctahedronGeometry,
			PlaneGeometry,
			TorusGeometry,
		});

		// register overlapping cursor claims to demonstrate LIFO restoration
		cursor(this.outerHovered, { pointer: 'grab' });
		cursor(this.innerHovered, { pointer: 'pointer' });
		cursor(this.ringHovered, { pointer: 'zoom-in' });

		inject(DestroyRef).onDestroy(() => {
			this.backdropTexture.dispose();
		});

		beforeRender(({ delta }) => {
			const crystal = this.crystalRef()?.nativeElement;
			if (crystal) {
				crystal.rotation.x += delta * 0.5;
				crystal.rotation.y += delta * 0.8;
			}
			const ring = this.ringRef()?.nativeElement;
			if (ring) {
				ring.rotation.x -= delta * 0.35;
				ring.rotation.y += delta * 0.65;
			}
		});
	}
}

export default {
	title: 'Misc/Aspect & Cursor',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(AspectAndCursorStory, {
	background: '#070b18',
	lights: false,
	controls: null,
	camera: { position: [0, 0, 5.2], fov: 50 },
});
