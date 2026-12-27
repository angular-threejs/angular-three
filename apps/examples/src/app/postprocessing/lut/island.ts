import { CUSTOM_ELEMENTS_SCHEMA, ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { NgtArgs } from 'angular-three';
import * as THREE from 'three';

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

export function createRandom(seed: number): () => number {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let t = Math.imul(s ^ (s >>> 15), 1 | s);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function islandHeight(x: number, z: number): number {
	const d = Math.hypot(x, z * 1.2);
	const falloff = 1 - smoothstep(4, 13, d);
	const hill = 2.5 * Math.exp(-((x + 3) ** 2 + (z + 2) ** 2) / 18);
	const ripple = 0.25 * Math.sin(x * 0.8) * Math.cos(z * 0.7);
	return 3.2 * falloff - 0.8 + (hill + ripple) * falloff;
}

const HEIGHT_BANDS: ReadonlyArray<readonly [number, string]> = [
	[-0.2, '#c9b07a'],
	[0.35, '#e8d6a0'],
	[2.6, '#79a94a'],
	[3.6, '#8fb556'],
	[Infinity, '#9a9486'],
];

const WALL_COLORS = ['#f4efe6', '#efe2cc', '#e9d8be', '#f7f3eb', '#e4cfb4'];
const ROOF_COLORS = ['#b94a38', '#9e3f32', '#4c5f75', '#c8603a', '#7c4c3c'];
const TREE_COLORS = ['#3b6b3a', '#487a40', '#2f5a32', '#528543', '#3e6f44'];

interface HouseSpec {
	x: number;
	y: number;
	z: number;
	rotationY: number;
	width: number;
	height: number;
	depth: number;
	wallColor: string;
	roofColor: string;
}

interface TreeSpec {
	x: number;
	y: number;
	z: number;
	scale: number;
	rotationY: number;
	kind: 'pine' | 'leafy';
	color: string;
}

interface LighthouseBand {
	y: number;
	topRadius: number;
	bottomRadius: number;
	height: number;
	color: string;
}

function createTerrainGeometry(): THREE.BufferGeometry {
	const geometry = new THREE.PlaneGeometry(32, 32, 48, 48).rotateX(-Math.PI / 2).toNonIndexed();
	const pos = geometry.attributes['position'];
	const rand = createRandom(77);

	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const z = pos.getZ(i);
		pos.setY(i, islandHeight(x, z));
	}

	const colors = new Float32Array(pos.count * 3);
	const color = new THREE.Color();

	for (let i = 0; i < pos.count; i += 3) {
		const avgY = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
		const band = HEIGHT_BANDS.find(([maxY]) => avgY < maxY) ?? HEIGHT_BANDS[HEIGHT_BANDS.length - 1];
		color.set(band[1]);
		color.offsetHSL(0, 0, (rand() - 0.5) * 0.05);

		for (let j = 0; j < 3; j++) {
			const idx = (i + j) * 3;
			colors[idx] = color.r;
			colors[idx + 1] = color.g;
			colors[idx + 2] = color.b;
		}
	}

	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createRoofGeometry(): THREE.BufferGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(-0.58, 0);
	shape.lineTo(0.58, 0);
	shape.lineTo(0, 0.55);
	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1.12, bevelEnabled: false });
	geometry.translate(0, 0, -0.56);
	geometry.computeVertexNormals();
	return geometry;
}

function createHouses(): HouseSpec[] {
	const rand = createRandom(42);
	const houses: HouseSpec[] = [];
	let attempts = 0;

	while (houses.length < 14 && attempts < 800) {
		attempts++;
		const angle = rand() * Math.PI * 2;
		const radius = 1.2 + rand() * 8.2;
		const x = Math.cos(angle) * radius;
		const z = Math.sin(angle) * (radius / 1.15);
		const y = islandHeight(x, z);

		if (y < 0.65 || y > 3.35) continue;
		if (Math.hypot(x - 7.5, z + 4) < 3.2) continue;
		if (Math.abs(x) < 2.2 && z > 5.5) continue;
		if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 2.1)) continue;

		const width = 0.85 + rand() * 0.55;
		const height = 0.75 + rand() * 0.55;
		const depth = 0.85 + rand() * 0.55;

		houses.push({
			x,
			y: y - 0.12,
			z,
			rotationY: rand() * Math.PI * 2,
			width,
			height,
			depth,
			wallColor: WALL_COLORS[Math.floor(rand() * WALL_COLORS.length)],
			roofColor: ROOF_COLORS[Math.floor(rand() * ROOF_COLORS.length)],
		});
	}

	return houses;
}

function createTrees(houses: HouseSpec[]): TreeSpec[] {
	const rand = createRandom(1337);
	const trees: TreeSpec[] = [];
	let attempts = 0;

	while (trees.length < 26 && attempts < 1200) {
		attempts++;
		const angle = rand() * Math.PI * 2;
		const radius = 0.8 + rand() * 9.2;
		const x = Math.cos(angle) * radius;
		const z = Math.sin(angle) * (radius / 1.15);
		const y = islandHeight(x, z);

		if (y < 0.55 || y > 4.2) continue;
		if (Math.hypot(x - 7.5, z + 4) < 2.6) continue;
		if (Math.abs(x) < 1.8 && z > 6) continue;
		if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < 1.65)) continue;
		if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.25)) continue;

		trees.push({
			x,
			y: y - 0.1,
			z,
			scale: 0.75 + rand() * 0.65,
			rotationY: rand() * Math.PI * 2,
			kind: rand() > 0.45 ? 'pine' : 'leafy',
			color: TREE_COLORS[Math.floor(rand() * TREE_COLORS.length)],
		});
	}

	return trees;
}

const LIGHTHOUSE_BANDS: LighthouseBand[] = [
	{ y: 0.45, topRadius: 0.68, bottomRadius: 0.78, height: 0.9, color: '#f4f1ea' },
	{ y: 1.35, topRadius: 0.6, bottomRadius: 0.68, height: 0.9, color: '#c93b2b' },
	{ y: 2.25, topRadius: 0.52, bottomRadius: 0.6, height: 0.9, color: '#f4f1ea' },
	{ y: 3.15, topRadius: 0.45, bottomRadius: 0.52, height: 0.9, color: '#c93b2b' },
	{ y: 4.05, topRadius: 0.4, bottomRadius: 0.45, height: 0.9, color: '#f4f1ea' },
];

const PIER_PLANKS = Array.from({ length: 18 }, (_, i) => 9 + (i / 17) * 7);
const PIER_PILINGS: ReadonlyArray<readonly [number, number]> = [
	[-0.7, 9.5],
	[0.7, 9.5],
	[-0.7, 11.5],
	[0.7, 11.5],
	[-0.7, 13.5],
	[0.7, 13.5],
	[-0.7, 15.6],
	[0.7, 15.6],
];

@Component({
	selector: 'app-lut-island',
	template: `
		<ngt-group>
			<!-- Low-poly vertex-colored terrain -->
			<ngt-mesh [geometry]="terrainGeometry" castShadow receiveShadow>
				<ngt-mesh-standard-material [vertexColors]="true" [roughness]="0.9" [flatShading]="true" />
			</ngt-mesh>

			<!-- Seeded village houses -->
			@for (house of houses; track $index) {
				<ngt-group [position]="[house.x, house.y, house.z]" [rotation]="[0, house.rotationY, 0]">
					<ngt-mesh [position]="[0, house.height / 2, 0]" castShadow receiveShadow>
						<ngt-box-geometry *args="[house.width, house.height, house.depth]" />
						<ngt-mesh-standard-material [color]="house.wallColor" [roughness]="0.85" />
					</ngt-mesh>
					<ngt-mesh
						[geometry]="roofGeometry"
						[position]="[0, house.height, 0]"
						[scale]="[house.width, house.height * 0.72, house.depth]"
						castShadow
						receiveShadow
					>
						<ngt-mesh-standard-material [color]="house.roofColor" [roughness]="0.8" />
					</ngt-mesh>
				</ngt-group>
			}

			<!-- Seeded pine and leafy trees -->
			@for (tree of trees; track $index) {
				<ngt-group
					[position]="[tree.x, tree.y, tree.z]"
					[rotation]="[0, tree.rotationY, 0]"
					[scale]="tree.scale"
				>
					<ngt-mesh [position]="[0, 0.35, 0]" castShadow receiveShadow>
						<ngt-cylinder-geometry *args="[0.08, 0.13, 0.7, 6]" />
						<ngt-mesh-standard-material color="#6b4b32" [roughness]="0.95" />
					</ngt-mesh>

					@if (tree.kind === 'pine') {
						<ngt-mesh [position]="[0, 1.0, 0]" castShadow receiveShadow>
							<ngt-cone-geometry *args="[0.58, 1.15, 7]" />
							<ngt-mesh-standard-material [color]="tree.color" [roughness]="0.85" [flatShading]="true" />
						</ngt-mesh>
						<ngt-mesh [position]="[0, 1.55, 0]" castShadow receiveShadow>
							<ngt-cone-geometry *args="[0.42, 0.9, 7]" />
							<ngt-mesh-standard-material [color]="tree.color" [roughness]="0.85" [flatShading]="true" />
						</ngt-mesh>
					} @else {
						<ngt-mesh [position]="[0, 1.05, 0]" castShadow receiveShadow>
							<ngt-icosahedron-geometry *args="[0.55, 0]" />
							<ngt-mesh-standard-material [color]="tree.color" [roughness]="0.85" [flatShading]="true" />
						</ngt-mesh>
					}
				</ngt-group>
			}

			<!-- Striped coastal lighthouse -->
			<ngt-group [position]="lighthousePosition">
				@for (band of lighthouseBands; track $index) {
					<ngt-mesh [position]="[0, band.y, 0]" castShadow receiveShadow>
						<ngt-cylinder-geometry *args="[band.topRadius, band.bottomRadius, band.height, 14]" />
						<ngt-mesh-standard-material [color]="band.color" [roughness]="0.75" />
					</ngt-mesh>
				}

				<!-- Gallery deck -->
				<ngt-mesh [position]="[0, 4.56, 0]" castShadow receiveShadow>
					<ngt-cylinder-geometry *args="[0.54, 0.5, 0.14, 14]" />
					<ngt-mesh-standard-material color="#2f353d" [roughness]="0.6" [metalness]="0.25" />
				</ngt-mesh>

				<!-- Glowing lantern room -->
				<ngt-mesh [position]="[0, 4.92, 0]">
					<ngt-cylinder-geometry *args="[0.33, 0.35, 0.6, 12]" />
					<ngt-mesh-standard-material
						color="#fff4cc"
						emissive="#ffd36b"
						[emissiveIntensity]="2"
						[roughness]="0.2"
					/>
				</ngt-mesh>

				<!-- Lighthouse cap -->
				<ngt-mesh [position]="[0, 5.45, 0]" castShadow>
					<ngt-cone-geometry *args="[0.44, 0.55, 14]" />
					<ngt-mesh-standard-material color="#c93b2b" [roughness]="0.65" />
				</ngt-mesh>
			</ngt-group>

			<!-- Wooden pier (z: 9..16) -->
			<ngt-group>
				<!-- Longitudinal stringers -->
				<ngt-mesh [position]="[-0.55, 0.25, 12.5]" castShadow receiveShadow>
					<ngt-box-geometry *args="[0.12, 0.12, 7.2]" />
					<ngt-mesh-standard-material color="#6e4f35" [roughness]="0.9" />
				</ngt-mesh>
				<ngt-mesh [position]="[0.55, 0.25, 12.5]" castShadow receiveShadow>
					<ngt-box-geometry *args="[0.12, 0.12, 7.2]" />
					<ngt-mesh-standard-material color="#6e4f35" [roughness]="0.9" />
				</ngt-mesh>

				<!-- Transverse deck planks -->
				@for (z of pierPlanks; track $index) {
					<ngt-mesh [position]="[0, 0.34, z]" castShadow receiveShadow>
						<ngt-box-geometry *args="[1.7, 0.08, 0.32]" />
						<ngt-mesh-standard-material color="#8c6745" [roughness]="0.9" />
					</ngt-mesh>
				}

				<!-- Support pilings -->
				@for (piling of pierPilings; track $index) {
					<ngt-mesh [position]="[piling[0], -0.3, piling[1]]" castShadow receiveShadow>
						<ngt-cylinder-geometry *args="[0.1, 0.11, 1.8, 8]" />
						<ngt-mesh-standard-material color="#5c402a" [roughness]="0.95" />
					</ngt-mesh>
				}
			</ngt-group>
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Island {
	protected readonly terrainGeometry = createTerrainGeometry();
	protected readonly roofGeometry = createRoofGeometry();

	protected readonly houses = createHouses();
	protected readonly trees = createTrees(this.houses);
	protected readonly lighthouseBands = LIGHTHOUSE_BANDS;
	protected readonly lighthousePosition: [number, number, number] = [7.5, islandHeight(7.5, -4) - 0.2, -4];
	protected readonly pierPlanks = PIER_PLANKS;
	protected readonly pierPilings = PIER_PILINGS;

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.terrainGeometry.dispose();
			this.roofGeometry.dispose();
		});
	}
}
