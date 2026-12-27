import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { NgtpEffectComposer } from 'angular-three-postprocessing';
import { NgtpN8AO, type NgtpN8AOOptions } from 'angular-three-postprocessing/n8ao';
import { NgtsOrbitControls } from 'angular-three-soba/controls';

interface SkylineBox {
	id: number;
	position: [number, number, number];
	scale: [number, number, number];
}

const GRID_SIZE = 14;
const CELL = 0.9;

function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function createSkylineBoxes(seed: number): SkylineBox[] {
	const random = createRandom(seed);
	const boxes: SkylineBox[] = [];
	let id = 0;

	for (let x = 0; x < GRID_SIZE; x++) {
		for (let z = 0; z < GRID_SIZE; z++) {
			const height = 0.3 + random() * 2.2;
			boxes.push({
				id: id++,
				position: [(x - GRID_SIZE / 2 + 0.5) * CELL, height / 2, (z - GRID_SIZE / 2 + 0.5) * CELL],
				scale: [1, height, 1],
			});
		}
	}

	return boxes;
}

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#e7e7ea']" />

		<ngt-ambient-light [intensity]="0.3 * Math.PI" />
		<ngt-directional-light [position]="[4, 8, 4]" [intensity]="0.5 * Math.PI" />

		@for (box of boxes(); track box.id) {
			<ngt-mesh [position]="box.position" [scale]="box.scale">
				<ngt-box-geometry *args="[CELL, 1, CELL]" />
				<ngt-mesh-standard-material color="#d8d8d8" [roughness]="1" [metalness]="0" />
			</ngt-mesh>
		}

		<ngt-mesh [rotation]="[-Math.PI / 2, 0, 0]">
			<ngt-plane-geometry *args="[30, 30]" />
			<ngt-mesh-standard-material color="#d8d8d8" [roughness]="1" [metalness]="0" />
		</ngt-mesh>

		<ngts-orbit-controls [options]="orbitOptions()" />

		<ngtp-effect-composer>
			<ngtp-n8ao [enabled]="enabled()" [options]="n8aoOptions()" />
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtsOrbitControls, NgtpEffectComposer, NgtpN8AO],
})
export class SceneGraph {
	enabled = input(true);
	autoRotate = input(true);
	skylineSeed = input(7);
	n8aoOptions = input<Partial<NgtpN8AOOptions>>({});

	protected readonly Math = Math;
	protected readonly CELL = CELL;
	protected readonly boxes = computed(() => createSkylineBoxes(this.skylineSeed()));
	protected readonly orbitOptions = computed(() => {
		const freezeCamera = Boolean(this.n8aoOptions().accumulate) && !this.autoRotate();
		return {
			enabled: !freezeCamera,
			autoRotate: this.autoRotate(),
			autoRotateSpeed: 0.4,
			enableDamping: this.autoRotate(),
			maxPolarAngle: Math.PI / 2.05,
		};
	});
}
