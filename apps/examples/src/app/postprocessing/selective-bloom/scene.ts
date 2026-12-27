import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	input,
	linkedSignal,
	signal,
	viewChild,
} from '@angular/core';
import { NgtArgs, NgtSelect, NgtSelectionApi, type NgtThreeEvent } from 'angular-three';
import { NgtpEffectComposer, NgtpSelectiveBloom, type SelectiveBloomOptions } from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import * as THREE from 'three';

interface ScatterShape {
	id: string;
	position: [number, number, number];
	geometry: 'icosahedron' | 'box' | 'octahedron' | 'cone';
	args: number[];
	dimColor: string;
	glowColor: string;
}

const SCATTER_SHAPES: readonly ScatterShape[] = [
	{
		id: '0',
		position: [-3.6, 1.2, -1],
		geometry: 'icosahedron',
		args: [0.6, 0],
		dimColor: '#5a6a78',
		glowColor: '#4d9de0',
	},
	{
		id: '1',
		position: [3.4, -0.9, -1.6],
		geometry: 'box',
		args: [0.9, 0.9, 0.9],
		dimColor: '#5c5666',
		glowColor: '#7768ae',
	},
	{
		id: '2',
		position: [-2.3, -1.7, 1.2],
		geometry: 'octahedron',
		args: [0.7, 0],
		dimColor: '#6b4f4f',
		glowColor: '#e15554',
	},
	{
		id: '3',
		position: [2.7, 1.7, 0.6],
		geometry: 'cone',
		args: [0.6, 1.1, 32],
		dimColor: '#4a5f52',
		glowColor: '#3bb273',
	},
	{
		id: '4',
		position: [0.2, -2.0, -2.2],
		geometry: 'icosahedron',
		args: [0.6, 0],
		dimColor: '#6b6350',
		glowColor: '#e1b12c',
	},
	{
		id: '5',
		position: [-4, -0.3, 1.6],
		geometry: 'box',
		args: [0.9, 0.9, 0.9],
		dimColor: '#5f5266',
		glowColor: '#c86bfa',
	},
];

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#0c0c10']" />

		<ngt-ambient-light [intensity]="0.35 * Math.PI" />
		<ngt-directional-light
			#directionalLight
			[position]="[4, 6, 5]"
			[intensity]="0.6 * Math.PI"
			[castShadow]="true"
		/>

		<ngt-mesh [position]="[0, -2.6, 0]" [rotation]="[-Math.PI / 2, 0, 0]" [receiveShadow]="true">
			<ngt-circle-geometry *args="[8, 64]" />
			<ngt-mesh-standard-material color="#17171c" [roughness]="0.9" />
		</ngt-mesh>

		@for (shape of shapes; track shape.id) {
			@let active = isShapeActive(shape.id);
			<ngt-mesh
				[position]="shape.position"
				[castShadow]="true"
				[receiveShadow]="true"
				[select]="active"
				(pointerover)="onPointerOver($event, shape.id)"
				(pointerout)="onPointerOut($event, shape.id)"
				(click)="onClick($event, shape.id)"
			>
				@switch (shape.geometry) {
					@case ('icosahedron') {
						<ngt-icosahedron-geometry *args="shape.args" />
					}
					@case ('box') {
						<ngt-box-geometry *args="shape.args" />
					}
					@case ('octahedron') {
						<ngt-octahedron-geometry *args="shape.args" />
					}
					@case ('cone') {
						<ngt-cone-geometry *args="shape.args" />
					}
				}
				<ngt-mesh-standard-material
					[color]="active ? shape.glowColor : shape.dimColor"
					[roughness]="0.4"
					[metalness]="0.2"
				/>
			</ngt-mesh>
		}

		<ngt-mesh
			[position]="[-0.4, 0.3, 0]"
			[castShadow]="true"
			[receiveShadow]="true"
			[select]="torusActive()"
			(pointerover)="onPointerOver($event, 'torus')"
			(pointerout)="onPointerOut($event, 'torus')"
			(click)="onClick($event, 'torus')"
		>
			<ngt-torus-knot-geometry *args="[0.9, 0.28, 128, 32]" />
			<ngt-mesh-standard-material
				[color]="torusActive() ? '#ff5470' : '#6b4a52'"
				[roughness]="0.25"
				[metalness]="0.3"
			/>
		</ngt-mesh>

		<ngt-mesh
			[position]="[2.1, 0, 1.6]"
			[castShadow]="true"
			[receiveShadow]="true"
			[select]="sphereActive()"
			(pointerover)="onPointerOver($event, 'sphere')"
			(pointerout)="onPointerOut($event, 'sphere')"
			(click)="onClick($event, 'sphere')"
		>
			<ngt-sphere-geometry *args="[0.85, 32, 32]" />
			<ngt-mesh-standard-material
				[color]="sphereActive() ? '#ffd23f' : '#8a8a8a'"
				[roughness]="0.3"
				[metalness]="0.1"
			/>
		</ngt-mesh>

		<ngts-orbit-controls [options]="orbitOptions()" />

		<ngtp-effect-composer>
			<ngtp-selective-bloom [lights]="lights()" [options]="bloomOptions()" />
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	hostDirectives: [NgtSelectionApi],
	imports: [NgtSelect, NgtArgs, NgtpEffectComposer, NgtpSelectiveBloom, NgtsOrbitControls],
})
export class SceneGraph {
	torusGlow = input(true);
	bloomOptions = input<Partial<SelectiveBloomOptions>>({});
	resetTrigger = input(0);

	protected readonly Math = Math;
	protected readonly shapes = SCATTER_SHAPES;

	private directionalLightRef = viewChild<ElementRef<THREE.DirectionalLight>>('directionalLight');

	protected readonly lights = computed(() => {
		const light = this.directionalLightRef();
		return light ? [light] : [];
	});

	protected readonly hoveredId = signal<string | null>(null);
	protected readonly orbitOptions = computed(() => ({
		autoRotate: this.hoveredId() === null,
		autoRotateSpeed: 0.5,
	}));
	protected readonly pinnedIds = linkedSignal({
		source: this.resetTrigger,
		computation: () => new Set<string>(),
	});

	protected readonly torusActive = computed(
		() => this.torusGlow() || this.hoveredId() === 'torus' || this.pinnedIds().has('torus'),
	);

	protected readonly sphereActive = computed(() => this.hoveredId() === 'sphere' || this.pinnedIds().has('sphere'));

	protected isShapeActive(id: string): boolean {
		return this.hoveredId() === id || this.pinnedIds().has(id);
	}

	protected onPointerOver(event: NgtThreeEvent<PointerEvent>, id: string) {
		event.stopPropagation();
		this.hoveredId.set(id);
	}

	protected onPointerOut(event: NgtThreeEvent<PointerEvent>, id: string) {
		event.stopPropagation();
		this.hoveredId.update((current) => (current === id ? null : current));
	}

	protected onClick(event: NgtThreeEvent<MouseEvent>, id: string) {
		event.stopPropagation();
		if (event.delta > 4) return;
		this.pinnedIds.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	}
}
