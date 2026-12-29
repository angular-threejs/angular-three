import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	computed,
	effect,
	inject,
	input,
	output,
	untracked,
} from '@angular/core';
import { NgtArgs, type NgtThreeEvent, injectStore } from 'angular-three';
import {
	NgtpEffectComposer,
	NgtpEffectGroup,
	NgtpLinocut,
	type NgtpLinocutOptions,
} from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import * as THREE from 'three';
import { createSeededRandom } from '../shared/showcase';

export interface LinocutFocusRequest {
	readonly target: 'sun' | 'lantern';
	readonly seq: number;
}

interface CliffStratumSpec {
	readonly y: number;
	readonly height: number;
	readonly radiusX: number;
	readonly radiusZ: number;
	readonly offsetX: number;
	readonly offsetZ: number;
	readonly color: string;
	readonly seed: number;
}

interface CliffStratumMesh {
	readonly geometry: THREE.BufferGeometry;
	readonly position: [number, number, number];
	readonly color: string;
}

interface WaveRibbonSpec {
	readonly z: number;
	readonly x: number;
	readonly y: number;
	readonly width: number;
	readonly depth: number;
	readonly amplitude: number;
	readonly seed: number;
}

interface WaveRibbonMesh {
	readonly geometry: THREE.BufferGeometry;
	readonly position: [number, number, number];
}

interface SeaStackSpec {
	readonly position: [number, number, number];
	readonly scale: [number, number, number];
	readonly rotation: [number, number, number];
	readonly color: string;
}

const PAPER_BACKDROP = '#e9e4d8';
const LIGHTHOUSE_POSITION: readonly [number, number, number] = [1.15, 2.15, -0.45];
const LANTERN_LOCAL_Y = 3.74;
const LANTERN_WORLD_POSITION: readonly [number, number, number] = [
	LIGHTHOUSE_POSITION[0],
	LIGHTHOUSE_POSITION[1] + LANTERN_LOCAL_Y,
	LIGHTHOUSE_POSITION[2],
];

const CLIFF_STRATA_SPECS: readonly CliffStratumSpec[] = [
	{ y: -0.35, height: 0.42, radiusX: 5.1, radiusZ: 3.4, offsetX: -0.15, offsetZ: 0.25, color: '#3b3f46', seed: 101 },
	{ y: 0.05, height: 0.4, radiusX: 4.55, radiusZ: 3.0, offsetX: -0.1, offsetZ: 0.18, color: '#4d5158', seed: 202 },
	{ y: 0.43, height: 0.38, radiusX: 4.05, radiusZ: 2.65, offsetX: -0.05, offsetZ: 0.08, color: '#63666b', seed: 303 },
	{ y: 0.79, height: 0.38, radiusX: 3.6, radiusZ: 2.35, offsetX: 0.05, offsetZ: -0.02, color: '#7d7e7a', seed: 404 },
	{ y: 1.15, height: 0.36, radiusX: 3.15, radiusZ: 2.05, offsetX: 0.05, offsetZ: -0.08, color: '#9c9a91', seed: 505 },
	{ y: 1.49, height: 0.36, radiusX: 3.0, radiusZ: 1.95, offsetX: 0.0, offsetZ: -0.1, color: '#bdb7a9', seed: 606 },
	{ y: 1.83, height: 0.35, radiusX: 2.68, radiusZ: 1.72, offsetX: 0.02, offsetZ: -0.1, color: '#d8d2c3', seed: 707 },
];

const WAVE_RIBBON_SPECS: readonly WaveRibbonSpec[] = [
	{ x: 0.0, y: -0.16, z: 7.4, width: 25, depth: 1.45, amplitude: 0.52, seed: 11 },
	{ x: -0.8, y: -0.18, z: 5.75, width: 25, depth: 1.4, amplitude: 0.48, seed: 23 },
	{ x: 0.6, y: -0.2, z: 4.15, width: 24, depth: 1.35, amplitude: 0.44, seed: 37 },
	{ x: -1.1, y: -0.22, z: 2.6, width: 24, depth: 1.3, amplitude: 0.38, seed: 53 },
	{ x: 6.4, y: -0.22, z: 0.8, width: 11, depth: 1.3, amplitude: 0.38, seed: 67 },
	{ x: -6.7, y: -0.22, z: 0.9, width: 11, depth: 1.3, amplitude: 0.38, seed: 79 },
	{ x: 6.8, y: -0.24, z: -1.3, width: 12, depth: 1.35, amplitude: 0.34, seed: 97 },
	{ x: -7.0, y: -0.24, z: -1.2, width: 12, depth: 1.35, amplitude: 0.34, seed: 113 },
	{ x: 0.0, y: -0.26, z: -4.2, width: 27, depth: 1.5, amplitude: 0.34, seed: 131 },
];

const SEA_STACKS: readonly SeaStackSpec[] = [
	{ position: [-5.6, 0.35, 2.3], scale: [0.95, 1.35, 0.8], rotation: [0.1, 0.5, -0.08], color: '#4c5057' },
	{ position: [-6.4, 0.1, 1.5], scale: [0.65, 0.72, 0.6], rotation: [-0.08, 1.2, 0.12], color: '#393d44' },
	{ position: [5.7, 0.42, 1.85], scale: [1.05, 1.55, 0.85], rotation: [0.06, -0.7, 0.1], color: '#585c63' },
	{ position: [6.75, 0.12, 2.55], scale: [0.6, 0.78, 0.55], rotation: [0.12, 0.4, -0.14], color: '#3e4249' },
];

const GALLERY_POST_ANGLES = Array.from({ length: 8 }, (_, index) => (index / 8) * Math.PI * 2);
const LANTERN_MULLION_ANGLES = Array.from({ length: 6 }, (_, index) => (index / 6) * Math.PI * 2);

function clamp(min: number, max: number, value: number): number {
	return Math.min(max, Math.max(min, value));
}

function round3(value: number): number {
	return Math.round(value * 1000) / 1000;
}

function createCliffStratumGeometry(spec: CliffStratumSpec): THREE.BufferGeometry {
	const rand = createSeededRandom(spec.seed);
	const points = 26;
	const shape = new THREE.Shape();
	const phaseA = rand() * Math.PI * 2;
	const phaseB = rand() * Math.PI * 2;

	for (let i = 0; i < points; i++) {
		const theta = (i / points) * Math.PI * 2;
		// sculpted coastal headland silhouette with faceted basalt ledges
		const harmonic =
			1 +
			0.14 * Math.cos(theta * 2 + phaseA) +
			0.09 * Math.sin(theta * 3 + phaseB) +
			0.05 * Math.cos(theta * 5) +
			(rand() - 0.5) * 0.08;
		const px = Math.cos(theta) * spec.radiusX * harmonic;
		const py = Math.sin(theta) * spec.radiusZ * harmonic;
		if (i === 0) {
			shape.moveTo(px, py);
		} else {
			shape.lineTo(px, py);
		}
	}
	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: spec.height,
		bevelEnabled: true,
		bevelThickness: 0.04,
		bevelSize: 0.045,
		bevelSegments: 1,
		curveSegments: 1,
	});
	geometry.rotateX(-Math.PI / 2);
	geometry.computeVertexNormals();
	return geometry;
}

function createFlutedTowerGeometry(): THREE.BufferGeometry {
	const geometry = new THREE.CylinderGeometry(0.45, 0.72, 3.25, 48, 12, false);
	const pos = geometry.attributes['position'];
	const fluteCount = 16;

	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const y = pos.getY(i);
		const z = pos.getZ(i);
		const radius = Math.hypot(x, z);
		if (radius < 0.001) continue;

		const angle = Math.atan2(z, x);
		const heightRatio = (y + 1.625) / 3.25;
		// taper flute depth slightly toward top gallery collar
		const fluteDepth = (0.042 - heightRatio * 0.012) * Math.cos(angle * fluteCount);
		const nextRadius = radius + fluteDepth;
		const factor = nextRadius / radius;
		pos.setX(i, x * factor);
		pos.setZ(i, z * factor);
	}

	geometry.translate(0, 1.625, 0);
	geometry.computeVertexNormals();
	return geometry;
}

function createCottageRoofGeometry(): THREE.BufferGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(-0.92, 0);
	shape.lineTo(0.92, 0);
	shape.lineTo(0, 0.72);
	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 1.24,
		bevelEnabled: false,
	});
	geometry.translate(0, 0, -0.62);
	geometry.computeVertexNormals();
	return geometry;
}

function createWaveRibbonGeometry(spec: WaveRibbonSpec): THREE.BufferGeometry {
	const rand = createSeededRandom(spec.seed);
	const phaseA = rand() * Math.PI * 2;
	const phaseB = rand() * Math.PI * 2;
	const geometry = new THREE.PlaneGeometry(spec.width, spec.depth, 56, 8).rotateX(-Math.PI / 2).toNonIndexed();
	const pos = geometry.attributes['position'];

	const troughColor = new THREE.Color('#2f3944');
	const midColor = new THREE.Color('#7c8a96');
	const crestColor = new THREE.Color('#ecefe8');
	const tmp = new THREE.Color();

	for (let i = 0; i < pos.count; i++) {
		const x = pos.getX(i);
		const z = pos.getZ(i);
		// normalized cross-ribbon coordinate from back (-1) to front (+1)
		const u = z / (spec.depth * 0.5);
		// asymmetric wave ridge: gentle back slope, sharp curling front face
		const ridgeProfile = Math.pow(Math.max(0, 1 - Math.abs(u - 0.18) / 1.18), 1.45);
		const swell = 0.65 + 0.35 * Math.sin(x * 0.55 + phaseA) * Math.cos(x * 0.24 + phaseB);
		const curlShift = Math.sin(x * 0.42 + phaseA) * 0.26;
		const edgeFade = clamp(0, 1, 1 - Math.pow(Math.abs(x) / (spec.width * 0.52), 4));
		const height = ridgeProfile * swell * spec.amplitude * edgeFade;

		pos.setY(i, height);
		pos.setZ(i, z + curlShift * ridgeProfile);
	}

	// flat-shaded triangle vertex colors transitioning from shadow troughs to sunlit foam crests
	const colors = new Float32Array(pos.count * 3);
	for (let i = 0; i < pos.count; i += 3) {
		const avgY = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
		const t = clamp(0, 1, avgY / Math.max(spec.amplitude * 0.85, 0.01));
		if (t < 0.55) {
			tmp.lerpColors(troughColor, midColor, t / 0.55);
		} else {
			tmp.lerpColors(midColor, crestColor, (t - 0.55) / 0.45);
		}

		for (let j = 0; j < 3; j++) {
			const idx = (i + j) * 3;
			colors[idx] = tmp.r;
			colors[idx + 1] = tmp.g;
			colors[idx + 2] = tmp.b;
		}
	}

	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

@Component({
	selector: 'app-linocut-scene',
	template: `
		<ngt-color *args="[paperBackdrop]" attach="background" />

		<!-- north-light illumination rig with sweepable raking directional sun -->
		<ngt-hemisphere-light *args="['#dbe6f4', '#1d2229', hemisphereIntensity]" />

		<ngt-directional-light
			castShadow
			color="#fff8ec"
			[position]="sunLightPosition()"
			[intensity]="sunLightIntensity"
			[shadow.mapSize]="[1024, 1024]"
			[shadow.bias]="-0.0006"
			[shadow.normalBias]="0.03"
		>
			<ngt-orthographic-camera *args="[-12, 12, 12, -12, 1, 42]" attach="shadow.camera" />
		</ngt-directional-light>

		<ngt-directional-light color="#a9c2df" [position]="coolFillPosition()" [intensity]="coolFillIntensity" />

		<ngt-group (click)="onPickCenter($event)">
			<!-- enclosing paper sky dome so clicking anywhere on canvas repositions the vortex -->
			<ngt-mesh>
				<ngt-sphere-geometry *args="[58, 24, 16]" />
				<ngt-mesh-basic-material [color]="paperBackdrop" [side]="BackSide" [depthWrite]="false" />
			</ngt-mesh>

			<!-- concentric sculptural woodblock sun disc along sweepable sunAngle arc -->
			<ngt-group [position]="sunDiscPosition()" [rotation.y]="sunDiscRotationY()">
				<ngt-mesh>
					<ngt-ring-geometry *args="[1.72, 2.28, 48]" />
					<ngt-mesh-basic-material color="#d4cdc0" [side]="DoubleSide" />
				</ngt-mesh>
				<ngt-mesh [position.z]="0.02">
					<ngt-ring-geometry *args="[1.48, 1.72, 48]" />
					<ngt-mesh-basic-material color="#232428" [side]="DoubleSide" />
				</ngt-mesh>
				<ngt-mesh [position.z]="0.04">
					<ngt-ring-geometry *args="[1.05, 1.48, 48]" />
					<ngt-mesh-basic-material color="#a0988a" [side]="DoubleSide" />
				</ngt-mesh>
				<ngt-mesh [position.z]="0.06">
					<ngt-ring-geometry *args="[0.9, 1.05, 48]" />
					<ngt-mesh-basic-material color="#1f2024" [side]="DoubleSide" />
				</ngt-mesh>
				<ngt-mesh [position.z]="0.08">
					<ngt-circle-geometry *args="[0.9, 48]" />
					<ngt-mesh-basic-material color="#fffaf0" [side]="DoubleSide" [toneMapped]="false" />
				</ngt-mesh>
			</ngt-group>

			<!-- deep shadowed sea floor -->
			<ngt-mesh [position.y]="-0.28" [rotation.x]="-Math.PI / 2" receiveShadow>
				<ngt-plane-geometry *args="[52, 44]" />
				<ngt-mesh-standard-material color="#28313b" [roughness]="0.92" [metalness]="0.04" />
			</ngt-mesh>

			<!-- layered stylized ocean wave ridges -->
			@for (wave of waveRibbons; track $index) {
				<ngt-mesh [geometry]="wave.geometry" [position]="wave.position" castShadow receiveShadow>
					<ngt-mesh-standard-material vertexColors [roughness]="0.78" [metalness]="0.04" flatShading />
				</ngt-mesh>
			}

			<!-- terraced coastal cliff headland (dark basalt base to pale limestone crown) -->
			@for (tier of cliffStrata; track $index) {
				<ngt-mesh [geometry]="tier.geometry" [position]="tier.position" castShadow receiveShadow>
					<ngt-mesh-standard-material [color]="tier.color" [roughness]="0.9" [metalness]="0.03" flatShading />
				</ngt-mesh>
			}

			<!-- flanking basalt sea stacks -->
			@for (stack of seaStacks; track $index) {
				<ngt-mesh
					[position]="stack.position"
					[scale]="stack.scale"
					[rotation]="stack.rotation"
					castShadow
					receiveShadow
				>
					<ngt-dodecahedron-geometry *args="[0.72, 0]" />
					<ngt-mesh-standard-material [color]="stack.color" [roughness]="0.92" flatShading />
				</ngt-mesh>
			}

			<!-- fluted white lighthouse tower perched on the limestone headland -->
			<ngt-group [position]="lighthousePosition">
				<!-- dark basalt foundation plinth -->
				<ngt-mesh [position.y]="0.12" castShadow receiveShadow>
					<ngt-cylinder-geometry *args="[0.78, 0.88, 0.28, 16]" />
					<ngt-mesh-standard-material color="#3d4047" [roughness]="0.9" flatShading />
				</ngt-mesh>

				<!-- fluted white cylindrical shaft -->
				<ngt-mesh [geometry]="flutedTowerGeometry" [position.y]="0.22" castShadow receiveShadow>
					<ngt-mesh-standard-material color="#ede8dc" [roughness]="0.84" [metalness]="0.02" />
				</ngt-mesh>

				<!-- horizontal masonry stone bands -->
				<ngt-mesh [position.y]="1.35" castShadow receiveShadow>
					<ngt-cylinder-geometry *args="[0.67, 0.69, 0.1, 20]" />
					<ngt-mesh-standard-material color="#c7c0b2" [roughness]="0.88" />
				</ngt-mesh>
				<ngt-mesh [position.y]="2.48" castShadow receiveShadow>
					<ngt-cylinder-geometry *args="[0.56, 0.58, 0.1, 20]" />
					<ngt-mesh-standard-material color="#c7c0b2" [roughness]="0.88" />
				</ngt-mesh>

				<!-- dark iron gallery corbel and deck -->
				<ngt-mesh [position.y]="3.46" castShadow receiveShadow>
					<ngt-cylinder-geometry *args="[0.69, 0.5, 0.18, 20]" />
					<ngt-mesh-standard-material color="#24272c" [roughness]="0.72" [metalness]="0.15" />
				</ngt-mesh>
				<ngt-mesh [position.y]="3.73" [rotation.x]="Math.PI / 2" castShadow>
					<ngt-torus-geometry *args="[0.64, 0.024, 8, 24]" />
					<ngt-mesh-standard-material color="#1f2126" [roughness]="0.7" />
				</ngt-mesh>

				@for (angle of galleryPostAngles; track $index) {
					<ngt-mesh [position]="[Math.cos(angle) * 0.63, 3.64, Math.sin(angle) * 0.63]" castShadow>
						<ngt-cylinder-geometry *args="[0.018, 0.018, 0.2, 6]" />
						<ngt-mesh-standard-material color="#1f2126" [roughness]="0.75" />
					</ngt-mesh>
				}

				<!-- glowing lantern beacon sphere inside dark iron mullion cage -->
				<ngt-mesh [position.y]="lanternLocalY">
					<ngt-sphere-geometry *args="[0.26, 20, 16]" />
					<ngt-mesh-basic-material color="#fff9e2" [toneMapped]="false" />
				</ngt-mesh>

				@for (angle of lanternMullionAngles; track $index) {
					<ngt-mesh [position]="[Math.cos(angle) * 0.34, 3.76, Math.sin(angle) * 0.34]" castShadow>
						<ngt-cylinder-geometry *args="[0.022, 0.022, 0.52, 6]" />
						<ngt-mesh-standard-material color="#1c1e22" [roughness]="0.7" />
					</ngt-mesh>
				}

				<!-- dark lantern cupola dome, conical cap, and finial spire -->
				<ngt-mesh [position.y]="4.06" castShadow>
					<ngt-cylinder-geometry *args="[0.36, 0.41, 0.12, 16]" />
					<ngt-mesh-standard-material color="#1f2126" [roughness]="0.68" />
				</ngt-mesh>
				<ngt-mesh [position.y]="4.3" castShadow>
					<ngt-cone-geometry *args="[0.39, 0.42, 16]" />
					<ngt-mesh-standard-material color="#1a1c21" [roughness]="0.65" />
				</ngt-mesh>
				<ngt-mesh [position.y]="4.6" castShadow>
					<ngt-cylinder-geometry *args="[0.012, 0.024, 0.24, 6]" />
					<ngt-mesh-standard-material color="#1a1c21" [roughness]="0.6" />
				</ngt-mesh>
			</ngt-group>

			<!-- keeper's cottage silhouette on the left headland terrace -->
			<ngt-group [position]="[-1.18, 2.15, 0.12]" [rotation.y]="0.28">
				<ngt-mesh [position.y]="0.08" castShadow receiveShadow>
					<ngt-box-geometry *args="[1.68, 0.18, 1.16]" />
					<ngt-mesh-standard-material color="#55585e" [roughness]="0.92" />
				</ngt-mesh>
				<ngt-mesh [position.y]="0.58" castShadow receiveShadow>
					<ngt-box-geometry *args="[1.56, 0.86, 1.04]" />
					<ngt-mesh-standard-material color="#e2dcd0" [roughness]="0.88" />
				</ngt-mesh>
				<ngt-mesh [geometry]="cottageRoofGeometry" [position.y]="1.0" castShadow receiveShadow>
					<ngt-mesh-standard-material color="#2b2e35" [roughness]="0.82" flatShading />
				</ngt-mesh>
				<!-- chimney -->
				<ngt-mesh [position]="[0.44, 1.48, -0.18]" castShadow receiveShadow>
					<ngt-box-geometry *args="[0.24, 0.56, 0.24]" />
					<ngt-mesh-standard-material color="#c2bbb0" [roughness]="0.9" />
				</ngt-mesh>
				<ngt-mesh [position]="[0.44, 1.78, -0.18]" castShadow>
					<ngt-box-geometry *args="[0.3, 0.06, 0.3]" />
					<ngt-mesh-standard-material color="#26282e" [roughness]="0.8" />
				</ngt-mesh>
				<!-- doorway and warm lit cottage windows -->
				<ngt-mesh [position]="[-0.22, 0.42, 0.53]">
					<ngt-box-geometry *args="[0.28, 0.52, 0.04]" />
					<ngt-mesh-standard-material color="#202227" [roughness]="0.85" />
				</ngt-mesh>
				<ngt-mesh [position]="[0.34, 0.56, 0.53]">
					<ngt-box-geometry *args="[0.24, 0.26, 0.04]" />
					<ngt-mesh-basic-material color="#fff3cc" [toneMapped]="false" />
				</ngt-mesh>
				<ngt-mesh [position]="[0.79, 0.56, 0.0]">
					<ngt-box-geometry *args="[0.04, 0.26, 0.24]" />
					<ngt-mesh-basic-material color="#fff3cc" [toneMapped]="false" />
				</ngt-mesh>
			</ngt-group>
		</ngt-group>

		<ngts-orbit-controls [options]="orbitOptions()" />

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-effect-group [enabled]="enabled()">
				<ngtp-linocut [options]="options()" />
			</ngtp-effect-group>
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtsOrbitControls, NgtpEffectComposer, NgtpEffectGroup, NgtpLinocut],
})
export class LinocutScene {
	enabled = input(true);
	options = input<NgtpLinocutOptions>({});
	sunAngle = input(0.65);
	autoRotate = input(false);
	focusRequest = input<LinocutFocusRequest | null>(null);

	centerPicked = output<[number, number]>();
	focusMissed = output<'sun' | 'lantern'>();

	protected readonly Math = Math;
	protected readonly BackSide = THREE.BackSide;
	protected readonly DoubleSide = THREE.DoubleSide;
	protected readonly paperBackdrop = PAPER_BACKDROP;
	protected readonly composerOptions = { multisampling: 0 };

	protected readonly hemisphereIntensity = 0.24 * Math.PI;
	protected readonly sunLightIntensity = 1.28 * Math.PI;
	protected readonly coolFillIntensity = 0.2 * Math.PI;

	protected readonly lighthousePosition: [number, number, number] = [...LIGHTHOUSE_POSITION];
	protected readonly lanternLocalY = LANTERN_LOCAL_Y;
	protected readonly galleryPostAngles = GALLERY_POST_ANGLES;
	protected readonly lanternMullionAngles = LANTERN_MULLION_ANGLES;
	protected readonly seaStacks = SEA_STACKS;

	protected readonly cliffStrata: readonly CliffStratumMesh[];
	protected readonly waveRibbons: readonly WaveRibbonMesh[];
	protected readonly flutedTowerGeometry: THREE.BufferGeometry;
	protected readonly cottageRoofGeometry: THREE.BufferGeometry;

	protected readonly sunDiscPosition = computed<[number, number, number]>(() => {
		const angle = this.sunAngle();
		return [Math.sin(angle) * 4.8, 2.6 + Math.cos(angle) * 4.6, -11.5];
	});

	protected readonly sunDiscRotationY = computed(() => -this.sunAngle() * 0.22);

	protected readonly sunLightPosition = computed<[number, number, number]>(() => {
		const angle = this.sunAngle();
		return [Math.sin(angle) * 16.5, 3.0 + Math.cos(angle) * 9.6, 6.4 - Math.cos(angle) * 3.8];
	});

	protected readonly coolFillPosition = computed<[number, number, number]>(() => {
		const angle = this.sunAngle();
		return [-Math.sin(angle) * 11, 5.5, 7.5];
	});

	protected readonly orbitOptions = computed(() => ({
		target: [0, 2.75, -0.4] as [number, number, number],
		autoRotate: this.autoRotate(),
		autoRotateSpeed: 0.35,
		enableDamping: this.autoRotate(),
		enablePan: false,
		minDistance: 8,
		maxDistance: 24,
		minPolarAngle: 0.35,
		maxPolarAngle: Math.PI / 2.1,
	}));

	private readonly store = injectStore();
	private readonly disposables: THREE.BufferGeometry[] = [];
	private readonly projectionScratch = new THREE.Vector3();

	constructor() {
		this.cliffStrata = CLIFF_STRATA_SPECS.map((spec) => {
			const geometry = createCliffStratumGeometry(spec);
			this.disposables.push(geometry);
			return {
				geometry,
				position: [spec.offsetX, spec.y, spec.offsetZ],
				color: spec.color,
			};
		});

		this.waveRibbons = WAVE_RIBBON_SPECS.map((spec) => {
			const geometry = createWaveRibbonGeometry(spec);
			this.disposables.push(geometry);
			return {
				geometry,
				position: [spec.x, spec.y, spec.z],
			};
		});

		this.flutedTowerGeometry = createFlutedTowerGeometry();
		this.cottageRoofGeometry = createCottageRoofGeometry();
		this.disposables.push(this.flutedTowerGeometry, this.cottageRoofGeometry);

		inject(DestroyRef).onDestroy(() => {
			for (const geometry of this.disposables) {
				geometry.dispose();
			}
		});

		// invalidate demand-mode frames whenever shader, lighting, or toggle inputs change
		effect(() => {
			this.enabled();
			this.options();
			this.sunAngle();
			this.autoRotate();
			this.store.snapshot.invalidate();
		});

		// project live 3d sun disc or lantern beacon into normalized screen uv when visible in front of camera
		effect(() => {
			const request = this.focusRequest();
			if (!request) return;

			const [wx, wy, wz] = request.target === 'sun' ? untracked(this.sunDiscPosition) : LANTERN_WORLD_POSITION;
			const camera = this.store.snapshot.camera;
			camera.updateMatrixWorld();

			// verify target lies strictly in front of camera before ndc projection
			this.projectionScratch.set(wx, wy, wz).applyMatrix4(camera.matrixWorldInverse);
			if (this.projectionScratch.z >= -camera.near) {
				this.focusMissed.emit(request.target);
				return;
			}

			this.projectionScratch.set(wx, wy, wz).project(camera);
			if (
				Math.abs(this.projectionScratch.x) > 1 ||
				Math.abs(this.projectionScratch.y) > 1 ||
				Math.abs(this.projectionScratch.z) > 1
			) {
				this.focusMissed.emit(request.target);
				return;
			}

			const x = clamp(0, 1, (this.projectionScratch.x + 1) / 2);
			const y = clamp(0, 1, (this.projectionScratch.y + 1) / 2);
			this.centerPicked.emit([round3(x), round3(y)]);
		});
	}

	protected onPickCenter(event: NgtThreeEvent<MouseEvent>) {
		event.stopPropagation();
		if (event.delta > 4) return;
		const x = clamp(0, 1, (event.pointer.x + 1) / 2);
		const y = clamp(0, 1, (event.pointer.y + 1) / 2);
		this.centerPicked.emit([round3(x), round3(y)]);
	}
}
