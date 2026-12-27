import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	ElementRef,
	inject,
	viewChildren,
} from '@angular/core';
import { NgtArgs, beforeRender } from 'angular-three';
import * as THREE from 'three';

export const SUN_DIRECTION = new THREE.Vector3(-0.78, 0.12, -0.62).normalize();
export const HORIZON = '#f2a46b';

function waveHeight(x: number, z: number, t: number): number {
	return (
		Math.sin(x * 0.22 + t * 1.1) * 0.14 +
		Math.cos(z * 0.18 + t * 0.9) * 0.12 +
		Math.sin((x + z) * 0.12 - t * 0.7) * 0.08
	);
}

interface BoatSpec {
	x: number;
	z: number;
	rotation: number;
	phase: number;
	scale: number;
	hullColor: string;
	sailColor: string;
}

const BOATS: ReadonlyArray<BoatSpec> = [
	{ x: 13.5, z: 10.5, rotation: 0.65, phase: 0, scale: 1.0, hullColor: '#f5f0e6', sailColor: '#fffaf0' },
	{ x: -14.5, z: 11.5, rotation: -0.9, phase: 1.7, scale: 0.9, hullColor: '#2d4a6e', sailColor: '#fff3df' },
	{ x: -16.5, z: -7.5, rotation: 2.1, phase: 3.1, scale: 1.05, hullColor: '#b84233', sailColor: '#fffaf0' },
	{ x: 15.5, z: -12.0, rotation: -2.4, phase: 4.5, scale: 0.85, hullColor: '#f5f0e6', sailColor: '#ffe3b3' },
];

function createSkyGeometry(): THREE.BufferGeometry {
	const geometry = new THREE.SphereGeometry(150, 32, 24);
	const pos = geometry.attributes['position'];
	const colors = new Float32Array(pos.count * 3);

	const horizonColor = new THREE.Color(HORIZON);
	const blushColor = new THREE.Color('#e8968a');
	const zenithColor = new THREE.Color('#2b4f8c');
	const tmp = new THREE.Color();

	for (let i = 0; i < pos.count; i++) {
		const h = Math.min(1, Math.max(0, pos.getY(i) / 150));
		if (h < 0.25) {
			tmp.lerpColors(horizonColor, blushColor, h / 0.25);
		} else {
			tmp.lerpColors(blushColor, zenithColor, Math.pow((h - 0.25) / 0.75, 0.72));
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
	return geometry;
}

function createSeaGeometry(): THREE.BufferGeometry {
	return new THREE.PlaneGeometry(220, 220, 90, 90).rotateX(-Math.PI / 2);
}

function createSailGeometry(): THREE.BufferGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(0, 0);
	shape.lineTo(0, 2.1);
	shape.lineTo(1.25, 0.15);
	shape.closePath();
	return new THREE.ShapeGeometry(shape);
}

@Component({
	selector: 'app-lut-surroundings',
	template: `
		<ngt-group>
			<!-- Sunset gradient sky dome -->
			<ngt-mesh [geometry]="skyGeometry">
				<ngt-mesh-basic-material [vertexColors]="true" [side]="BackSide" [fog]="false" [depthWrite]="false" />
			</ngt-mesh>

			<!-- Sun disc -->
			<ngt-mesh [position]="sunPosition">
				<ngt-sphere-geometry *args="[7, 24, 24]" />
				<ngt-mesh-basic-material color="#ffe2b0" [fog]="false" [toneMapped]="false" />
			</ngt-mesh>

			<!-- Animated wave sea -->
			<ngt-mesh [geometry]="seaGeometry" receiveShadow>
				<ngt-mesh-standard-material color="#2f7fa3" [roughness]="0.35" [metalness]="0.1" [flatShading]="true" />
			</ngt-mesh>

			<!-- Bobbing sailboats -->
			@for (boat of boats; track $index) {
				<ngt-group
					#boat
					[position]="[boat.x, 0, boat.z]"
					[rotation]="[0, boat.rotation, 0]"
					[scale]="boat.scale"
				>
					<!-- Boat hull -->
					<ngt-mesh [position]="[0, 0.15, 0]" castShadow receiveShadow>
						<ngt-box-geometry *args="[0.75, 0.34, 1.9]" />
						<ngt-mesh-standard-material [color]="boat.hullColor" [roughness]="0.7" />
					</ngt-mesh>
					<ngt-mesh [position]="[0, 0.22, -1.15]" [rotation]="[Math.PI / 2, 0, 0]" castShadow>
						<ngt-cone-geometry *args="[0.42, 0.65, 4]" />
						<ngt-mesh-standard-material [color]="boat.hullColor" [roughness]="0.7" />
					</ngt-mesh>

					<!-- Mast -->
					<ngt-mesh [position]="[0, 1.35, -0.1]" castShadow>
						<ngt-cylinder-geometry *args="[0.035, 0.045, 2.35, 6]" />
						<ngt-mesh-standard-material color="#6e4f35" [roughness]="0.85" />
					</ngt-mesh>

					<!-- Procedural triangular sail -->
					<ngt-mesh
						[geometry]="sailGeometry"
						[position]="[0, 0.42, -0.06]"
						[rotation]="[0, -Math.PI / 2, 0]"
						castShadow
					>
						<ngt-mesh-standard-material [color]="boat.sailColor" [side]="DoubleSide" [roughness]="0.8" />
					</ngt-mesh>
				</ngt-group>
			}
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Surroundings {
	protected readonly BackSide = THREE.BackSide;
	protected readonly DoubleSide = THREE.DoubleSide;
	protected readonly Math = Math;

	protected readonly skyGeometry = createSkyGeometry();
	protected readonly seaGeometry = createSeaGeometry();
	protected readonly sailGeometry = createSailGeometry();

	protected readonly sunPosition: [number, number, number] = SUN_DIRECTION.clone().multiplyScalar(140).toArray();
	protected readonly boats = BOATS;

	private readonly boatRefs = viewChildren<ElementRef<THREE.Group>>('boat');

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.skyGeometry.dispose();
			this.seaGeometry.dispose();
			this.sailGeometry.dispose();
		});

		beforeRender(({ clock }) => {
			const t = clock.elapsedTime;
			const pos = this.seaGeometry.attributes['position'];

			for (let i = 0; i < pos.count; i++) {
				const x = pos.getX(i);
				const z = pos.getZ(i);
				pos.setY(i, waveHeight(x, z, t));
			}

			pos.needsUpdate = true;

			const refs = this.boatRefs();
			for (let i = 0; i < refs.length; i++) {
				const group = refs[i].nativeElement;
				const boat = this.boats[i];
				if (!boat) continue;
				group.position.y = waveHeight(boat.x, boat.z, t) - 0.04;
				group.rotation.z = Math.sin(t * 1.1 + boat.phase) * 0.06;
				group.rotation.x = Math.cos(t * 0.9 + boat.phase) * 0.04;
			}
		});
	}
}
