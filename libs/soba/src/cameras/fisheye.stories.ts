import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	input,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs, NgtThreeEvent } from 'angular-three';
import { NgtsFisheye, NgtsFisheyeOptions } from 'angular-three-soba/cameras';
import * as THREE from 'three';
import { BoxGeometry, GridHelper, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

interface GalleryCube {
	id: number;
	color: string;
	position: [number, number, number];
	phase: number;
}

const CUBE_COLORS = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff924c'];

const GALLERY_CUBES: GalleryCube[] = CUBE_COLORS.map((cubeColor, index) => {
	const angle = (index / CUBE_COLORS.length) * Math.PI * 2;
	const radius = 3.1;
	return {
		id: index,
		color: cubeColor,
		position: [Math.cos(angle) * radius, 0.35, Math.sin(angle) * radius],
		phase: angle,
	};
});

@Component({
	template: `
		<ngts-fisheye [options]="options()">
			<!-- Central rotating torus -->
			<ngt-mesh #torus [position]="[0, 0.35, 0]">
				<ngt-torus-geometry *args="[1.05, 0.32, 24, 64]" />
				<ngt-mesh-standard-material
					color="#e2e8f0"
					emissive="#38bdf8"
					[emissiveIntensity]="0.25"
					[roughness]="0.25"
					[metalness]="0.65"
				/>
			</ngt-mesh>

			<!-- Ring of 6 interactive hovering cubes -->
			@for (cube of cubes; track cube.id) {
				<ngt-mesh
					#cubeMesh
					[position]="cube.position"
					[scale]="getCubeScale(cube.id)"
					(pointerover)="onCubeOver($event, cube.id)"
					(pointerout)="onCubeOut($event, cube.id)"
					(click)="onCubeClick($event, cube.id)"
				>
					<ngt-box-geometry *args="[0.9, 0.9, 0.9]" />
					<ngt-mesh-standard-material
						[color]="cube.color"
						[emissive]="cube.color"
						[emissiveIntensity]="isCubeHighlighted(cube.id) ? 0.75 : 0.1"
						[roughness]="0.3"
						[metalness]="0.2"
					/>
				</ngt-mesh>
			}

			<ngt-grid-helper *args="[14, 14, '#475569', '#1e293b']" [position]="[0, -1.6, 0]" />
		</ngts-fisheye>
	`,
	imports: [NgtArgs, NgtsFisheye],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultFisheyeStory {
	options = input({} as NgtsFisheyeOptions);

	protected readonly cubes = GALLERY_CUBES;
	protected hoveredId = signal<number | null>(null);
	protected selectedId = signal<number | null>(null);

	private torusRef = viewChild<ElementRef<THREE.Mesh>>('torus');
	private cubeRefs = viewChildren<ElementRef<THREE.Mesh>>('cubeMesh');

	constructor() {
		extend({ BoxGeometry, GridHelper, Mesh, MeshStandardMaterial, TorusGeometry });

		inject(DestroyRef).onDestroy(() => {
			if (typeof document !== 'undefined') {
				document.body.style.cursor = 'auto';
			}
		});

		beforeRender(({ clock, delta }) => {
			const torus = this.torusRef()?.nativeElement;
			if (torus) {
				torus.rotation.x += delta * 0.5;
				torus.rotation.y += delta * 0.7;
			}

			const t = clock.elapsedTime;
			const meshes = this.cubeRefs();
			for (let i = 0; i < meshes.length; i++) {
				const mesh = meshes[i].nativeElement;
				const cube = GALLERY_CUBES[i];
				if (!mesh || !cube) continue;
				mesh.position.y = 0.35 + Math.sin(t * 1.8 + cube.phase) * 0.35;
				mesh.rotation.x += delta * 0.4;
				mesh.rotation.y += delta * 0.6;
			}
		});
	}

	protected isCubeHighlighted(id: number): boolean {
		return this.hoveredId() === id || this.selectedId() === id;
	}

	protected getCubeScale(id: number): number {
		if (this.selectedId() === id) return 1.4;
		if (this.hoveredId() === id) return 1.25;
		return 1;
	}

	protected onCubeOver(event: NgtThreeEvent<PointerEvent>, id: number) {
		event.stopPropagation();
		this.hoveredId.set(id);
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'pointer';
		}
	}

	protected onCubeOut(event: NgtThreeEvent<PointerEvent>, id: number) {
		event.stopPropagation();
		if (this.hoveredId() === id) {
			this.hoveredId.set(null);
		}
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'auto';
		}
	}

	protected onCubeClick(event: NgtThreeEvent<MouseEvent>, id: number) {
		event.stopPropagation();
		this.selectedId.update((current) => (current === id ? null : id));
	}
}

export default {
	title: 'Camera/Fisheye',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultFisheyeStory, {
	background: '#0b1020',
	camera: { position: [0, 1.5, 5.5], fov: 65 },
	argsOptions: {
		options: {
			zoom: number(0),
			segments: number(64, { min: 16, max: 128, step: 8 }),
			resolution: number(512, { min: 256, max: 1024, step: 128 }),
		},
	},
	argTypes: {
		'options.zoom': { control: { type: 'number', min: -0.5, max: 0.8, step: 0.05 } },
	},
});
