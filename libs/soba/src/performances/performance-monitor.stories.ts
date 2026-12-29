import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { injectPerformanceMonitor, meshBounds, NgtsPerformanceMonitor } from 'angular-three-soba/performances';
import * as THREE from 'three';
import {
	AmbientLight,
	DirectionalLight,
	GridHelper,
	Group,
	IcosahedronGeometry,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	SphereGeometry,
	TorusKnotGeometry,
} from 'three';
import { storyDecorators, storyObject } from '../setup-canvas';

@Component({
	selector: 'perf-adaptive-content',
	template: `
		<!-- left: adaptive detail icosahedron driven by injectPerformanceMonitor() -->
		<ngt-group [position.x]="-1.85">
			<ngt-mesh #adaptiveMesh>
				<ngt-icosahedron-geometry *args="[1.1, detail()]" />
				<ngt-mesh-standard-material
					[color]="statusColor()"
					[emissive]="statusColor()"
					[emissiveIntensity]="0.25"
					[metalness]="0.45"
					[roughness]="0.28"
					flatShading
				/>
			</ngt-mesh>
		</ngt-group>

		<!-- right: complex mesh using fast bounding-sphere raycast via meshBounds -->
		<ngt-group [position.x]="1.85">
			<ngt-mesh
				#boundsMesh
				[raycast]="meshBounds"
				[scale]="hovered() ? 1.12 : 1"
				(pointerover)="$event.stopPropagation(); hovered.set(true)"
				(pointerout)="hovered.set(false)"
			>
				<ngt-torus-knot-geometry *args="[0.85, 0.26, 160, 28]" />
				<ngt-mesh-standard-material
					[color]="hovered() ? '#f43f5e' : '#38bdf8'"
					[emissive]="hovered() ? '#9f1239' : '#0369a1'"
					[emissiveIntensity]="hovered() ? 0.55 : 0.22"
					[metalness]="0.6"
					[roughness]="0.22"
				/>
			</ngt-mesh>

			<!-- subtle wireframe indicator of the bounding sphere tested by meshBounds -->
			<ngt-mesh [raycast]="noRaycast">
				<ngt-sphere-geometry *args="[1.32, 18, 14]" />
				<ngt-mesh-basic-material
					[color]="hovered() ? '#fb7185' : '#64748b'"
					wireframe
					transparent
					[opacity]="hovered() ? 0.45 : 0.22"
				/>
			</ngt-mesh>
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class PerfAdaptiveContent {
	protected readonly meshBounds = meshBounds;
	protected readonly noRaycast = () => undefined;

	protected hovered = signal(false);

	private perf = injectPerformanceMonitor();

	protected detail = computed(() => Math.max(0, Math.min(4, Math.round(this.perf.factor() * 4))));

	protected statusColor = computed(() => {
		const factor = this.perf.factor();
		if (factor >= 0.75) return '#10b981';
		if (factor >= 0.4) return '#f59e0b';
		return '#f43f5e';
	});

	private adaptiveMeshRef = viewChild<ElementRef<THREE.Mesh>>('adaptiveMesh');
	private boundsMeshRef = viewChild<ElementRef<THREE.Mesh>>('boundsMesh');

	constructor() {
		extend({
			Group,
			IcosahedronGeometry,
			Mesh,
			MeshBasicMaterial,
			MeshStandardMaterial,
			SphereGeometry,
			TorusKnotGeometry,
		});

		beforeRender(({ delta }) => {
			const adaptive = this.adaptiveMeshRef()?.nativeElement;
			if (adaptive) {
				adaptive.rotation.x += delta * 0.35;
				adaptive.rotation.y += delta * 0.55;
			}
			const bounds = this.boundsMeshRef()?.nativeElement;
			if (bounds) {
				bounds.rotation.x -= delta * 0.25;
				bounds.rotation.y += delta * 0.45;
			}
		});
	}
}

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" />

		<ngts-performance-monitor [options]="{ factor: 0.75, ms: 250, iterations: 6 }">
			<perf-adaptive-content />
		</ngts-performance-monitor>

		<ngt-grid-helper *args="[12, 12, '#334155', '#1e293b']" [position.y]="-1.65" />
	`,
	imports: [NgtArgs, NgtsPerformanceMonitor, PerfAdaptiveContent],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultPerformanceMonitorStory {
	constructor() {
		extend({ AmbientLight, DirectionalLight, GridHelper });
	}
}

export default {
	title: 'Performances/PerformanceMonitor & meshBounds',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultPerformanceMonitorStory, {
	background: '#070b18',
	lights: false,
	camera: { position: [0, 1.5, 6.4], fov: 48 },
});
