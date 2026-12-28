import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	DOCUMENT,
	effect,
	ElementRef,
	inject,
	Injectable,
	signal,
	untracked,
	viewChild,
	viewChildren,
} from '@angular/core';
import {
	beforeRender,
	extend,
	getInstanceState,
	injectStore,
	NgtArgs,
	NgtComputeFunction,
	NgtParent,
	NgtPortal,
	NgtPortalState,
	NgtState,
	SignalState,
} from 'angular-three';
import * as THREE from 'three';
import {
	BoxGeometry,
	Color,
	CylinderGeometry,
	DirectionalLight,
	Fog,
	GridHelper,
	Group,
	HemisphereLight,
	IcosahedronGeometry,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	OctahedronGeometry,
	PlaneGeometry,
	PointLight,
	RingGeometry,
	TorusGeometry,
} from 'three';
import { OrbitControls } from 'three-stdlib';

extend({
	BoxGeometry,
	Color,
	CylinderGeometry,
	DirectionalLight,
	Fog,
	GridHelper,
	Group,
	HemisphereLight,
	IcosahedronGeometry,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	OctahedronGeometry,
	OrbitControls,
	PlaneGeometry,
	PointLight,
	RingGeometry,
	TorusGeometry,
});

export type RigTarget = 'alpha' | 'beta' | 'gamma' | 'detached';
export type LatticePreset = 'torus-knot' | 'icosahedron' | 'octahedron';
export type PortalTargetMode = 'monitor' | 'scene' | 'alpha';
export type BladeCount = 3 | 5 | 8;

export interface PortalSatellite {
	id: number;
	label: string;
	phaseOffset: number;
}

export interface KineticBayTelemetry {
	moduleAChain: string;
	moduleAUuid: string;
	moduleAMounted: boolean;
	moduleAStatus: 'PASS' | 'DETACHED';
	moduleABlades: BladeCount;
	moduleBChain: string;
	moduleBUuid: string;
	moduleBPresetLabel: string;
	moduleBStatus: 'PASS' | 'DETACHED';
	pedestalParentOk: boolean;
	orphanCount: number;
	orphanStatus: 'PASS' | 'LEAK';
	verifiedRetiredCount: number;
	rootSceneStoreOk: boolean;
	alphaRigStoreOk: boolean;
	monitorSceneOwnership: 'PORTAL' | 'RESTORED' | 'UNPREPARED';
	probeStoreOk: boolean;
	probeParentName: string;
	satelliteCount: number;
	satellitesAllOnPortalStore: boolean;
	lateBeaconStatus: 'OFF' | 'PASS' | 'HIJACKED';
	lateBeaconParent: string;
	rootHits: number;
	portalHits: number;
	lastPicked: string;
	hoveredName: string | null;
}

const INITIAL_TELEMETRY: KineticBayTelemetry = {
	moduleAChain: 'initializing',
	moduleAUuid: '------',
	moduleAMounted: false,
	moduleAStatus: 'DETACHED',
	moduleABlades: 5,
	moduleBChain: 'initializing',
	moduleBUuid: '------',
	moduleBPresetLabel: 'TorusKnot',
	moduleBStatus: 'DETACHED',
	pedestalParentOk: true,
	orphanCount: 0,
	orphanStatus: 'PASS',
	verifiedRetiredCount: 0,
	rootSceneStoreOk: true,
	alphaRigStoreOk: true,
	monitorSceneOwnership: 'UNPREPARED',
	probeStoreOk: true,
	probeParentName: 'initializing',
	satelliteCount: 2,
	satellitesAllOnPortalStore: true,
	lateBeaconStatus: 'OFF',
	lateBeaconParent: 'unmounted',
	rootHits: 0,
	portalHits: 0,
	lastPicked: 'none',
	hoveredName: null,
};

function prefersReducedMotion(): boolean {
	return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

@Injectable()
export class KineticBayState {
	private nextSatelliteId = 3;

	readonly motionPaused = signal(prefersReducedMotion());

	readonly moduleATarget = signal<RigTarget>('alpha');
	readonly moduleAVisible = signal(true);
	readonly turbineBlades = signal<BladeCount>(5);

	readonly moduleBTarget = signal<RigTarget>('beta');
	readonly latticePreset = signal<LatticePreset>('torus-knot');
	readonly pedestalExtended = signal(false);

	readonly portalTargetMode = signal<PortalTargetMode>('monitor');
	readonly showLateBeacon = signal(false);
	readonly satellites = signal<PortalSatellite[]>([
		{ id: 1, label: 'SAT-01', phaseOffset: 0 },
		{ id: 2, label: 'SAT-02', phaseOffset: Math.PI },
	]);

	readonly portalStore = signal<SignalState<NgtState> | null>(null);

	readonly rootHits = signal(0);
	readonly portalHits = signal(0);
	readonly lastPicked = signal('none');
	readonly hoveredName = signal<string | null>(null);

	readonly telemetry = signal<KineticBayTelemetry>(INITIAL_TELEMETRY);

	toggleMotion(): void {
		this.motionPaused.update((paused) => !paused);
	}

	toggleModuleAVisible(): void {
		this.moduleAVisible.update((visible) => !visible);
	}

	togglePedestalProfile(): void {
		this.pedestalExtended.update((extended) => !extended);
	}

	toggleLateBeacon(): void {
		this.showLateBeacon.update((show) => !show);
	}

	prependSatellite(): void {
		const id = this.nextSatelliteId++;
		const padded = String(id).padStart(2, '0');
		const next: PortalSatellite = {
			id,
			label: `SAT-${padded}`,
			phaseOffset: (id * 1.37) % (Math.PI * 2),
		};
		this.satellites.update((list) => [next, ...list]);
	}

	recordPick(name: string, layer: 'root' | 'portal'): void {
		if (layer === 'root') {
			this.rootHits.update((count) => count + 1);
		} else {
			this.portalHits.update((count) => count + 1);
		}
		this.lastPicked.set(`${name} (${layer})`);
	}
}

@Component({
	selector: 'app-portal-store-probe',
	template: '',
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PortalStoreProbe {
	constructor() {
		const portalStore = injectStore();
		const state = inject(KineticBayState);
		state.portalStore.set(portalStore);

		inject(DestroyRef).onDestroy(() => {
			if (state.portalStore() === portalStore) {
				state.portalStore.set(null);
			}
		});
	}
}

interface TurbineBuild {
	group: THREE.Group;
	bladeMaterial: THREE.MeshStandardMaterial;
	disposables: Array<{ dispose(): void }>;
}

function buildTurbineAssembly(blades: BladeCount): TurbineBuild {
	const group = new THREE.Group();
	group.name = `turbine-stage-${blades}`;

	const hubGeo = new THREE.CylinderGeometry(0.18, 0.22, 0.36, 24);
	const hubMat = new THREE.MeshStandardMaterial({
		color: '#cbd5e1',
		emissive: '#0891b2',
		emissiveIntensity: 0.25,
		metalness: 0.82,
		roughness: 0.22,
	});
	const hub = new THREE.Mesh(hubGeo, hubMat);
	hub.name = `turbine-hub-${blades}`;
	hub.castShadow = true;
	group.add(hub);

	const shroudGeo = new THREE.TorusGeometry(0.54, 0.045, 14, 40);
	const shroudMat = new THREE.MeshStandardMaterial({
		color: '#1e293b',
		emissive: '#06b6d4',
		emissiveIntensity: 0.35,
		metalness: 0.85,
		roughness: 0.24,
	});
	const shroud = new THREE.Mesh(shroudGeo, shroudMat);
	shroud.rotation.x = Math.PI / 2;
	shroud.castShadow = true;
	group.add(shroud);

	const bladeGeo = new THREE.BoxGeometry(0.36, 0.045, 0.13);
	const bladeMaterial = new THREE.MeshStandardMaterial({
		color: '#38bdf8',
		emissive: '#0284c7',
		emissiveIntensity: 0.55,
		metalness: 0.55,
		roughness: 0.22,
	});

	for (let i = 0; i < blades; i++) {
		const angle = (i / blades) * Math.PI * 2;
		const pivot = new THREE.Group();
		pivot.rotation.y = angle;

		const blade = new THREE.Mesh(bladeGeo, bladeMaterial);
		blade.position.x = 0.32;
		blade.rotation.x = 0.42;
		blade.castShadow = true;
		pivot.add(blade);
		group.add(pivot);
	}

	return {
		group,
		bladeMaterial,
		disposables: [hubGeo, hubMat, shroudGeo, shroudMat, bladeGeo, bladeMaterial],
	};
}

function buildParentChain(obj: THREE.Object3D | null | undefined): string {
	if (!obj) return 'detached';
	const parts: string[] = [];
	let current: THREE.Object3D | null = obj;
	while (current) {
		if (current.name) {
			parts.push(current.name);
		} else if ((current as THREE.Scene).isScene) {
			parts.push('Scene');
		} else {
			parts.push(current.type);
		}
		current = current.parent;
	}
	return parts.join(' -> ');
}

function formatPresetLabel(preset: LatticePreset): string {
	switch (preset) {
		case 'torus-knot':
			return 'TorusKnot';
		case 'icosahedron':
			return 'Icosahedron';
		case 'octahedron':
			return 'Octahedron';
	}
}

function telemetryEqual(a: KineticBayTelemetry, b: KineticBayTelemetry): boolean {
	return (
		a.moduleAChain === b.moduleAChain &&
		a.moduleAUuid === b.moduleAUuid &&
		a.moduleAMounted === b.moduleAMounted &&
		a.moduleAStatus === b.moduleAStatus &&
		a.moduleABlades === b.moduleABlades &&
		a.moduleBChain === b.moduleBChain &&
		a.moduleBUuid === b.moduleBUuid &&
		a.moduleBPresetLabel === b.moduleBPresetLabel &&
		a.moduleBStatus === b.moduleBStatus &&
		a.pedestalParentOk === b.pedestalParentOk &&
		a.orphanCount === b.orphanCount &&
		a.orphanStatus === b.orphanStatus &&
		a.verifiedRetiredCount === b.verifiedRetiredCount &&
		a.rootSceneStoreOk === b.rootSceneStoreOk &&
		a.alphaRigStoreOk === b.alphaRigStoreOk &&
		a.monitorSceneOwnership === b.monitorSceneOwnership &&
		a.probeStoreOk === b.probeStoreOk &&
		a.probeParentName === b.probeParentName &&
		a.satelliteCount === b.satelliteCount &&
		a.satellitesAllOnPortalStore === b.satellitesAllOnPortalStore &&
		a.lateBeaconStatus === b.lateBeaconStatus &&
		a.lateBeaconParent === b.lateBeaconParent &&
		a.rootHits === b.rootHits &&
		a.portalHits === b.portalHits &&
		a.lastPicked === b.lastPicked &&
		a.hoveredName === b.hoveredName
	);
}

@Component({
	selector: 'app-kinetic-bay-scene',
	template: `
		<ngt-color *args="['#060b16']" attach="background" />
		<ngt-fog *args="['#060b16', 16, 36]" attach="fog" />

		<!-- studio lighting -->
		<ngt-hemisphere-light *args="['#93c5fd', '#0b1220', 0.85]" />
		<ngt-directional-light [position]="[6, 11, 7]" [intensity]="2.2" color="#e0f2fe" castShadow />
		<ngt-directional-light [position]="[-7, 6, -6]" [intensity]="1.35" color="#38bdf8" />
		<ngt-point-light [position]="[0, 4.4, 2.8]" [intensity]="7.5" [distance]="16" color="#f59e0b" />

		<!-- orbit controls dogfooding *args -->
		<ngt-orbit-controls
			#orbitControls
			*args="[camera(), glDomElement()]"
			enableDamping
			[dampingFactor]="0.06"
			[minDistance]="5"
			[maxDistance]="24"
			[maxPolarAngle]="1.52"
			[target]="[0, 1.75, -0.8]"
		/>

		<!-- decorative bay platform and calibration grid (no pointer handlers) -->
		<ngt-mesh [position]="[0, -0.08, -0.6]" receiveShadow>
			<ngt-cylinder-geometry *args="[7.4, 7.8, 0.16, 64]" />
			<ngt-mesh-standard-material color="#0c1628" [metalness]="0.68" [roughness]="0.42" />
		</ngt-mesh>

		<ngt-mesh [position]="[0, 0.01, -0.6]" [rotation.x]="-Math.PI / 2">
			<ngt-ring-geometry *args="[7.06, 7.34, 64]" />
			<ngt-mesh-standard-material color="#1e3a5f" emissive="#0ea5e9" [emissiveIntensity]="0.45" />
		</ngt-mesh>

		<ngt-grid-helper *args="[20, 20, '#1e3a5f', '#0f1d33']" [position.y]="0.006" />

		<!-- static docking stanchions and floor pads -->
		<!-- alpha pedestal -->
		<ngt-group [position.x]="-3.4">
			<ngt-mesh [position.y]="0.05" receiveShadow>
				<ngt-cylinder-geometry *args="[1.15, 1.32, 0.1, 36]" />
				<ngt-mesh-standard-material color="#111c33" [metalness]="0.75" [roughness]="0.35" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.11" [rotation.x]="-Math.PI / 2">
				<ngt-ring-geometry *args="[0.96, 1.08, 36]" />
				<ngt-mesh-standard-material color="#22d3ee" emissive="#06b6d4" [emissiveIntensity]="0.85" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.52" castShadow>
				<ngt-cylinder-geometry *args="[0.16, 0.24, 0.84, 24]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.8" [roughness]="0.3" />
			</ngt-mesh>
		</ngt-group>

		<!-- beta overhead gantry -->
		<ngt-group [position.z]="-1.6">
			<ngt-mesh [position.y]="0.05" receiveShadow>
				<ngt-cylinder-geometry *args="[1.12, 1.28, 0.1, 36]" />
				<ngt-mesh-standard-material color="#111c33" [metalness]="0.75" [roughness]="0.35" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.11" [rotation.x]="-Math.PI / 2">
				<ngt-ring-geometry *args="[0.94, 1.05, 36]" />
				<ngt-mesh-standard-material color="#fbbf24" emissive="#d97706" [emissiveIntensity]="0.85" />
			</ngt-mesh>
			<ngt-mesh [position]="[-1.25, 1.95, 0]" castShadow>
				<ngt-box-geometry *args="[0.14, 3.8, 0.16]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.78" [roughness]="0.32" />
			</ngt-mesh>
			<ngt-mesh [position]="[1.25, 1.95, 0]" castShadow>
				<ngt-box-geometry *args="[0.14, 3.8, 0.16]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.78" [roughness]="0.32" />
			</ngt-mesh>
			<ngt-mesh [position.y]="3.82" castShadow>
				<ngt-box-geometry *args="[2.72, 0.16, 0.2]" />
				<ngt-mesh-standard-material color="#334155" [metalness]="0.82" [roughness]="0.28" />
			</ngt-mesh>
		</ngt-group>

		<!-- gamma floor base -->
		<ngt-group [position.x]="3.4">
			<ngt-mesh [position.y]="0.05" receiveShadow>
				<ngt-cylinder-geometry *args="[1.15, 1.32, 0.1, 36]" />
				<ngt-mesh-standard-material color="#111c33" [metalness]="0.75" [roughness]="0.35" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.11" [rotation.x]="-Math.PI / 2">
				<ngt-ring-geometry *args="[0.96, 1.08, 36]" />
				<ngt-mesh-standard-material color="#34d399" emissive="#059669" [emissiveIntensity]="0.85" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.58" castShadow>
				<ngt-cylinder-geometry *args="[0.28, 0.42, 0.96, 28]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.8" [roughness]="0.3" />
			</ngt-mesh>
		</ngt-group>

		<!-- station 1: alpha gimbal -->
		<ngt-group #alphaRig name="alpha-gimbal" [position]="[-3.4, 1.9, 0]">
			<ngt-mesh castShadow>
				<ngt-torus-geometry *args="[0.92, 0.055, 16, 48]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.85" [roughness]="0.24" />
			</ngt-mesh>
			<ngt-mesh [rotation.y]="Math.PI / 2" castShadow>
				<ngt-torus-geometry *args="[0.74, 0.04, 14, 40]" />
				<ngt-mesh-standard-material color="#334155" [metalness]="0.82" [roughness]="0.28" />
			</ngt-mesh>
			<ngt-mesh castShadow>
				<ngt-cylinder-geometry *args="[0.32, 0.36, 0.14, 24]" />
				<ngt-mesh-standard-material
					color="#0891b2"
					emissive="#06b6d4"
					[emissiveIntensity]="0.9"
					[metalness]="0.5"
					[roughness]="0.25"
				/>
			</ngt-mesh>

			<!-- late root beacon mounted directly inside alpha-gimbal in root template -->
			@if (state.showLateBeacon()) {
				<ngt-mesh
					#lateBeacon
					name="alpha-late-beacon"
					[position]="[0, -1.08, 0.46]"
					castShadow
					(pointerover)="$event.stopPropagation(); onHover('alpha-late-beacon', 'root', true)"
					(pointerout)="$event.stopPropagation(); onHover('alpha-late-beacon', 'root', false)"
					(click)="$event.stopPropagation(); onPick('alpha-late-beacon', 'root')"
				>
					<ngt-octahedron-geometry *args="[0.26, 0]" />
					<ngt-mesh-standard-material
						color="#38bdf8"
						emissive="#0ea5e9"
						[emissiveIntensity]="state.hoveredName() === 'alpha-late-beacon' ? 1.8 : 0.9"
						[metalness]="0.45"
						[roughness]="0.2"
					/>
				</ngt-mesh>
			}
		</ngt-group>

		<!-- station 2: beta pendulum -->
		<ngt-group #betaRig name="beta-pendulum" [position]="[0, 2.5, -1.6]">
			<ngt-mesh [position.y]="0.56" castShadow>
				<ngt-box-geometry *args="[0.14, 1.05, 0.14]" />
				<ngt-mesh-standard-material color="#334155" [metalness]="0.82" [roughness]="0.26" />
			</ngt-mesh>
			<ngt-mesh [rotation.x]="Math.PI / 2" castShadow>
				<ngt-torus-geometry *args="[0.48, 0.06, 14, 32]" />
				<ngt-mesh-standard-material
					color="#d97706"
					emissive="#f59e0b"
					[emissiveIntensity]="0.85"
					[metalness]="0.55"
					[roughness]="0.24"
				/>
			</ngt-mesh>
			<ngt-mesh castShadow>
				<ngt-cylinder-geometry *args="[0.28, 0.28, 0.14, 24]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.8" [roughness]="0.3" />
			</ngt-mesh>
		</ngt-group>

		<!-- station 3: gamma turntable -->
		<ngt-group #gammaRig name="gamma-turntable" [position]="[3.4, 1.2, 0]">
			<ngt-mesh castShadow receiveShadow>
				<ngt-cylinder-geometry *args="[0.94, 1.04, 0.18, 36]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.82" [roughness]="0.28" />
			</ngt-mesh>
			<ngt-mesh [position.y]="0.1" [rotation.x]="Math.PI / 2">
				<ngt-torus-geometry *args="[0.84, 0.04, 14, 48]" />
				<ngt-mesh-standard-material
					color="#10b981"
					emissive="#059669"
					[emissiveIntensity]="0.9"
					[metalness]="0.45"
					[roughness]="0.25"
				/>
			</ngt-mesh>
			<ngt-mesh [position]="[0.72, 0.12, 0]">
				<ngt-box-geometry *args="[0.2, 0.05, 0.06]" />
				<ngt-mesh-standard-material color="#34d399" emissive="#10b981" [emissiveIntensity]="0.7" />
			</ngt-mesh>
			<ngt-mesh [position]="[-0.72, 0.12, 0]">
				<ngt-box-geometry *args="[0.2, 0.05, 0.06]" />
				<ngt-mesh-standard-material color="#34d399" emissive="#10b981" [emissiveIntensity]="0.7" />
			</ngt-mesh>
		</ngt-group>

		<!-- grandchild *args pedestal demonstrating non-stealing *parent -->
		<ngt-mesh #gammaPedestal *parent="gammaTarget()" name="gamma-pedestal" [position.y]="0.2" castShadow>
			<ngt-cylinder-geometry *args="pedestalArgs()" />
			<ngt-mesh-standard-material color="#0f766e" [metalness]="0.72" [roughness]="0.28" />
		</ngt-mesh>

		<!-- fix 1a: *parent wrapping *args with inner @if -->
		<ng-container *parent="moduleAParent()">
			@if (state.moduleAVisible()) {
				<ngt-primitive *args="[turbineAssembly()]" [position.y]="0.55">
					<ngt-mesh
						name="turbine-core-collider"
						(pointerover)="$event.stopPropagation(); onHover('turbine-core', 'root', true)"
						(pointerout)="$event.stopPropagation(); onHover('turbine-core', 'root', false)"
						(click)="$event.stopPropagation(); onPick('turbine-core', 'root')"
					>
						<ngt-cylinder-geometry *args="[0.58, 0.58, 0.38, 24]" />
						<ngt-mesh-basic-material transparent [opacity]="0" [depthWrite]="false" />
					</ngt-mesh>
				</ngt-primitive>
			}
		</ng-container>

		<!-- fix 1b: *args wrapping *parent with constructor geometry/material args -->
		<ng-container *args="[latticeGeometry(), latticeMaterial]">
			<ngt-mesh
				#latticeMesh
				*parent="moduleBParent()"
				name="calibration-lattice"
				[position.y]="-0.55"
				castShadow
				(pointerover)="$event.stopPropagation(); onHover('calibration-lattice', 'root', true)"
				(pointerout)="$event.stopPropagation(); onHover('calibration-lattice', 'root', false)"
				(click)="$event.stopPropagation(); onPick('calibration-lattice', 'root')"
			/>
		</ng-container>

		<!-- in-bay 3d holographic inspection monitor -->
		<ngt-group [position]="[0, 2.2, -3.6]" [rotation.x]="0.08">
			<!-- monitor frame and stanchions -->
			<ngt-mesh [position.z]="-0.09" castShadow>
				<ngt-box-geometry *args="[3.34, 3.34, 0.14]" />
				<ngt-mesh-standard-material color="#0f172a" [metalness]="0.82" [roughness]="0.32" />
			</ngt-mesh>
			<ngt-mesh [position]="[0, 1.69, -0.02]">
				<ngt-box-geometry *args="[3.34, 0.06, 0.08]" />
				<ngt-mesh-standard-material color="#38bdf8" emissive="#0284c7" [emissiveIntensity]="0.9" />
			</ngt-mesh>
			<ngt-mesh [position]="[0, -1.69, -0.02]">
				<ngt-box-geometry *args="[3.34, 0.06, 0.08]" />
				<ngt-mesh-standard-material color="#818cf8" emissive="#4f46e5" [emissiveIntensity]="0.9" />
			</ngt-mesh>
			<ngt-mesh [position]="[-1.1, -1.95, -0.08]" castShadow>
				<ngt-box-geometry *args="[0.16, 0.65, 0.16]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.8" [roughness]="0.3" />
			</ngt-mesh>
			<ngt-mesh [position]="[1.1, -1.95, -0.08]" castShadow>
				<ngt-box-geometry *args="[0.16, 0.65, 0.16]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.8" [roughness]="0.3" />
			</ngt-mesh>

			<!-- fbo monitor screen displaying monitorRenderTarget.texture -->
			<ngt-mesh #monitorScreen name="holo-monitor-screen">
				<ngt-plane-geometry *args="[3.0, 3.0]" />
				<ngt-mesh-basic-material [map]="monitorRenderTarget.texture" [toneMapped]="false" />
			</ngt-mesh>
		</ngt-group>

		<!-- fix 2: ngt-portal container store ownership + top-level @for satellites -->
		<ngt-portal [container]="activePortalContainer()" [state]="portalState()">
			<ng-template portalContent>
				<app-portal-store-probe />

				<ngt-group #portalProbe name="portal-scanner-probe" [position]="probePosition()">
					<ngt-mesh
						name="scanner-probe-core"
						(pointerover)="$event.stopPropagation(); onHover('scanner-probe', 'portal', true)"
						(pointerout)="$event.stopPropagation(); onHover('scanner-probe', 'portal', false)"
						(click)="$event.stopPropagation(); onPick('scanner-probe', 'portal')"
					>
						<ngt-icosahedron-geometry *args="[0.42, 0]" />
						<ngt-mesh-standard-material
							color="#a78bfa"
							emissive="#7c3aed"
							[emissiveIntensity]="state.hoveredName() === 'scanner-probe' ? 1.8 : 0.75"
							[metalness]="0.52"
							[roughness]="0.22"
						/>
					</ngt-mesh>

					<ngt-mesh [rotation.x]="Math.PI / 2">
						<ngt-torus-geometry *args="[0.64, 0.032, 12, 40]" />
						<ngt-mesh-standard-material
							color="#c4b5fd"
							emissive="#8b5cf6"
							[emissiveIntensity]="0.9"
							[metalness]="0.45"
							[roughness]="0.25"
						/>
					</ngt-mesh>

					<ngt-mesh [rotation]="[0, Math.PI / 3, Math.PI / 4]">
						<ngt-torus-geometry *args="[0.52, 0.022, 10, 32]" />
						<ngt-mesh-standard-material
							color="#38bdf8"
							emissive="#0284c7"
							[emissiveIntensity]="0.8"
							[metalness]="0.45"
							[roughness]="0.25"
						/>
					</ngt-mesh>
				</ngt-group>

				@for (sat of state.satellites(); track sat.id) {
					<ngt-mesh
						#satelliteMesh
						*args="[satelliteGeo, satelliteMat]"
						[name]="sat.label"
						[position]="satelliteInitialPosition($index, state.satellites().length)"
						(pointerover)="$event.stopPropagation(); onHover(sat.label, 'portal', true)"
						(pointerout)="$event.stopPropagation(); onHover(sat.label, 'portal', false)"
						(click)="$event.stopPropagation(); onPick(sat.label, 'portal')"
					/>
				}
			</ng-template>
		</ngt-portal>
	`,
	imports: [NgtArgs, NgtParent, NgtPortal, PortalStoreProbe],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KineticBayScene {
	protected readonly Math = Math;
	protected readonly state = inject(KineticBayState);

	private readonly store = injectStore();
	private readonly document = inject(DOCUMENT);

	private readonly orbitControlsRef = viewChild<ElementRef<OrbitControls>>('orbitControls');
	private readonly alphaRigRef = viewChild<ElementRef<THREE.Group>>('alphaRig');
	private readonly betaRigRef = viewChild<ElementRef<THREE.Group>>('betaRig');
	private readonly gammaRigRef = viewChild<ElementRef<THREE.Group>>('gammaRig');
	private readonly monitorScreenRef = viewChild<ElementRef<THREE.Mesh>>('monitorScreen');
	private readonly portalProbeRef = viewChild<ElementRef<THREE.Group>>('portalProbe');
	private readonly lateBeaconRef = viewChild<ElementRef<THREE.Mesh>>('lateBeacon');
	private readonly latticeMeshRef = viewChild<ElementRef<THREE.Mesh>>('latticeMesh');
	private readonly gammaPedestalRef = viewChild<ElementRef<THREE.Mesh>>('gammaPedestal');
	private readonly satelliteMeshRefs = viewChildren<ElementRef<THREE.Mesh>>('satelliteMesh');

	protected readonly camera = computed(() => this.store.camera());
	protected readonly glDomElement = computed(() => this.store.gl.domElement());

	private readonly retiredTurbines = new Set<THREE.Group>();
	private readonly retiredLattices = new Set<THREE.Mesh>();
	private readonly monitorDisposables: Array<{ dispose(): void }> = [];
	private verifiedRetiredCount = 0;
	private activeLatticeMesh: THREE.Mesh | null = null;
	private elapsedTime = 0;
	private orbitPhase = 0;
	private lastRenderedMonitorMode: PortalTargetMode | null = null;

	protected readonly latticeMaterial = new THREE.MeshStandardMaterial({
		color: '#f59e0b',
		emissive: '#b45309',
		emissiveIntensity: 0.35,
		metalness: 0.65,
		roughness: 0.24,
	});

	protected readonly satelliteGeo = new THREE.OctahedronGeometry(0.16, 0);
	protected readonly satelliteMat = new THREE.MeshStandardMaterial({
		color: '#38bdf8',
		emissive: '#0284c7',
		emissiveIntensity: 0.72,
		metalness: 0.48,
		roughness: 0.22,
	});

	protected readonly monitorRenderTarget = new THREE.WebGLRenderTarget(512, 512, { samples: 4 });
	private readonly monitorCamera = (() => {
		const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 30);
		cam.position.set(0, 0.6, 3.4);
		cam.lookAt(0, 0, 0);
		return cam;
	})();

	private readonly monitorScene = (() => {
		const scene = new THREE.Scene();
		scene.name = 'monitor-fbo-scene';
		scene.background = new THREE.Color('#09192c');

		const ambient = new THREE.AmbientLight('#bae6fd', 1.1);
		const key = new THREE.PointLight('#38bdf8', 12, 18);
		key.position.set(2.2, 2.6, 2.8);
		const rim = new THREE.PointLight('#a78bfa', 10, 18);
		rim.position.set(-2.4, -1.6, 2.2);
		scene.add(ambient, key, rim);

		// subtle standby calibration reticle visible inside the fbo screen
		const reticleGeo = new THREE.RingGeometry(1.12, 1.16, 48);
		const reticleMat = new THREE.MeshBasicMaterial({
			color: '#1e40af',
			side: THREE.DoubleSide,
		});
		const reticle = new THREE.Mesh(reticleGeo, reticleMat);
		reticle.position.z = -0.9;
		scene.add(reticle);

		const grid = new THREE.GridHelper(3.4, 8, '#1d4ed8', '#102542');
		grid.position.y = -1.15;
		scene.add(grid);

		this.monitorDisposables.push(reticleGeo, reticleMat, grid.geometry, grid.material as THREE.Material);
		return scene;
	})();

	private readonly turbineBuild = computed(() => buildTurbineAssembly(this.state.turbineBlades()));
	protected readonly turbineAssembly = computed(() => this.turbineBuild().group);

	protected readonly latticeGeometry = computed<THREE.BufferGeometry>(() => {
		switch (this.state.latticePreset()) {
			case 'torus-knot':
				return new THREE.TorusKnotGeometry(0.36, 0.11, 96, 16);
			case 'icosahedron':
				return new THREE.IcosahedronGeometry(0.46, 1);
			case 'octahedron':
				return new THREE.OctahedronGeometry(0.48, 0);
		}
	});

	protected readonly pedestalArgs = computed<[number, number, number, number]>(() =>
		this.state.pedestalExtended() ? [0.24, 0.46, 0.42, 24] : [0.34, 0.44, 0.2, 24],
	);

	protected readonly gammaTarget = computed<THREE.Object3D | string>(() => this.gammaRigRef()?.nativeElement ?? '');

	protected readonly moduleAParent = computed<THREE.Object3D | string>(() =>
		this.resolveRigTarget(this.state.moduleATarget()),
	);

	protected readonly moduleBParent = computed<THREE.Object3D | string>(() =>
		this.resolveRigTarget(this.state.moduleBTarget()),
	);

	protected readonly activePortalContainer = computed<THREE.Object3D>(() => {
		switch (this.state.portalTargetMode()) {
			case 'monitor':
				return this.monitorScene;
			case 'alpha':
				return this.alphaRigRef()?.nativeElement ?? this.store.scene();
			case 'scene':
				return this.store.scene();
		}
	});

	protected readonly probePosition = computed<[number, number, number]>(() => {
		switch (this.state.portalTargetMode()) {
			case 'monitor':
				return [0, 0, 0];
			case 'alpha':
				return [0, 1.35, 0];
			case 'scene':
				return [0, 3.5, 1.2];
		}
	});

	private readonly monitorUvCompute: NgtComputeFunction = (event, root, previous) => {
		const state = root.snapshot;
		const previousState = previous?.snapshot;
		const monitorScreenMesh = this.monitorScreenRef()?.nativeElement;

		if (!monitorScreenMesh) {
			state.raycaster.ray.origin.set(9999, 9999, 9999);
			return;
		}

		if (previousState && !previousState.raycaster.camera) {
			previousState.events.compute?.(event, previous, previous.snapshot.previousRoot);
		}

		const [intersection] = previousState?.raycaster.intersectObject(monitorScreenMesh) ?? [];
		const uv = intersection?.uv;
		if (!uv) {
			state.raycaster.ray.origin.set(9999, 9999, 9999);
			return;
		}

		state.raycaster.setFromCamera(state.pointer.set(uv.x * 2 - 1, uv.y * 2 - 1), this.monitorCamera);
	};

	protected readonly portalState = computed<Partial<NgtPortalState>>(() => {
		if (this.state.portalTargetMode() === 'monitor') {
			return {
				camera: this.monitorCamera,
				events: {
					compute: this.monitorUvCompute,
					priority: 2,
				},
			};
		}
		return {};
	});

	constructor() {
		// dispose retired procedural turbine resources cleanly and track retired groups for orphan audit
		effect((onCleanup) => {
			const build = this.turbineBuild();
			onCleanup(() => {
				this.retiredTurbines.add(build.group);
				queueMicrotask(() => {
					for (const disposable of build.disposables) disposable.dispose();
				});
			});
		});

		// dispose retired constructor geometries for module b
		effect((onCleanup) => {
			const geo = this.latticeGeometry();
			onCleanup(() => {
				queueMicrotask(() => geo.dispose());
			});
		});

		// track retired lattice meshes whenever *args or *parent recreates the mesh
		effect(() => {
			const nextMesh = this.latticeMeshRef()?.nativeElement ?? null;
			if (this.activeLatticeMesh && this.activeLatticeMesh !== nextMesh) {
				this.retiredLattices.add(this.activeLatticeMesh);
			}
			this.activeLatticeMesh = nextMesh;
		});

		// sync hover highlight on imperative materials
		effect(() => {
			const hovered = this.state.hoveredName();
			this.latticeMaterial.emissiveIntensity = hovered === 'calibration-lattice' ? 1.35 : 0.35;
			this.turbineBuild().bladeMaterial.emissiveIntensity = hovered === 'turbine-core' ? 1.55 : 0.55;
			this.satelliteMat.emissiveIntensity = hovered?.startsWith('SAT-') ? 1.5 : 0.72;
		});

		// single priority-0 render subscription for animations, fbo monitor rendering, and live telemetry
		beforeRender(
			({ gl, delta }) => {
				const clampedDelta = Math.min(delta, 0.1);
				this.orbitControlsRef()?.nativeElement.update();

				const paused = untracked(this.state.motionPaused);
				const alphaRig = this.alphaRigRef()?.nativeElement;
				const betaRig = this.betaRigRef()?.nativeElement;
				const gammaRig = this.gammaRigRef()?.nativeElement;
				const portalProbe = this.portalProbeRef()?.nativeElement;
				const latticeMesh = this.latticeMeshRef()?.nativeElement;
				const turbine = untracked(this.turbineAssembly);

				if (!paused) {
					this.elapsedTime += clampedDelta;
					this.orbitPhase += clampedDelta * 0.9;

					if (alphaRig) {
						alphaRig.rotation.x = Math.sin(this.elapsedTime * 0.85) * 0.38;
						alphaRig.rotation.z = Math.cos(this.elapsedTime * 0.65) * 0.32;
					}
					if (betaRig) {
						betaRig.rotation.z = Math.sin(this.elapsedTime * 1.05) * 0.34;
						betaRig.position.y = 2.5 + Math.sin(this.elapsedTime * 1.4) * 0.18;
					}
					if (gammaRig) {
						gammaRig.rotation.y += clampedDelta * 0.75;
					}
					if (turbine) {
						turbine.rotation.y += clampedDelta * 1.65;
					}
					if (latticeMesh) {
						latticeMesh.rotation.x += clampedDelta * 0.6;
						latticeMesh.rotation.y += clampedDelta * 0.9;
					}
					if (portalProbe) {
						portalProbe.rotation.y += clampedDelta * 1.1;
						portalProbe.rotation.x = Math.sin(this.elapsedTime * 0.9) * 0.25;
					}
				}

				this.updateSatelliteOrbits();

				// render fbo monitor scene while active, plus one standby frame on exit
				const portalMode = untracked(this.state.portalTargetMode);
				if (
					portalMode === 'monitor' ||
					this.lastRenderedMonitorMode === 'monitor' ||
					this.lastRenderedMonitorMode === null
				) {
					const prevTarget = gl.getRenderTarget();
					gl.setRenderTarget(this.monitorRenderTarget);
					gl.clear();
					gl.render(this.monitorScene, this.monitorCamera);
					gl.setRenderTarget(prevTarget);
				}
				this.lastRenderedMonitorMode = portalMode;

				this.sampleTelemetry();
			},
			{ priority: 0 },
		);

		inject(DestroyRef).onDestroy(() => {
			this.document.body.style.cursor = '';
			this.retiredTurbines.clear();
			this.retiredLattices.clear();
			this.activeLatticeMesh = null;
			this.monitorRenderTarget.dispose();
			this.latticeMaterial.dispose();
			this.satelliteGeo.dispose();
			this.satelliteMat.dispose();

			const activeTurbine = untracked(this.turbineBuild);
			for (const disposable of activeTurbine.disposables) disposable.dispose();

			const activeGeo = untracked(this.latticeGeometry);
			activeGeo.dispose();

			for (const disposable of this.monitorDisposables) disposable.dispose();
		});
	}

	protected satelliteInitialPosition(index: number, total: number): [number, number, number] {
		const [cx, cy, cz] = this.probePosition();
		const radius = this.state.portalTargetMode() === 'alpha' ? 0.9 : 1.06;
		const angle = (index / Math.max(total, 1)) * Math.PI * 2;
		return [cx + Math.cos(angle) * radius, cy + Math.sin(angle * 2) * 0.22, cz + Math.sin(angle) * radius];
	}

	protected onHover(name: string, _layer: 'root' | 'portal', entering: boolean): void {
		if (entering) {
			this.state.hoveredName.set(name);
			this.document.body.style.cursor = 'pointer';
		} else if (this.state.hoveredName() === name) {
			this.state.hoveredName.set(null);
			this.document.body.style.cursor = '';
		}
	}

	protected onPick(name: string, layer: 'root' | 'portal'): void {
		this.state.recordPick(name, layer);
	}

	private resolveRigTarget(target: RigTarget): THREE.Object3D | string {
		switch (target) {
			case 'alpha':
				return this.alphaRigRef()?.nativeElement ?? '';
			case 'beta':
				return this.betaRigRef()?.nativeElement ?? '';
			case 'gamma':
				return this.gammaRigRef()?.nativeElement ?? '';
			case 'detached':
				return '';
		}
	}

	private updateSatelliteOrbits(): void {
		const meshes = this.satelliteMeshRefs();
		const count = meshes.length;
		if (!count) return;

		const [cx, cy, cz] = untracked(this.probePosition);
		const mode = untracked(this.state.portalTargetMode);
		const radius = mode === 'alpha' ? 0.9 : 1.06;

		for (let i = 0; i < count; i++) {
			const mesh = meshes[i].nativeElement;
			const angle = this.orbitPhase + (i / count) * Math.PI * 2;
			mesh.position.set(
				cx + Math.cos(angle) * radius,
				cy + Math.sin(angle * 2) * 0.24,
				cz + Math.sin(angle) * radius,
			);
			mesh.rotation.y = angle * 1.5;
		}
	}

	private sampleTelemetry(): void {
		const rootScene = this.store.snapshot.scene;
		const portalStore = untracked(this.state.portalStore);
		const alphaRig = this.alphaRigRef()?.nativeElement;
		const gammaRig = this.gammaRigRef()?.nativeElement;
		const portalProbe = this.portalProbeRef()?.nativeElement;
		const lateBeacon = this.lateBeaconRef()?.nativeElement;
		const latticeMesh = this.latticeMeshRef()?.nativeElement;
		const gammaPedestal = this.gammaPedestalRef()?.nativeElement;

		const turbine = untracked(this.turbineAssembly);
		const moduleATarget = untracked(this.state.moduleATarget);
		const moduleAVisible = untracked(this.state.moduleAVisible);
		const moduleBTarget = untracked(this.state.moduleBTarget);
		const satellites = untracked(this.state.satellites);
		const showLateBeacon = untracked(this.state.showLateBeacon);
		const activeContainer = untracked(this.activePortalContainer);

		const moduleAMounted = Boolean(moduleAVisible && moduleATarget !== 'detached' && turbine.parent);
		const moduleAChain = !moduleAVisible
			? 'unmounted (@if false)'
			: moduleATarget === 'detached' || !turbine.parent
				? 'detached'
				: buildParentChain(turbine);

		const moduleBMounted = Boolean(moduleBTarget !== 'detached' && latticeMesh?.parent);
		const moduleBChain = moduleBMounted ? buildParentChain(latticeMesh) : 'detached';

		const pedestalParentOk = Boolean(gammaPedestal && gammaRig && gammaPedestal.parent === gammaRig);

		// count any retired objects still attached or duplicate named nodes across root and monitor scenes
		const hasPendingRetired = this.retiredTurbines.size > 0 || this.retiredLattices.size > 0;
		const retiredStillInScene = hasPendingRetired ? new Set<THREE.Object3D>() : null;

		let turbineCount = 0;
		let latticeCount = 0;
		let probeCount = 0;
		let satCount = 0;
		let beaconCount = 0;
		const inspectNode = (obj: THREE.Object3D) => {
			if (
				retiredStillInScene &&
				(this.retiredTurbines.has(obj as THREE.Group) || this.retiredLattices.has(obj as THREE.Mesh))
			) {
				retiredStillInScene.add(obj);
			}
			if (obj.name.startsWith('turbine-stage-')) turbineCount++;
			else if (obj.name === 'calibration-lattice') latticeCount++;
			else if (obj.name === 'portal-scanner-probe') probeCount++;
			else if (obj.name.startsWith('SAT-')) satCount++;
			else if (obj.name === 'alpha-late-beacon') beaconCount++;
		};
		rootScene.traverse(inspectNode);
		this.monitorScene.traverse(inspectNode);

		let orphanCount = 0;
		for (const retired of this.retiredTurbines) {
			if (retired.parent !== null || retiredStillInScene?.has(retired)) {
				orphanCount++;
			} else {
				this.retiredTurbines.delete(retired);
				this.verifiedRetiredCount++;
			}
		}
		for (const retired of this.retiredLattices) {
			if (retired.parent !== null || retiredStillInScene?.has(retired)) {
				orphanCount++;
			} else {
				this.retiredLattices.delete(retired);
				this.verifiedRetiredCount++;
			}
		}

		const expectedTurbines = moduleAVisible && moduleATarget !== 'detached' ? 1 : 0;
		const expectedLattices = moduleBTarget !== 'detached' ? 1 : 0;
		const expectedBeacons = showLateBeacon ? 1 : 0;

		orphanCount += Math.max(0, turbineCount - expectedTurbines);
		orphanCount += Math.max(0, latticeCount - expectedLattices);
		orphanCount += Math.max(0, probeCount - 1);
		orphanCount += Math.max(0, satCount - satellites.length);
		orphanCount += Math.max(0, beaconCount - expectedBeacons);

		// store ownership assertions
		const rootSceneStoreOk = getInstanceState(rootScene)?.store === this.store;
		const alphaRigStoreOk = Boolean(alphaRig && getInstanceState(alphaRig)?.store === this.store);

		const monitorStore = getInstanceState(this.monitorScene)?.store;
		const monitorSceneOwnership: KineticBayTelemetry['monitorSceneOwnership'] =
			portalStore && monitorStore === portalStore
				? 'PORTAL'
				: monitorStore === this.store
					? 'RESTORED'
					: 'UNPREPARED';

		const probeStoreOk = Boolean(
			portalProbe && portalStore && getInstanceState(portalProbe)?.store === portalStore,
		);
		const probeParentName = portalProbe?.parent
			? portalProbe.parent.name ||
				((portalProbe.parent as THREE.Scene).isScene ? 'Scene' : portalProbe.parent.type)
			: 'detached';

		const satRefs = this.satelliteMeshRefs();
		const satellitesAllOnPortalStore =
			Boolean(portalStore) &&
			satRefs.length === satellites.length &&
			satRefs.every((ref) => {
				const mesh = ref.nativeElement;
				return getInstanceState(mesh)?.store === portalStore && mesh.parent === activeContainer;
			});

		let lateBeaconStatus: KineticBayTelemetry['lateBeaconStatus'] = 'OFF';
		let lateBeaconParent = 'unmounted';
		if (showLateBeacon) {
			const beaconStoreOk = Boolean(lateBeacon && getInstanceState(lateBeacon)?.store === this.store);
			const beaconParentOk = Boolean(lateBeacon && alphaRig && lateBeacon.parent === alphaRig);
			lateBeaconStatus = beaconStoreOk && beaconParentOk ? 'PASS' : 'HIJACKED';
			lateBeaconParent = lateBeacon?.parent?.name ?? 'detached';
		}

		const next: KineticBayTelemetry = {
			moduleAChain,
			moduleAUuid: turbine.uuid.slice(0, 6),
			moduleAMounted,
			moduleAStatus: moduleAMounted ? 'PASS' : 'DETACHED',
			moduleABlades: untracked(this.state.turbineBlades),
			moduleBChain,
			moduleBUuid: latticeMesh ? latticeMesh.uuid.slice(0, 6) : '------',
			moduleBPresetLabel: formatPresetLabel(untracked(this.state.latticePreset)),
			moduleBStatus: moduleBMounted ? 'PASS' : 'DETACHED',
			pedestalParentOk,
			orphanCount,
			orphanStatus: orphanCount === 0 ? 'PASS' : 'LEAK',
			verifiedRetiredCount: this.verifiedRetiredCount,
			rootSceneStoreOk,
			alphaRigStoreOk,
			monitorSceneOwnership,
			probeStoreOk,
			probeParentName,
			satelliteCount: satellites.length,
			satellitesAllOnPortalStore,
			lateBeaconStatus,
			lateBeaconParent,
			rootHits: untracked(this.state.rootHits),
			portalHits: untracked(this.state.portalHits),
			lastPicked: untracked(this.state.lastPicked),
			hoveredName: untracked(this.state.hoveredName),
		};

		const prev = untracked(this.state.telemetry);
		if (!telemetryEqual(prev, next)) {
			this.state.telemetry.set(next);
		}
	}
}
