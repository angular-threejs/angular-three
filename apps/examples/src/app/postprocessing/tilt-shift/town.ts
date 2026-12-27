import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, DestroyRef, inject, input } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { NgtsInstance, NgtsInstances } from 'angular-three-soba/performances';
import * as THREE from 'three';

export const BLOCK = 6;
export const ROAD = 1.6;
export const BLOCKS = 5;
export const PITCH = BLOCK + ROAD;
export const CITY = BLOCKS * PITCH + ROAD;
export const ROAD_CENTERS = Array.from({ length: BLOCKS + 1 }, (_, i) => (i - BLOCKS / 2) * PITCH);

export function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export interface TownBatchItem {
	position: [number, number, number];
	scale: [number, number, number];
	rotation?: number;
	color?: string;
}

type BlockKind = 'houses' | 'towers' | 'park';

const LAYOUT: BlockKind[][] = [
	['houses', 'houses', 'houses', 'houses', 'park'],
	['houses', 'towers', 'towers', 'houses', 'houses'],
	['houses', 'towers', 'park', 'towers', 'houses'],
	['houses', 'houses', 'towers', 'houses', 'houses'],
	['park', 'houses', 'houses', 'houses', 'houses'],
];

const WALLS = ['#f2e3c6', '#f5d0c5', '#d9e4ec', '#f7ecd0', '#e8d5e8', '#fbe7a1', '#cfe3c4'];
const ROOFS = ['#b5523b', '#8c4a3a', '#5a6270', '#c8693f', '#7a3f35'];
const TOWERS = ['#e8e4dc', '#cfd8dc', '#d7ccc8', '#b0bec5'];
const PINES = ['#2f6b3a', '#3c7d45', '#28593a'];
const CROWNS = ['#6fae3f', '#8cbf4a', '#5e9a42', '#a8c94f'];

interface TownData {
	slabs: TownBatchItem[];
	dashes: TownBatchItem[];
	walls: TownBatchItem[];
	roofs: TownBatchItem[];
	trunks: TownBatchItem[];
	crowns: TownBatchItem[];
	pines: TownBatchItem[];
}

function createTownData(): TownData {
	const rand = createRandom(42);
	const pick = <T>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
	const range = (min: number, max: number): number => min + rand() * (max - min);

	const slabs: TownBatchItem[] = [];
	const dashes: TownBatchItem[] = [];
	const walls: TownBatchItem[] = [];
	const roofs: TownBatchItem[] = [];
	const trunks: TownBatchItem[] = [];
	const crowns: TownBatchItem[] = [];
	const pines: TownBatchItem[] = [];

	const addDeciduousTree = (x: number, y: number, z: number, scale = 1) => {
		const trunkH = range(0.35, 0.55) * scale;
		trunks.push({ position: [x, y, z], scale: [scale, trunkH, scale] });

		const crownR = range(0.32, 0.5) * scale;
		crowns.push({
			position: [x, y + trunkH + crownR * 0.55, z],
			scale: [crownR, crownR * range(0.85, 1.15), crownR],
			rotation: range(0, Math.PI * 2),
			color: pick(CROWNS),
		});
	};

	const addPineTree = (x: number, y: number, z: number, scale = 1) => {
		const trunkH = range(0.28, 0.42) * scale;
		trunks.push({ position: [x, y, z], scale: [scale, trunkH, scale] });

		const pineR = range(0.32, 0.48) * scale;
		const pineH = range(0.85, 1.35) * scale;
		pines.push({
			position: [x, y + trunkH * 0.7, z],
			scale: [pineR, pineH, pineR],
			rotation: range(0, Math.PI * 2),
			color: pick(PINES),
		});
	};

	const slabH = 0.08;

	for (let bz = 0; bz < BLOCKS; bz++) {
		for (let bx = 0; bx < BLOCKS; bx++) {
			const cx = (bx - (BLOCKS - 1) / 2) * PITCH;
			const cz = (bz - (BLOCKS - 1) / 2) * PITCH;
			const kind = LAYOUT[bz][bx];

			if (kind === 'park') {
				slabs.push({ position: [cx, 0, cz], scale: [BLOCK, slabH, BLOCK], color: '#86be4e' });
				slabs.push({ position: [cx, slabH, cz], scale: [BLOCK - 0.2, 0.015, 0.55], color: '#d8d2c2' });
				slabs.push({ position: [cx, slabH, cz], scale: [0.55, 0.015, BLOCK - 0.2], color: '#d8d2c2' });

				for (let i = 0; i < 10; i++) {
					let ox = range(-BLOCK / 2 + 0.55, BLOCK / 2 - 0.55);
					let oz = range(-BLOCK / 2 + 0.55, BLOCK / 2 - 0.55);
					if (Math.abs(ox) < 0.65) ox = Math.sign(ox || 1) * range(0.75, BLOCK / 2 - 0.55);
					if (Math.abs(oz) < 0.65) oz = Math.sign(oz || 1) * range(0.75, BLOCK / 2 - 0.55);

					const treeScale = range(0.85, 1.25);
					if (rand() < 0.65) {
						addDeciduousTree(cx + ox, slabH, cz + oz, treeScale);
					} else {
						addPineTree(cx + ox, slabH, cz + oz, treeScale);
					}
				}
				continue;
			}

			if (kind === 'houses') {
				slabs.push({ position: [cx, 0, cz], scale: [BLOCK, slabH, BLOCK], color: '#cfc9bc' });

				for (const lx of [-1, 1]) {
					for (const lz of [-1, 1]) {
						const hx = cx + lx * 1.42 + range(-0.18, 0.18);
						const hz = cz + lz * 1.42 + range(-0.18, 0.18);
						const w = range(1.3, 1.85);
						const d = range(1.05, 1.45);
						const h = range(0.85, 1.45);
						const rot = rand() < 0.5 ? 0 : Math.PI / 2;

						walls.push({ position: [hx, slabH, hz], scale: [w, h, d], rotation: rot, color: pick(WALLS) });

						const roofH = range(0.45, 0.72);
						roofs.push({
							position: [hx, slabH + h, hz],
							scale: [w * 1.06, roofH, d * 1.08],
							rotation: rot,
							color: pick(ROOFS),
						});

						if (rand() < 0.45) {
							const tx = cx + lx * 2.45;
							const tz = cz + lz * 2.45;
							addDeciduousTree(tx, slabH, tz, range(0.65, 0.9));
						}
					}
				}
				continue;
			}

			slabs.push({ position: [cx, 0, cz], scale: [BLOCK, slabH, BLOCK], color: '#c8c5be' });

			for (const lx of [-1, 1]) {
				for (const lz of [-1, 1]) {
					const tx = cx + lx * 1.4 + range(-0.15, 0.15);
					const tz = cz + lz * 1.4 + range(-0.15, 0.15);
					const w = range(1.4, 2.05);
					const d = range(1.4, 2.05);
					const h = range(2.2, 5.2);

					walls.push({ position: [tx, slabH, tz], scale: [w, h, d], color: pick(TOWERS) });

					if (rand() < 0.7) {
						walls.push({
							position: [tx, slabH + h, tz],
							scale: [w * 0.55, range(0.28, 0.55), d * 0.55],
							color: '#9ea7ad',
						});
					}
				}
			}
		}
	}

	const isIntersection = (coord: number) => ROAD_CENTERS.some((rc) => Math.abs(coord - rc) < ROAD * 0.65);
	const halfCity = CITY / 2 - 0.4;

	for (const rc of ROAD_CENTERS) {
		for (let p = -halfCity; p <= halfCity; p += 1.25) {
			if (isIntersection(p)) continue;
			dashes.push({ position: [p, 0.008, rc], scale: [0.6, 0.01, 0.08] });
			dashes.push({ position: [rc, 0.008, p], scale: [0.08, 0.01, 0.6] });
		}
	}

	const clear = CITY / 2 + 1.4;
	const outer = 48;
	let placed = 0;

	while (placed < 160) {
		const x = range(-outer, outer);
		const z = range(-outer, outer);
		if (Math.abs(x) < clear && Math.abs(z) < clear) continue;

		const treeScale = range(0.9, 1.75);
		if (rand() < 0.6) {
			addPineTree(x, 0, z, treeScale);
		} else {
			addDeciduousTree(x, 0, z, treeScale);
		}
		placed++;
	}

	return { slabs, dashes, walls, roofs, trunks, crowns, pines };
}

@Component({
	selector: 'app-town-batch',
	template: `
		<ngts-instances
			[options]="{
				limit: items().length,
				frames: 2,
				frustumCulled: false,
				castShadow: shadows(),
				receiveShadow: true,
				geometry: geometry(),
			}"
		>
			<ngt-mesh-standard-material [color]="color()" [roughness]="roughness()" />
			@for (item of items(); track $index) {
				<ngts-instance
					[options]="{
						position: item.position,
						scale: item.scale,
						rotation: [0, item.rotation ?? 0, 0],
						color: item.color ?? '#ffffff',
					}"
				/>
			}
		</ngts-instances>
	`,
	imports: [NgtsInstances, NgtsInstance],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTownBatch {
	items = input.required<TownBatchItem[]>();
	geometry = input.required<THREE.BufferGeometry>();
	color = input('#ffffff');
	roughness = input(0.85);
	shadows = input(true);
}

@Component({
	selector: 'app-tilt-shift-town',
	template: `
		<ngt-mesh [rotation]="[-Math.PI / 2, 0, 0]" receiveShadow>
			<ngt-plane-geometry *args="[200, 200]" />
			<ngt-mesh-standard-material color="#7fb24a" [roughness]="0.95" />
		</ngt-mesh>

		<ngt-mesh [position]="[0, 0.005, 0]" [rotation]="[-Math.PI / 2, 0, 0]" receiveShadow>
			<ngt-plane-geometry *args="[CITY, CITY]" />
			<ngt-mesh-standard-material color="#4a4d52" [roughness]="0.9" />
		</ngt-mesh>

		<app-town-batch [items]="town.slabs" [geometry]="geometries.box" [shadows]="false" [roughness]="0.9" />
		<app-town-batch
			[items]="town.dashes"
			[geometry]="geometries.box"
			color="#f4f1e8"
			[shadows]="false"
			[roughness]="0.9"
		/>
		<app-town-batch [items]="town.walls" [geometry]="geometries.box" [roughness]="0.85" />
		<app-town-batch [items]="town.roofs" [geometry]="geometries.roof" [roughness]="0.8" />
		<app-town-batch [items]="town.trunks" [geometry]="geometries.trunk" color="#6b4e38" [roughness]="0.9" />
		<app-town-batch [items]="town.crowns" [geometry]="geometries.crown" [roughness]="0.85" />
		<app-town-batch [items]="town.pines" [geometry]="geometries.pine" [roughness]="0.85" />
	`,
	imports: [NgtArgs, AppTownBatch],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTiltShiftTown {
	protected readonly Math = Math;
	protected readonly CITY = CITY;
	protected readonly town = createTownData();

	protected readonly geometries = {
		box: new THREE.BoxGeometry().translate(0, 0.5, 0),
		roof: new THREE.CylinderGeometry(1, 1, 1, 3)
			.rotateZ(Math.PI / 2)
			.rotateX(-Math.PI / 2)
			.translate(0, 0.5, 0)
			.scale(1, 1 / 1.5, 1 / Math.sqrt(3)),
		trunk: new THREE.CylinderGeometry(0.06, 0.09, 1, 5).translate(0, 0.5, 0),
		crown: new THREE.IcosahedronGeometry(1, 0),
		pine: new THREE.ConeGeometry(1, 1, 6).translate(0, 0.5, 0),
	};

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			for (const geometry of Object.values(this.geometries)) {
				geometry.dispose();
			}
		});
	}
}
