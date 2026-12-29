import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { NgtsClone, NgtsCloneOptions } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { AmbientLight, DirectionalLight, GridHelper, Group, PointLight } from 'three';
import { color, storyDecorators, storyObject } from '../setup-canvas';

function createProceduralTotem(): { group: THREE.Group; dispose: () => void } {
	const group = new THREE.Group();
	const geometries: THREE.BufferGeometry[] = [];
	const materials: THREE.Material[] = [];

	const baseGeo = new THREE.BoxGeometry(1.1, 0.28, 1.1);
	const baseMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.35 });
	const baseMesh = new THREE.Mesh(baseGeo, baseMat);
	baseMesh.position.y = -0.85;
	geometries.push(baseGeo);
	materials.push(baseMat);

	const coreGeo = new THREE.IcosahedronGeometry(0.58, 1);
	const coreMat = new THREE.MeshStandardMaterial({
		color: '#6366f1',
		emissive: '#312e81',
		emissiveIntensity: 0.35,
		metalness: 0.35,
		roughness: 0.25,
	});
	const coreMesh = new THREE.Mesh(coreGeo, coreMat);
	geometries.push(coreGeo);
	materials.push(coreMat);

	const haloGeo = new THREE.TorusGeometry(0.92, 0.055, 16, 48);
	const haloMat = new THREE.MeshStandardMaterial({
		color: '#f43f5e',
		emissive: '#9f1239',
		emissiveIntensity: 0.3,
		metalness: 0.6,
		roughness: 0.2,
	});
	const haloMesh = new THREE.Mesh(haloGeo, haloMat);
	haloMesh.rotation.set(Math.PI / 3, 0.35, 0);
	geometries.push(haloGeo);
	materials.push(haloMat);

	const crownGeo = new THREE.OctahedronGeometry(0.24, 0);
	const crownMat = new THREE.MeshStandardMaterial({
		color: '#f8fafc',
		metalness: 0.7,
		roughness: 0.15,
	});
	const crownMesh = new THREE.Mesh(crownGeo, crownMat);
	crownMesh.position.y = 0.95;
	geometries.push(crownGeo);
	materials.push(crownMat);

	group.add(baseMesh, coreMesh, haloMesh, crownMesh);

	return {
		group,
		dispose: () => {
			for (const geo of geometries) geo.dispose();
			for (const mat of materials) mat.dispose();
		},
	};
}

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" color="#cbd5e1" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" color="#f8fafc" />
		<ngt-point-light [position]="[-5, 3, 4]" [intensity]="12" [decay]="2" color="#38bdf8" />

		<ngt-group>
			<!-- original procedural group (wrapped so source group stays at identity transform) -->
			<ngt-group #originalGroup [position.x]="-3.1">
				<ngt-primitive *args="[totem.group]" />
			</ngt-group>

			<!-- shallow clone sharing source geometries and materials -->
			<ngt-group #shallowGroup>
				<ngts-clone [object]="totem.group" [options]="{ deep: false }" />
			</ngt-group>

			<!-- materialsOnly clone with per-node inject tinting -->
			<ngt-group #tintedGroup [position.x]="3.1">
				<ngts-clone [object]="totem.group" [options]="tintedCloneOptions()" />
			</ngt-group>
		</ngt-group>

		<ngt-grid-helper *args="[12, 12, '#334155', '#1e293b']" [position.y]="-1.05" />
	`,
	imports: [NgtArgs, NgtsClone],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultCloneStory {
	tintColor = input('#22d3ee');

	protected readonly totem = createProceduralTotem();
	private originalGroupRef = viewChild<ElementRef<THREE.Group>>('originalGroup');
	private shallowGroupRef = viewChild<ElementRef<THREE.Group>>('shallowGroup');
	private tintedGroupRef = viewChild<ElementRef<THREE.Group>>('tintedGroup');

	protected tintedCloneOptions = computed<Partial<NgtsCloneOptions>>(() => {
		const tint = new THREE.Color(this.tintColor());
		return {
			deep: 'materialsOnly',
			inject: (_source, clone) => {
				if (clone instanceof THREE.Mesh && clone.material instanceof THREE.MeshStandardMaterial) {
					clone.material.color.lerp(tint, 0.72);
					clone.material.emissive.copy(tint).multiplyScalar(0.22);
				}
			},
		};
	});

	constructor() {
		extend({ AmbientLight, DirectionalLight, GridHelper, Group, PointLight });

		inject(DestroyRef).onDestroy(() => {
			this.totem.dispose();
		});

		beforeRender(({ delta }) => {
			const wrappers = [
				this.originalGroupRef()?.nativeElement,
				this.shallowGroupRef()?.nativeElement,
				this.tintedGroupRef()?.nativeElement,
			];
			for (const wrapper of wrappers) {
				if (wrapper) {
					wrapper.rotation.y += delta * 0.45;
				}
			}
		});
	}
}

export default {
	title: 'Abstractions/Clone',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultCloneStory, {
	background: '#070b18',
	lights: false,
	camera: { position: [0, 2.1, 7.2], fov: 48 },
	argsOptions: {
		tintColor: color('#22d3ee'),
	},
});
