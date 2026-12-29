import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, injectStore, NgtArgs, type NgtThreeEvent } from 'angular-three';
import {
	NgtpBloom,
	NgtpEffectComposer,
	NgtpShockWave,
	NgtpVignette,
	type ShockWaveEffectOptions,
} from 'angular-three-postprocessing';
import { NgtsGrid } from 'angular-three-soba/abstractions';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import * as THREE from 'three';
import { createSeededRandom } from '../shared/showcase';

export interface ShockWavePulseTrigger {
	readonly seq: number;
	readonly origin: [number, number, number];
}

interface MonolithSpec {
	readonly x: number;
	readonly z: number;
	readonly width: number;
	readonly height: number;
	readonly rotY: number;
	readonly baseColor: THREE.Color;
}

interface CalibrationRing {
	readonly args: [number, number, number];
	readonly color: THREE.Color;
	readonly opacity: number;
}

const noRaycast: THREE.Mesh['raycast'] = () => undefined;

const AUTO_PULSE_ORIGINS: readonly [number, number, number][] = [
	[0, 0.4, 0],
	[4.2, 0.4, 2.2],
	[-3.8, 0.4, 3.1],
	[0, 0.4, 0],
	[-4.4, 0.4, -2.6],
	[3.4, 0.4, -4.1],
];

const RING_LAYOUTS = [
	{ radius: 2.6, count: 12, minH: 0.7, maxH: 1.4, width: 0.56 },
	{ radius: 4.4, count: 20, minH: 1.0, maxH: 2.05, width: 0.64 },
	{ radius: 6.3, count: 28, minH: 1.25, maxH: 2.7, width: 0.72 },
	{ radius: 8.3, count: 36, minH: 0.85, maxH: 1.95, width: 0.76 },
] as const;

function createMonoliths(): readonly MonolithSpec[] {
	const rand = createSeededRandom(42);
	const monoliths: MonolithSpec[] = [];

	RING_LAYOUTS.forEach((ring, ringIndex) => {
		for (let i = 0; i < ring.count; i++) {
			const angle = (i / ring.count) * Math.PI * 2 + ringIndex * 0.14;
			const radialJitter = (rand() - 0.5) * 0.18;
			const r = ring.radius + radialJitter;
			const x = Math.cos(angle) * r;
			const z = Math.sin(angle) * r;

			// accentuate cardinal pylons on inner architectural rings
			const cardinalDist = Math.abs(Math.sin(angle * 2));
			const isPylon = (ringIndex === 1 || ringIndex === 2) && cardinalDist < 0.18;
			const baseHeight = ring.minH + rand() * (ring.maxH - ring.minH);
			const height = isPylon ? baseHeight * 1.28 : baseHeight;

			const baseColor = new THREE.Color().setHSL(
				0.6 + (rand() - 0.5) * 0.04,
				isPylon ? 0.34 : 0.26 + rand() * 0.1,
				isPylon ? 0.2 : 0.12 + rand() * 0.06,
			);

			monoliths.push({
				x,
				z,
				width: ring.width * (0.9 + rand() * 0.2),
				height,
				rotY: Math.atan2(x, z),
				baseColor,
			});
		}
	});

	return monoliths;
}

function createChamferedMonolithGeometry(): THREE.BufferGeometry {
	const hw = 0.45;
	const c = 0.1;
	const shape = new THREE.Shape();
	shape.moveTo(-hw + c, -hw);
	shape.lineTo(hw - c, -hw);
	shape.lineTo(hw, -hw + c);
	shape.lineTo(hw, hw - c);
	shape.lineTo(hw - c, hw);
	shape.lineTo(-hw + c, hw);
	shape.lineTo(-hw, hw - c);
	shape.lineTo(-hw, -hw + c);
	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.9,
		bevelEnabled: true,
		bevelThickness: 0.05,
		bevelSize: 0.05,
		bevelSegments: 2,
		curveSegments: 1,
	});

	// extrude upward along +y so base rests flush at y = 0 and total height is 1
	geometry.rotateX(-Math.PI / 2);
	geometry.translate(0, 0.05, 0);
	geometry.computeVertexNormals();
	geometry.computeBoundingSphere();
	return geometry;
}

const MONOLITHS = createMonoliths();

const CALIBRATION_RINGS: readonly CalibrationRing[] = [
	{ args: [1.72, 1.78, 96], color: new THREE.Color('#22d3ee').multiplyScalar(1.4), opacity: 0.9 },
	{ args: [5.32, 5.38, 96], color: new THREE.Color('#38bdf8').multiplyScalar(1.25), opacity: 0.75 },
	{ args: [7.28, 7.34, 96], color: new THREE.Color('#22d3ee').multiplyScalar(1.15), opacity: 0.65 },
];

@Component({
	selector: 'app-shockwave-scene',
	template: `
		<ngt-color *args="['#0c1018']" attach="background" />
		<ngt-fog *args="['#0c1018', 16, 36]" attach="fog" />

		<ngt-ambient-light [intensity]="0.32 * Math.PI" color="#8aa4c8" />
		<ngt-hemisphere-light *args="['#38bdf8', '#0c1018', 0.55]" />
		<ngt-directional-light
			[position]="[9, 14, 8]"
			[intensity]="1.15 * Math.PI"
			color="#dbeafe"
			castShadow
			[shadow.mapSize.width]="2048"
			[shadow.mapSize.height]="2048"
			[shadow.camera.left]="-12"
			[shadow.camera.right]="12"
			[shadow.camera.top]="12"
			[shadow.camera.bottom]="-12"
			[shadow.bias]="-0.0004"
		/>
		<ngt-directional-light [position]="[-8, 6, -10]" [intensity]="0.45 * Math.PI" color="#fbbf24" />
		<ngt-point-light [position]="[0, 2.2, 0]" [intensity]="4.5" [distance]="14" [decay]="2" color="#38bdf8" />

		<ngts-orbit-controls [options]="orbitOptions" />

		<!-- plaza floor -->
		<ngt-mesh [rotation.x]="-Math.PI / 2" receiveShadow (click)="onSurfaceClick($event)">
			<ngt-plane-geometry *args="[60, 60]" />
			<ngt-mesh-standard-material color="#0f1522" [roughness]="0.78" [metalness]="0.25" />
		</ngt-mesh>

		<ngts-grid [options]="gridOptions" />

		<!-- concentric calibration rings -->
		@for (ring of calibrationRings; track $index) {
			<ngt-mesh [position.y]="0.015" [rotation.x]="-Math.PI / 2" [raycast]="noRaycast">
				<ngt-ring-geometry *args="ring.args" />
				<ngt-mesh-basic-material
					[color]="ring.color"
					[toneMapped]="false"
					transparent
					[opacity]="ring.opacity"
					[depthWrite]="false"
					[side]="DoubleSide"
				/>
			</ngt-mesh>
		}

		<!-- concentric instanced basalt monoliths -->
		<ngt-instanced-mesh
			#monoliths
			*args="[undefined, undefined, count]"
			[geometry]="monolithGeometry"
			[frustumCulled]="false"
			castShadow
			receiveShadow
			(click)="onSurfaceClick($event)"
		>
			<ngt-mesh-standard-material color="#ffffff" [roughness]="0.42" [metalness]="0.55" />
		</ngt-instanced-mesh>

		<!-- central dais and luminous beacon core -->
		<ngt-mesh [position.y]="0.12" castShadow receiveShadow (click)="onSurfaceClick($event)">
			<ngt-cylinder-geometry *args="[1.2, 1.45, 0.24, 32]" />
			<ngt-mesh-standard-material color="#161e2e" [roughness]="0.38" [metalness]="0.68" />
		</ngt-mesh>

		<ngt-mesh [position.y]="0.25" [rotation.x]="-Math.PI / 2" [raycast]="noRaycast">
			<ngt-ring-geometry *args="[0.62, 0.72, 48]" />
			<ngt-mesh-basic-material [color]="beaconHaloColor" [toneMapped]="false" [side]="DoubleSide" />
		</ngt-mesh>

		<ngt-mesh #beaconCore [position.y]="1.08" (click)="onSurfaceClick($event)">
			<ngt-octahedron-geometry *args="[0.42, 0]" />
			<ngt-mesh-basic-material [color]="beaconCoreColor" [toneMapped]="false" />
		</ngt-mesh>

		<ngt-mesh #beaconHalo [position.y]="1.08" [raycast]="noRaycast">
			<ngt-torus-geometry *args="[0.74, 0.028, 16, 64]" />
			<ngt-mesh-basic-material [color]="beaconHaloColor" [toneMapped]="false" />
		</ngt-mesh>

		<!-- expanding luminous impact ring synced with shockwave -->
		<ngt-mesh #impactRing [position.y]="0.04" [rotation.x]="-Math.PI / 2" [visible]="false" [raycast]="noRaycast">
			<ngt-ring-geometry *args="[0.86, 1.0, 72]" />
			<ngt-mesh-basic-material
				#impactRingMaterial
				[color]="impactRingColor"
				[toneMapped]="false"
				transparent
				[opacity]="0"
				[depthWrite]="false"
				[side]="DoubleSide"
			/>
		</ngt-mesh>

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-shock-wave #shockWave [position]="pulseOrigin()" [options]="options()" />
			<ngtp-bloom [options]="staticBloomOptions">
				<ngt-value [rawValue]="bloomIntensity()" attach="intensity" />
			</ngtp-bloom>
			<ngtp-vignette [options]="staticVignetteOptions" />
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtsGrid, NgtsOrbitControls, NgtpEffectComposer, NgtpShockWave, NgtpBloom, NgtpVignette],
})
export class SceneGraph {
	options = input<Omit<ShockWaveEffectOptions, 'blendFunction'>>({});
	bloomIntensity = input(1.1);
	pulseTrigger = input<ShockWavePulseTrigger | null>(null);
	autoPulse = input(true);
	reducedMotion = input(false);

	protected readonly Math = Math;
	protected readonly DoubleSide = THREE.DoubleSide;
	protected readonly noRaycast = noRaycast;
	protected readonly count = MONOLITHS.length;
	protected readonly calibrationRings = CALIBRATION_RINGS;

	protected readonly monolithGeometry = createChamferedMonolithGeometry();
	protected readonly beaconCoreColor = new THREE.Color('#fbbf24').multiplyScalar(1.85);
	protected readonly beaconHaloColor = new THREE.Color('#22d3ee').multiplyScalar(1.5);
	protected readonly impactRingColor = new THREE.Color('#38bdf8').multiplyScalar(1.9);

	protected readonly orbitOptions = {
		target: [0, 0.8, 0] as [number, number, number],
		enableDamping: true,
		dampingFactor: 0.06,
		maxPolarAngle: Math.PI / 2.18,
		minDistance: 6,
		maxDistance: 26,
	};

	protected readonly gridOptions = {
		position: [0, 0.003, 0] as [number, number, number],
		planeArgs: [48, 48] as [number, number],
		cellSize: 0.75,
		cellColor: '#1b263b',
		sectionSize: 3,
		sectionColor: '#2c3e5e',
		fadeDistance: 32,
		infiniteGrid: true,
		raycast: noRaycast,
	};

	protected readonly composerOptions = { multisampling: 0 };

	// keep bloom and vignette options static so live bloom intensity updates never rebuild FBOs
	protected readonly staticBloomOptions = {
		mipmapBlur: true,
		luminanceThreshold: 0.72,
	};

	protected readonly staticVignetteOptions = {
		offset: 0.3,
		darkness: 0.55,
	};

	protected readonly pulseOrigin = signal<[number, number, number]>([0, 0.4, 0]);

	private readonly store = injectStore();
	private readonly destroyRef = inject(DestroyRef);
	private readonly shockWaveRef = viewChild<NgtpShockWave>('shockWave');
	private readonly monolithsRef = viewChild<ElementRef<THREE.InstancedMesh>>('monoliths');
	private readonly beaconCoreRef = viewChild<ElementRef<THREE.Mesh>>('beaconCore');
	private readonly beaconHaloRef = viewChild<ElementRef<THREE.Mesh>>('beaconHalo');
	private readonly impactRingRef = viewChild<ElementRef<THREE.Mesh>>('impactRing');
	private readonly impactRingMaterialRef = viewChild<ElementRef<THREE.MeshBasicMaterial>>('impactRingMaterial');

	// preallocated scratch objects for zero-allocation per-frame heave updates
	private readonly dummy = new THREE.Object3D();
	private readonly tempColor = new THREE.Color();
	private readonly crestColor = new THREE.Color('#38bdf8');
	private readonly pulseCenter = new THREE.Vector3(0, 0.4, 0);

	private pulseActive = false;
	private pulseTime = 0;
	private pulseElapsed = 0;
	private idleTime = 0;

	constructor() {
		this.destroyRef.onDestroy(() => {
			this.monolithGeometry.dispose();
		});

		// populate initial instanced monolith transforms and colors
		effect(() => {
			const mesh = this.monolithsRef()?.nativeElement;
			if (!mesh) return;
			this.applyRestMonoliths(mesh);
			mesh.computeBoundingSphere();
		});

		// invalidate frame when bloom intensity mutates via ngt-value
		effect(() => {
			this.bloomIntensity();
			this.store.snapshot.invalidate();
		});

		// fire shockwave when parent emits a trigger
		effect(() => {
			const trigger = this.pulseTrigger();
			if (!trigger) return;
			untracked(() => this.fireShockWave(trigger.origin));
		});

		// periodic auto-pulse (automatically suppressed under prefers-reduced-motion)
		effect((onCleanup) => {
			if (!this.autoPulse() || this.reducedMotion()) return;

			let step = 0;
			const launchNext = () => {
				const origin = AUTO_PULSE_ORIGINS[step % AUTO_PULSE_ORIGINS.length];
				step += 1;
				this.fireShockWave(origin);
			};

			const initialTimeout = setTimeout(launchNext, 650);
			const intervalId = setInterval(launchNext, 3200);
			onCleanup(() => {
				clearTimeout(initialTimeout);
				clearInterval(intervalId);
			});
		});

		beforeRender(({ delta }) => {
			const dt = Math.min(delta, 0.05);
			const core = this.beaconCoreRef()?.nativeElement;
			const halo = this.beaconHaloRef()?.nativeElement;

			if (!this.reducedMotion()) {
				this.idleTime += dt;
				if (core) {
					core.rotation.y += dt * 0.7;
					core.rotation.x = Math.sin(this.idleTime * 1.1) * 0.2;
					core.position.y = 1.08 + Math.sin(this.idleTime * 1.8) * 0.05;
				}
				if (halo) {
					halo.rotation.x = Math.PI / 2 + Math.sin(this.idleTime * 0.9) * 0.35;
					halo.rotation.y += dt * 0.45;
				}
			}

			if (!this.pulseActive) return;

			const mesh = this.monolithsRef()?.nativeElement;
			const impactRing = this.impactRingRef()?.nativeElement;
			const impactMat = this.impactRingMaterialRef()?.nativeElement;

			// track uncapped delta * speed matching NgtpEffectComposer -> ShockWaveEffect.update (avoids stale pre-composer radius uniform on repeat pulses)
			const opts = this.options();
			const speed = opts.speed ?? 1.45;
			const maxRadius = opts.maxRadius ?? 1.15;
			const waveSize = opts.waveSize ?? 0.18;
			const amplitude = opts.amplitude ?? 0.055;
			const endRadius = (maxRadius + waveSize) * 2;

			this.pulseElapsed += delta;
			this.pulseTime += delta * speed;
			const shaderRadius = this.pulseTime - waveSize;

			if (shaderRadius >= endRadius) {
				this.pulseActive = false;
				if (mesh) this.applyRestMonoliths(mesh);
				if (impactRing) impactRing.visible = false;
				if (impactMat) impactMat.opacity = 0;
				if (core) core.scale.setScalar(1);
				return;
			}

			const progress = Math.max(0, Math.min(1, (shaderRadius + waveSize) / (endRadius + waveSize)));
			const attack = Math.sin(Math.min(progress * 6, 1) * (Math.PI / 2));
			const decay = (1 - progress) * (1 - progress);
			const envelope = attack * decay;

			const maxWorldRadius = 6 + maxRadius * 5.5;
			const waveFront = progress * maxWorldRadius;
			const bandWidth = Math.max(0.45, 0.65 + waveSize * 4.5);
			const heaveStrength = (0.4 + amplitude * 8.5) * envelope;

			if (mesh) {
				const cx = this.pulseCenter.x;
				const cz = this.pulseCenter.z;

				for (let i = 0; i < MONOLITHS.length; i++) {
					const m = MONOLITHS[i];
					const dist = Math.hypot(m.x - cx, m.z - cz);
					const normalizedDist = (dist - waveFront) / bandWidth;
					const crest = Math.exp(-normalizedDist * normalizedDist);
					const lift = crest * heaveStrength * (0.65 + m.height * 0.25);

					this.dummy.position.set(m.x, lift * 0.55, m.z);
					this.dummy.rotation.set(0, m.rotY, 0);
					this.dummy.scale.set(m.width, m.height + lift * 0.45, m.width);
					this.dummy.updateMatrix();
					mesh.setMatrixAt(i, this.dummy.matrix);

					this.tempColor.copy(m.baseColor).lerp(this.crestColor, Math.min(1, crest * envelope * 1.15));
					mesh.setColorAt(i, this.tempColor);
				}

				mesh.instanceMatrix.needsUpdate = true;
				if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
			}

			if (impactRing && impactMat) {
				impactRing.visible = true;
				impactRing.position.set(this.pulseCenter.x, 0.04, this.pulseCenter.z);
				impactRing.scale.setScalar(Math.max(0.15, waveFront));
				impactMat.opacity = Math.max(0, decay * 0.92);
			}

			if (core) {
				core.scale.setScalar(1 + Math.exp(-this.pulseElapsed * 6) * 0.28);
			}
		});
	}

	protected onSurfaceClick(event: NgtThreeEvent<MouseEvent>) {
		if (event.delta > 4) return;
		event.stopPropagation();
		this.fireShockWave([event.point.x, Math.max(0.15, event.point.y), event.point.z]);
	}

	private applyRestMonoliths(mesh: THREE.InstancedMesh) {
		for (let i = 0; i < MONOLITHS.length; i++) {
			const m = MONOLITHS[i];
			this.dummy.position.set(m.x, 0, m.z);
			this.dummy.rotation.set(0, m.rotY, 0);
			this.dummy.scale.set(m.width, m.height, m.width);
			this.dummy.updateMatrix();
			mesh.setMatrixAt(i, this.dummy.matrix);
			mesh.setColorAt(i, m.baseColor);
		}
		mesh.instanceMatrix.needsUpdate = true;
		if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
	}

	private fireShockWave(origin: [number, number, number]) {
		this.pulseOrigin.set(origin);
		const fx = this.shockWaveRef()?.effectRef()?.nativeElement;
		if (fx) {
			fx.position.set(origin[0], origin[1], origin[2]);
			fx.explode();
			this.store.snapshot.invalidate();
		}

		this.pulseCenter.set(origin[0], origin[1], origin[2]);
		this.pulseTime = 0;
		this.pulseElapsed = 0;
		this.pulseActive = true;
	}
}
