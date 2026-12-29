import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	ElementRef,
	computed,
	effect,
	inject,
	input,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { NgtArgs, beforeRender, injectStore } from 'angular-three';
import {
	HalftoneShape,
	NgtpAutofocus,
	NgtpDepthPicking,
	NgtpEffectComposer,
	NgtpEffectGroup,
	NgtpHalftone,
	NgtpKuwahara,
	NgtpLensDistortion,
	NgtpLinocut,
	NgtpSharpness,
} from 'angular-three-postprocessing';
import { NgtsGrid } from 'angular-three-soba/abstractions';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import * as THREE from 'three';

export type StylizedMode = 'none' | 'sharpness' | 'halftone' | 'kuwahara' | 'linocut';

export interface DepthPickingTelemetry {
	depth: number | null;
	point: [number, number, number] | null;
	hitpoint: [number, number, number];
	dofTarget: [number, number, number];
	frames: number;
	effectsCreated: number;
}

interface DepthPillar {
	position: [number, number, number];
	args: [number, number, number];
	color: string;
}

const DEPTH_PILLARS: DepthPillar[] = [
	{ position: [-3.4, 0.9, 1.8], args: [1.1, 1.8, 1.1], color: '#f97316' },
	{ position: [3.2, 1.2, 0.8], args: [1.2, 2.4, 1.2], color: '#38bdf8' },
	{ position: [-2.2, 1.6, -2.5], args: [1.3, 3.2, 1.3], color: '#a855f7' },
	{ position: [2.4, 1.0, -3.2], args: [1.2, 2.0, 1.2], color: '#22c55e' },
	{ position: [-4.5, 2.1, -6.5], args: [1.6, 4.2, 1.6], color: '#eab308' },
	{ position: [0.0, 2.4, -7.8], args: [2.0, 4.8, 1.6], color: '#ec4899' },
	{ position: [4.4, 1.8, -6.2], args: [1.5, 3.6, 1.5], color: '#14b8a6' },
	{ position: [-2.0, 2.8, -11.5], args: [2.4, 5.6, 1.8], color: '#6366f1' },
	{ position: [2.6, 2.5, -12.0], args: [2.2, 5.0, 1.8], color: '#f43f5e' },
];

@Component({
	selector: 'app-depth-picking-lab-scene',
	template: `
		<ngt-color *args="['#0d111a']" attach="background" />
		<ngt-fog *args="['#0d111a', 12, 32]" attach="fog" />

		<ngt-ambient-light [intensity]="0.45 * Math.PI" />
		<ngt-directional-light [position]="[6, 10, 7]" [intensity]="0.9 * Math.PI" castShadow />
		<ngt-directional-light [position]="[-6, 4, -4]" [intensity]="0.4 * Math.PI" color="#60a5fa" />

		<ngts-orbit-controls [options]="orbitOptions" />

		<ngt-mesh [rotation.x]="-Math.PI / 2" receiveShadow (click)="onPickSurface()">
			<ngt-plane-geometry *args="[40, 40]" />
			<ngt-mesh-standard-material color="#141a26" [roughness]="0.82" [metalness]="0.12" />
		</ngt-mesh>

		<ngts-grid [options]="gridOptions" />

		<ngt-mesh #hero [position.y]="1.6" castShadow (click)="onPickSurface()">
			<ngt-torus-knot-geometry *args="[0.85, 0.28, 160, 28]" />
			<ngt-mesh-standard-material color="#f8fafc" [roughness]="0.22" [metalness]="0.7" />
		</ngt-mesh>

		<ngt-mesh [position]="[-1.3, 0.65, 2.4]" castShadow (click)="onPickSurface()">
			<ngt-sphere-geometry *args="[0.65, 32, 32]" />
			<ngt-mesh-standard-material color="#fb7185" [roughness]="0.15" [metalness]="0.4" />
		</ngt-mesh>

		@for (pillar of pillars; track pillar.color) {
			<ngt-mesh [position]="pillar.position" castShadow receiveShadow (click)="onPickSurface()">
				<ngt-box-geometry *args="pillar.args" />
				<ngt-mesh-standard-material [color]="pillar.color" [roughness]="0.35" [metalness]="0.2" />
			</ngt-mesh>
		}

		@if (pickedPoint(); as point) {
			<ngt-mesh [position]="point">
				<ngt-sphere-geometry *args="[0.16, 20, 20]" />
				<ngt-mesh-basic-material color="#f472b6" [toneMapped]="false" [depthWrite]="false" />
			</ngt-mesh>
		}

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-depth-picking #picker />

			<ngtp-effect-group [enabled]="autofocusEnabled()">
				<ngtp-autofocus #autofocus [options]="autofocusOptions()" />
			</ngtp-effect-group>

			@if (lensEnabled()) {
				<ngtp-lens-distortion #lensEffect [options]="lensOptions()" />
			}

			@switch (stylizedMode()) {
				@case ('sharpness') {
					<ngtp-sharpness #sharpEffect [options]="sharpnessOptions()" />
				}
				@case ('halftone') {
					<ngtp-halftone #halftoneEffect [options]="halftoneOptions()" />
				}
				@case ('kuwahara') {
					<ngtp-kuwahara #kuwaharaEffect [options]="kuwaharaOptions()" />
				}
				@case ('linocut') {
					<ngtp-linocut #linocutEffect [options]="linocutOptions()" />
				}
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
		NgtpDepthPicking,
		NgtpAutofocus,
		NgtpLensDistortion,
		NgtpSharpness,
		NgtpHalftone,
		NgtpKuwahara,
		NgtpLinocut,
	],
})
export class SceneGraph {
	protected readonly Math = Math;
	protected readonly pillars = DEPTH_PILLARS;
	protected readonly composerOptions = { multisampling: 0 };
	protected readonly orbitOptions = {
		target: [0, 1.5, -2] as [number, number, number],
		enableDamping: true,
	};
	protected readonly gridOptions = {
		position: [0, 0.01, 0] as [number, number, number],
		args: [40, 40] as [number, number],
		cellSize: 1,
		cellColor: '#1e293b',
		sectionSize: 4,
		sectionColor: '#334155',
		fadeDistance: 36,
	};

	stylizedMode = input.required<StylizedMode>();
	spinHero = input.required<boolean>();

	lensEnabled = input.required<boolean>();
	lensDistortion = input.required<number>();
	lensFocal = input.required<number>();
	lensSkew = input.required<number>();

	sharpness = input.required<number>();
	sharpnessRadius = input.required<number>();

	halftoneShape = input.required<HalftoneShape>();
	halftoneRadius = input.required<number>();
	halftoneScatter = input.required<number>();
	halftoneGreyscale = input.required<boolean>();

	kuwaharaRadius = input.required<number>();
	kuwaharaSectors = input.required<number>();

	linocutScale = input.required<number>();
	linocutNoise = input.required<number>();
	linocutRotation = input.required<number>();

	autofocusEnabled = input.required<boolean>();
	autofocusMouse = input.required<boolean>();
	autofocusManual = input.required<boolean>();
	autofocusDebug = input.required<boolean>();
	autofocusSmooth = input.required<number>();
	autofocusBokeh = input.required<number>();

	manualAction = input<{ seq: number; updateTarget: boolean } | null>(null);
	telemetryChange = output<DepthPickingTelemetry>();

	protected pickedPoint = signal<[number, number, number] | null>(null);
	private pickedDepth = signal<number | null>(null);

	private heroRef = viewChild<ElementRef<THREE.Mesh>>('hero');
	private pickerRef = viewChild.required<NgtpDepthPicking>('picker');
	private autofocusRef = viewChild.required<NgtpAutofocus>('autofocus');
	private lensRef = viewChild<NgtpLensDistortion>('lensEffect');
	private sharpRef = viewChild<NgtpSharpness>('sharpEffect');
	private halftoneRef = viewChild<NgtpHalftone>('halftoneEffect');
	private kuwaharaRef = viewChild<NgtpKuwahara>('kuwaharaEffect');
	private linocutRef = viewChild<NgtpLinocut>('linocutEffect');

	protected lensOptions = computed(() => ({
		distortion: [this.lensDistortion(), this.lensDistortion()] as [number, number],
		focalLength: [this.lensFocal(), this.lensFocal()] as [number, number],
		skew: this.lensSkew(),
	}));
	protected sharpnessOptions = computed(() => ({
		sharpness: this.sharpness(),
		radius: this.sharpnessRadius(),
	}));
	protected halftoneOptions = computed(() => ({
		shape: this.halftoneShape(),
		radius: this.halftoneRadius(),
		scatter: this.halftoneScatter(),
		greyscale: this.halftoneGreyscale(),
	}));
	protected kuwaharaOptions = computed(() => ({
		radius: this.kuwaharaRadius(),
		sectorCount: this.kuwaharaSectors(),
	}));
	protected linocutOptions = computed(() => ({
		scale: this.linocutScale(),
		noiseScale: this.linocutNoise(),
		rotation: this.linocutRotation(),
	}));
	protected autofocusOptions = computed(() => ({
		mouse: this.autofocusMouse(),
		manual: this.autofocusManual(),
		debug: this.autofocusDebug() ? 0.14 : undefined,
		smoothTime: this.autofocusSmooth(),
		bokehScale: this.autofocusBokeh(),
		focalLength: 0.04,
	}));

	private store = injectStore();
	private frameCount = 0;
	private effectsCreated = 0;
	private seenEffects = new WeakSet<object>();
	private destroyed = false;
	private lastTelemetryAt = 0;

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.destroyed = true;
		});

		// track newly constructed effect instances to verify zero rebuilds on uniform drags
		effect(() => {
			const instances = [
				this.lensRef()?.effectRef()?.nativeElement,
				this.sharpRef()?.effectRef()?.nativeElement,
				this.halftoneRef()?.effectRef()?.nativeElement,
				this.kuwaharaRef()?.effectRef()?.nativeElement,
				this.linocutRef()?.effectRef()?.nativeElement,
			];
			for (const instance of instances) {
				if (instance && !this.seenEffects.has(instance)) {
					this.seenEffects.add(instance);
					this.effectsCreated++;
				}
			}
		});

		// dispatch manual autofocus update triggers from tweakpane buttons without tracking autofocus options
		effect(() => {
			const action = this.manualAction();
			if (!action) return;
			untracked(() => {
				void this.autofocusRef()
					.update(0, action.updateTarget)
					.then(() => {
						if (!this.destroyed) this.emitTelemetry();
					});
			});
		});

		beforeRender(({ delta }) => {
			if (this.destroyed) return;
			this.frameCount++;

			const hero = this.heroRef()?.nativeElement;
			if (hero && this.spinHero()) {
				const step = Math.min(delta, 0.05);
				hero.rotation.y += step * 0.45;
				hero.rotation.x += step * 0.2;
				this.store.snapshot.invalidate();
			}

			const now = performance.now();
			const isDemand = this.store.snapshot.frameloop === 'demand';
			if (!isDemand && now - this.lastTelemetryAt < 80 && this.frameCount > 2) return;
			this.lastTelemetryAt = now;
			this.emitTelemetry();
		});
	}

	protected async onPickSurface() {
		const { x, y } = this.store.snapshot.pointer;
		const picker = this.pickerRef();
		const [depth, hit] = await Promise.all([picker.readDepth([x, y]), picker.pickWorldPosition(x, y)]);
		if (this.destroyed) return;
		this.pickedDepth.set(depth);
		this.pickedPoint.set(hit ? [hit.x, hit.y, hit.z] : null);
		this.emitTelemetry();
		this.store.snapshot.invalidate();
	}

	private emitTelemetry() {
		const af = this.autofocusRef();
		const target = af.dofEffect().target;
		this.telemetryChange.emit({
			depth: this.pickedDepth(),
			point: this.pickedPoint(),
			hitpoint: [af.hitpoint.x, af.hitpoint.y, af.hitpoint.z],
			dofTarget: target ? [target.x, target.y, target.z] : [0, 0, 0],
			frames: this.frameCount,
			effectsCreated: this.effectsCreated,
		});
	}
}
