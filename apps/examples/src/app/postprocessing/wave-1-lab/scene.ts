import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { addAfterEffect, beforeRender, injectStore, NgtArgs, NgtThreeEvent } from 'angular-three';
import {
	NgtpBloom,
	NgtpEffectComposer,
	type NgtpEffectComposerMergeMode,
	NgtpEffectGroup,
	NgtpLensFlare,
	NgtpShockWave,
	NgtpVignette,
} from 'angular-three-postprocessing';
import { NgtsGrid } from 'angular-three-soba/abstractions';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { EffectPass } from 'postprocessing';
import * as THREE from 'three';

export interface ComposerTelemetry {
	mergeMode: NgtpEffectComposerMergeMode;
	activeEffectPasses: number;
	totalEffectPasses: number;
	normalPass: 'off' | 'idle' | 'active';
}

const FIELD = 7;
const SPACING = 1.4;
const BLOCK_COLORS = ['#ff5e5b', '#ffd23f', '#3bceac', '#0ead69', '#4d9de0'] as const;
const SUN_POS: [number, number, number] = [0, 3.8, -9];
const DIRECTIONAL_LIGHT_POS: [number, number, number] = [5, 10, 5];
const FLOOR_ROTATION: [number, number, number] = [-Math.PI / 2, 0, 0];
const INITIAL_SHUTTER_POS: [number, number, number] = [-2.8, 3.6, -4.5];
const INITIAL_GLASS_POS: [number, number, number] = [2.8, 3.6, -4.5];
const NO_OCCLUSION_USER_DATA = { lensflare: 'no-occlusion' };

const noRaycast: THREE.Mesh['raycast'] = () => undefined;

interface ArenaBlock {
	id: number;
	position: [number, number, number];
	args: [number, number, number];
	color: string;
}

function createRandom(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function createArenaBlocks(): ArenaBlock[] {
	const rand = createRandom(19);
	const offset = (FIELD - 1) / 2;
	const blocks: ArenaBlock[] = [];
	let id = 0;

	for (let row = 0; row < FIELD; row++) {
		for (let col = 0; col < FIELD; col++) {
			const height = 0.35 + rand() * 1.45;
			const color = BLOCK_COLORS[Math.floor(rand() * BLOCK_COLORS.length)];
			blocks.push({
				id: id++,
				position: [(col - offset) * SPACING, height / 2, (row - offset) * SPACING],
				args: [0.9, height, 0.9],
				color,
			});
		}
	}

	return blocks;
}

const ARENA_BLOCKS = createArenaBlocks();

@Component({
	selector: 'app-wave-1-lab-scene',
	template: `
		<ngt-color *args="['#141720']" attach="background" />

		<ngt-ambient-light [intensity]="0.4 * Math.PI" />
		<ngt-directional-light [position]="directionalLightPos" [intensity]="0.9 * Math.PI" />

		<ngts-orbit-controls [options]="orbitOptions" />

		<ngt-mesh [rotation]="floorRotation" (click)="onSurfaceClick($event)">
			<ngt-plane-geometry *args="[40, 40]" />
			<ngt-mesh-standard-material color="#1b1d24" [roughness]="0.85" [metalness]="0.1" />
		</ngt-mesh>

		<ngts-grid [options]="gridOptions" />

		@for (block of blocks; track block.id) {
			<ngt-mesh [position]="block.position" (click)="onSurfaceClick($event)">
				<ngt-box-geometry *args="block.args" />
				<ngt-mesh-standard-material [color]="block.color" [roughness]="0.5" />
			</ngt-mesh>
		}

		<ngt-mesh [position]="sunPos" [userData]="noOcclusionUserData">
			<ngt-sphere-geometry *args="[0.85, 24, 24]" />
			<ngt-mesh-basic-material color="#fff2cc" [toneMapped]="false" />
		</ngt-mesh>

		<ngt-mesh #shutterMesh [position]="initialShutterPos">
			<ngt-box-geometry *args="[2.2, 7.2, 0.35]" />
			<ngt-mesh-standard-material color="#242938" [roughness]="0.35" [metalness]="0.6" />
		</ngt-mesh>

		<ngt-mesh #glassMesh [position]="initialGlassPos">
			<ngt-box-geometry *args="[2.4, 7.2, 0.25]" />
			<ngt-mesh-physical-material
				color="#a8e6ff"
				[transmission]="0.9"
				[roughness]="0.08"
				[ior]="1.5"
				[thickness]="0.6"
			/>
		</ngt-mesh>

		<ngtp-effect-composer [options]="composerOptions()">
			@if (mountGroups()) {
				<ngtp-effect-group [enabled]="fxGroupEnabled()">
					<ngtp-shock-wave [position]="pulseOrigin()" [options]="shockOptions()" />
					<ngtp-lens-flare [options]="flareOptions()" />
				</ngtp-effect-group>
				<ngtp-effect-group [enabled]="gradeGroupEnabled()">
					<ngtp-bloom [options]="bloomOptions()" />
					<ngtp-vignette [options]="vignetteOptions" />
				</ngtp-effect-group>
			}
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		NgtArgs,
		NgtsGrid,
		NgtsOrbitControls,
		NgtpEffectComposer,
		NgtpEffectGroup,
		NgtpShockWave,
		NgtpLensFlare,
		NgtpBloom,
		NgtpVignette,
	],
})
export class SceneGraph {
	mergeMode = input<NgtpEffectComposerMergeMode>('auto');
	enableNormalPass = input(true);
	mountGroups = input(true);
	fxGroupEnabled = input(true);
	gradeGroupEnabled = input(true);
	speed = input(1.25);
	maxRadius = input(1.0);
	waveSize = input(0.2);
	amplitude = input(0.05);
	autoFire = input(false);
	explodeTrigger = input(0);
	followMouse = input(false);
	smoothTime = input(0.4);
	bloomIntensity = input(0.8);
	orbitOccluders = input(false);
	shutterX = input(-2.8);
	glassX = input(2.8);
	telemetryChange = output<ComposerTelemetry>();

	protected readonly Math = Math;
	protected readonly blocks = ARENA_BLOCKS;
	protected readonly sunPos = SUN_POS;
	protected readonly directionalLightPos = DIRECTIONAL_LIGHT_POS;
	protected readonly floorRotation = FLOOR_ROTATION;
	protected readonly initialShutterPos = INITIAL_SHUTTER_POS;
	protected readonly initialGlassPos = INITIAL_GLASS_POS;
	protected readonly noOcclusionUserData = NO_OCCLUSION_USER_DATA;

	protected readonly orbitOptions = {
		target: [0, 1.2, 0] as [number, number, number],
		maxPolarAngle: Math.PI / 2.2,
		minDistance: 6,
		maxDistance: 24,
	};

	protected readonly gridOptions = {
		position: [0, 0.002, 0] as [number, number, number],
		planeArgs: [40, 40] as [number, number],
		cellSize: 0.35,
		cellColor: '#3a3f4d',
		sectionSize: 1.4,
		sectionColor: '#5b6273',
		fadeDistance: 30,
		infiniteGrid: true,
		raycast: noRaycast,
		userData: NO_OCCLUSION_USER_DATA,
	};

	protected readonly vignetteOptions = {
		darkness: 0.5,
		offset: 0.25,
	};

	protected pulseOrigin = signal<[number, number, number]>([0, 0, 0]);

	protected composerOptions = computed(() => ({
		mergeMode: this.mergeMode(),
		enableNormalPass: this.enableNormalPass(),
	}));

	protected shockOptions = computed(() => ({
		speed: this.speed(),
		maxRadius: this.maxRadius(),
		waveSize: this.waveSize(),
		amplitude: this.amplitude(),
	}));

	protected flareOptions = computed(() => ({
		position: SUN_POS,
		followMouse: this.followMouse(),
		smoothTime: this.smoothTime(),
		glareSize: 0.35,
		starBurst: false,
		haloScale: 0.5,
	}));

	protected bloomOptions = computed(() => ({
		intensity: this.bloomIntensity(),
		luminanceThreshold: 0.8,
		mipmapBlur: true,
	}));

	private store = injectStore();
	private composerRef = viewChild(NgtpEffectComposer);
	private shockWaveRef = viewChild(NgtpShockWave);
	private shutterMeshRef = viewChild<ElementRef<THREE.Mesh>>('shutterMesh');
	private glassMeshRef = viewChild<ElementRef<THREE.Mesh>>('glassMesh');
	private occluderPhase = 0;

	constructor() {
		let lastTelemetry: ComposerTelemetry | null = null;
		const cleanupAfterEffect = addAfterEffect(() => {
			const comp = this.composerRef();
			const composer = comp?.effectComposer();
			if (!comp || !composer) return;

			const effectPasses = composer.passes.filter((pass) => pass instanceof EffectPass);
			const activeEffectPasses = effectPasses.filter((pass) => pass.enabled).length;
			const normalPassInstance = comp.normalPass();
			const normalPass: ComposerTelemetry['normalPass'] = !normalPassInstance
				? 'off'
				: normalPassInstance.enabled
					? 'active'
					: 'idle';
			const mergeMode = comp.mergeMode();

			if (
				!lastTelemetry ||
				lastTelemetry.mergeMode !== mergeMode ||
				lastTelemetry.activeEffectPasses !== activeEffectPasses ||
				lastTelemetry.totalEffectPasses !== effectPasses.length ||
				lastTelemetry.normalPass !== normalPass
			) {
				lastTelemetry = {
					mergeMode,
					activeEffectPasses,
					totalEffectPasses: effectPasses.length,
					normalPass,
				};
				this.telemetryChange.emit(lastTelemetry);
			}
		});
		inject(DestroyRef).onDestroy(cleanupAfterEffect);
		effect(() => {
			const count = this.explodeTrigger();
			if (count === 0) return;
			untracked(() => this.fireShockWave(this.randomEpicenter()));
		});

		effect((onCleanup) => {
			if (!this.autoFire()) return;
			const intervalId = setInterval(() => {
				this.fireShockWave(this.randomEpicenter());
			}, 2500);
			onCleanup(() => clearInterval(intervalId));
		});

		effect(() => {
			const orbit = this.orbitOccluders();
			const sx = this.shutterX();
			const gx = this.glassX();
			if (orbit) return;

			const shutter = this.shutterMeshRef()?.nativeElement;
			const glass = this.glassMeshRef()?.nativeElement;
			if (shutter) shutter.position.x = sx;
			if (glass) glass.position.x = gx;
			this.store.snapshot.invalidate();
		});

		beforeRender(({ delta }) => {
			const shutter = this.shutterMeshRef()?.nativeElement;
			const glass = this.glassMeshRef()?.nativeElement;
			if (!shutter || !glass) return;

			if (this.orbitOccluders()) {
				this.occluderPhase += delta * 0.7;
				const wave = Math.sin(this.occluderPhase);
				const shutterAmt = Math.max(0, wave);
				const glassAmt = Math.max(0, -wave);
				const shutterEase = shutterAmt * shutterAmt * (3 - 2 * shutterAmt);
				const glassEase = glassAmt * glassAmt * (3 - 2 * glassAmt);
				shutter.position.x = -3.4 * (1 - shutterEase);
				glass.position.x = 3.4 * (1 - glassEase);
			} else {
				shutter.position.x = this.shutterX();
				glass.position.x = this.glassX();
			}
		});
	}

	protected onSurfaceClick(event: NgtThreeEvent<MouseEvent>) {
		if (event.delta > 4) return;
		event.stopPropagation();
		this.fireShockWave([event.point.x, event.point.y, event.point.z]);
	}

	private randomEpicenter(): [number, number, number] {
		const extent = ((FIELD - 1) / 2) * SPACING;
		return [(Math.random() * 2 - 1) * extent, 0, (Math.random() * 2 - 1) * extent];
	}

	private fireShockWave(pos: [number, number, number]) {
		this.pulseOrigin.set(pos);
		const fx = this.shockWaveRef()?.effectRef()?.nativeElement;
		if (fx) {
			fx.position.set(pos[0], pos[1], pos[2]);
			fx.explode();
			this.store.snapshot.invalidate();
		}
	}
}
