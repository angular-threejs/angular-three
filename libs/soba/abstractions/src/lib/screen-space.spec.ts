import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import { extend } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { NgtsScreenSpace, type NgtsScreenSpaceOptions } from './screen-space';

describe(NgtsScreenSpace.name, () => {
	it('places content in front of the camera at -depth and follows camera transforms at scene root', async () => {
		@Component({
			template: `
				<ngts-screen-space [options]="options()">
					<ngt-mesh #child />
				</ngts-screen-space>
			`,
			imports: [NgtsScreenSpace],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class RootScene {
			options = signal<Partial<NgtsScreenSpaceOptions>>({});
			screenSpace = viewChild.required(NgtsScreenSpace);
			childRef = viewChild.required<ElementRef<THREE.Mesh>>('child');

			constructor() {
				extend({ Mesh: THREE.Mesh });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(RootScene);
		fixture.detectChanges();

		const screenSpace = sceneGraphComponentRef.instance.screenSpace();
		const inner = screenSpace.innerRef().nativeElement;
		const outer = screenSpace.groupRef().nativeElement;

		expect(inner.position.z).toBe(-1);

		const camera = store.snapshot.camera;
		camera.position.set(3, 4, 5);
		camera.rotation.set(0.3, -0.5, 0.1);
		camera.updateMatrixWorld(true);

		await advance(1);

		expect(outer.matrixAutoUpdate).toBe(false);
		const worldPos = new THREE.Vector3();
		const worldQuat = new THREE.Quaternion();
		outer.getWorldPosition(worldPos);
		outer.getWorldQuaternion(worldQuat);

		expect(worldPos.x).toBeCloseTo(3, 5);
		expect(worldPos.y).toBeCloseTo(4, 5);
		expect(worldPos.z).toBeCloseTo(5, 5);
		expect(worldQuat.angleTo(camera.quaternion)).toBeCloseTo(0, 5);

		// reactive depth update
		sceneGraphComponentRef.instance.options.set({ depth: 4.5 });
		fixture.detectChanges();
		expect(inner.position.z).toBe(-4.5);

		destroy();
	});

	it('compensates for translated, rotated, and scaled parent groups', async () => {
		@Component({
			template: `
				<ngt-group #parent [position]="[10, -5, 2]" [rotation]="[0.4, 0.8, -0.2]" [scale]="2">
					<ngts-screen-space [options]="{ depth: 2 }">
						<ngt-mesh #child />
					</ngts-screen-space>
				</ngt-group>
			`,
			imports: [NgtsScreenSpace],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class NestedScene {
			parentRef = viewChild.required<ElementRef<THREE.Group>>('parent');
			screenSpace = viewChild.required(NgtsScreenSpace);

			constructor() {
				extend({ Group: THREE.Group, Mesh: THREE.Mesh });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(NestedScene);
		fixture.detectChanges();

		const camera = store.snapshot.camera;
		camera.position.set(-2, 6, 8);
		camera.lookAt(0, 0, 0);
		camera.updateMatrixWorld(true);

		await advance(1);

		const outer = sceneGraphComponentRef.instance.screenSpace().groupRef().nativeElement;
		outer.updateWorldMatrix(true, false);

		const worldPos = new THREE.Vector3();
		const worldQuat = new THREE.Quaternion();
		const worldScale = new THREE.Vector3();
		outer.matrixWorld.decompose(worldPos, worldQuat, worldScale);

		const camPos = new THREE.Vector3();
		const camQuat = new THREE.Quaternion();
		const camScale = new THREE.Vector3();
		camera.matrixWorld.decompose(camPos, camQuat, camScale);

		expect(worldPos.distanceTo(camPos)).toBeCloseTo(0, 4);
		expect(worldQuat.angleTo(camQuat)).toBeCloseTo(0, 4);
		expect(worldScale.distanceTo(camScale)).toBeCloseTo(0, 4);

		destroy();
	});

	it('preserves full camera matrixWorld without shear distortion under non-uniform parent scale and camera rotation', async () => {
		@Component({
			template: `
				<ngt-group [scale]="[2, 1, 1]">
					<ngts-screen-space [options]="{ depth: 2 }">
						<ngt-mesh />
					</ngts-screen-space>
				</ngt-group>
			`,
			imports: [NgtsScreenSpace],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class NonUniformParentScene {
			screenSpace = viewChild.required(NgtsScreenSpace);

			constructor() {
				extend({ Group: THREE.Group, Mesh: THREE.Mesh });
			}
		}

		const { fixture, store, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(NonUniformParentScene);
		fixture.detectChanges();

		const camera = store.snapshot.camera;
		camera.position.set(1, 2, 5);
		camera.rotation.set(0, Math.PI / 4, 0);
		camera.updateMatrixWorld(true);

		await advance(1);

		const outer = sceneGraphComponentRef.instance.screenSpace().groupRef().nativeElement;
		expect(outer.matrixAutoUpdate).toBe(false);
		for (let i = 0; i < 16; i++) {
			expect(outer.matrixWorld.elements[i]).toBeCloseTo(camera.matrixWorld.elements[i], 4);
		}

		destroy();
	});

	it('skips matrix update safely when parent has a singular matrix', async () => {
		@Component({
			template: `
				<ngt-group [scale.x]="0">
					<ngts-screen-space />
				</ngt-group>
			`,
			imports: [NgtsScreenSpace],
			changeDetection: ChangeDetectionStrategy.OnPush,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SingularParentScene {
			screenSpace = viewChild.required(NgtsScreenSpace);

			constructor() {
				extend({ Group: THREE.Group });
			}
		}

		const { fixture, sceneGraphComponentRef, advance, destroy } = NgtTestBed.create(SingularParentScene);
		fixture.detectChanges();

		await advance(1);

		const outer = sceneGraphComponentRef.instance.screenSpace().groupRef().nativeElement;
		expect(outer.matrix.elements.every(Number.isFinite)).toBe(true);
		expect(outer.matrixWorld.elements.every(Number.isFinite)).toBe(true);

		destroy();
	});
});
