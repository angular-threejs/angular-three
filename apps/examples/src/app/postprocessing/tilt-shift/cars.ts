import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	viewChild,
} from '@angular/core';
import { beforeRender, NgtArgs } from 'angular-three';
import * as THREE from 'three';
import { CITY, createRandom, ROAD_CENTERS } from './town';

const LANE = 0.35;
const CAR_COLORS = ['#d94f3d', '#3b7dd8', '#e6b422', '#f2f2ef', '#2d3748', '#4a9e6f', '#e07a38'];

interface CarData {
	axis: 'x' | 'z';
	road: number;
	dir: 1 | -1;
	offset: number;
	speed: number;
	color: string;
}

function createCars(): CarData[] {
	const rand = createRandom(11);
	const cars: CarData[] = [];
	const carsPerLane = 2;

	for (const road of ROAD_CENTERS) {
		for (const axis of ['x', 'z'] as const) {
			for (const dir of [1, -1] as const) {
				for (let i = 0; i < carsPerLane; i++) {
					const baseOffset = (i / carsPerLane) * CITY;
					cars.push({
						axis,
						road,
						dir,
						offset: baseOffset + rand() * (CITY / carsPerLane) * 0.7,
						speed: 1.4 + rand() * 1.4,
						color: CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)],
					});
				}
			}
		}
	}

	return cars;
}

@Component({
	selector: 'app-tilt-shift-cars',
	template: `
		<ngt-instanced-mesh
			#bodies
			*args="[undefined, undefined, cars.length]"
			[frustumCulled]="false"
			[castShadow]="true"
		>
			<ngt-box-geometry *args="[0.6, 0.2, 0.3]" />
			<ngt-mesh-standard-material [roughness]="0.45" />
		</ngt-instanced-mesh>

		<ngt-instanced-mesh
			#cabins
			*args="[undefined, undefined, cars.length]"
			[frustumCulled]="false"
			[castShadow]="true"
		>
			<ngt-box-geometry *args="[0.32, 0.16, 0.26]" />
			<ngt-mesh-standard-material color="#cfd8e3" [roughness]="0.35" />
		</ngt-instanced-mesh>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTiltShiftCars {
	protected readonly cars = createCars();

	private bodiesRef = viewChild<ElementRef<THREE.InstancedMesh>>('bodies');
	private cabinsRef = viewChild<ElementRef<THREE.InstancedMesh>>('cabins');

	constructor() {
		effect(() => {
			const bodies = this.bodiesRef()?.nativeElement;
			if (!bodies) return;

			const color = new THREE.Color();
			for (let i = 0; i < this.cars.length; i++) {
				color.set(this.cars[i].color);
				bodies.setColorAt(i, color);
			}
			if (bodies.instanceColor) {
				bodies.instanceColor.needsUpdate = true;
			}
		});

		const dummy = new THREE.Object3D();
		const halfCity = CITY / 2;

		beforeRender(({ clock }) => {
			const bodies = this.bodiesRef()?.nativeElement;
			const cabins = this.cabinsRef()?.nativeElement;
			if (!bodies || !cabins) return;

			const time = clock.elapsedTime;

			for (let i = 0; i < this.cars.length; i++) {
				const car = this.cars[i];
				const raw = (car.offset + time * car.speed * car.dir) % CITY;
				const wrapped = (raw + CITY) % CITY;
				const travel = wrapped - halfCity;

				let x: number;
				let z: number;
				let yaw: number;

				if (car.axis === 'x') {
					x = travel;
					z = car.road + car.dir * LANE;
					yaw = car.dir === 1 ? 0 : Math.PI;
				} else {
					x = car.road - car.dir * LANE;
					z = travel;
					yaw = car.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
				}

				dummy.position.set(x, 0.145, z);
				dummy.rotation.set(0, yaw, 0);
				dummy.updateMatrix();
				bodies.setMatrixAt(i, dummy.matrix);

				dummy.position.set(x, 0.325, z);
				dummy.updateMatrix();
				cabins.setMatrixAt(i, dummy.matrix);
			}

			bodies.instanceMatrix.needsUpdate = true;
			cabins.instanceMatrix.needsUpdate = true;
		});
	}
}
