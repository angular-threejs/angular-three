import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgtTestBed } from 'angular-three/testing';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { prepare } from '../instance';
import { NgtArgs } from './args';
import { NgtParent } from './parent';

describe('args', () => {
	it('should not render if first item is null', () => {
		const fixture = createTestFixture(`<div *args="[null]"></div>`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(0);
	});

	it('should not render if args is null', () => {
		const fixture = createTestFixture(`<div *args="null"></div>`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(0);
	});

	it('should not render if args is not an array', () => {
		const fixture = createTestFixture(`<div *args="1"></div>`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(0);
	});

	it('should render if args is validated', () => {
		const fixture = createTestFixture(`<div *args="[1, 2, 3]"></div>`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(1);
	});

	it('should only able to access value once ', () => {
		const fixture = createTestFixture(`<div *args="[1, 2, 3]"></div>`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(1);
		const args = fixture.componentInstance.args();
		expect(args?.value).toEqual([1, 2, 3]);
		expect(args?.value).toEqual(null);
	});
});

describe('args composition and shadowing', () => {
	it('preserves constructor args across repeated inner *parent swaps and outer *args swaps on ngt-mesh', () => {
		const rigA = prepare(new Group(), 'ngt-group');
		const rigB = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 2, 3);
		const geoB = new BoxGeometry(4, 5, 6);
		const mat = new MeshBasicMaterial();

		@Component({
			template: `
				<ng-container *args="[geo(), mat]">
					<ngt-mesh *parent="target()" name="mesh" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtArgs, NgtParent],
		})
		class SceneGraph {
			geo = signal(geoA);
			mat = mat;
			target = signal<Group | null>(rigA);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoA);
		expect((rigA.children[0] as Mesh).material).toBe(mat);
		expect(rigB.children).toHaveLength(0);
		expect(scene.children).toHaveLength(0);

		instance.target.set(rigB);
		flush();

		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(1);
		expect((rigB.children[0] as Mesh).geometry).toBe(geoA);
		expect((rigB.children[0] as Mesh).material).toBe(mat);

		instance.target.set(null);
		flush();

		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(0);
		expect(scene.children).toHaveLength(0);

		instance.target.set(rigA);
		flush();

		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoA);
		expect((rigA.children[0] as Mesh).material).toBe(mat);

		instance.geo.set(geoB);
		flush();

		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoB);
		expect((rigA.children[0] as Mesh).material).toBe(mat);

		instance.target.set(rigB);
		flush();

		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(1);
		expect((rigB.children[0] as Mesh).geometry).toBe(geoB);
		expect((rigB.children[0] as Mesh).material).toBe(mat);

		fixture.destroy();
	});

	it('preserves constructor args across repeated inner *parent swaps and outer *args swaps on ngt-primitive', () => {
		const rigA = prepare(new Group(), 'ngt-group');
		const rigB = prepare(new Group(), 'ngt-group');
		const objA = new Mesh(new BoxGeometry(1, 1, 1));
		const objB = new Mesh(new BoxGeometry(2, 2, 2));

		@Component({
			template: `
				<ng-container *args="[obj()]">
					<ngt-primitive *parent="target()" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtArgs, NgtParent],
		})
		class SceneGraph {
			obj = signal<Mesh>(objA);
			target = signal<Group | null>(rigA);
		}

		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rigA.children).toEqual([objA]);
		expect(rigB.children).toEqual([]);

		instance.target.set(rigB);
		flush();

		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([objA]);

		instance.target.set(null);
		flush();

		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([]);

		instance.target.set(rigA);
		flush();

		expect(rigA.children).toEqual([objA]);
		expect(rigB.children).toEqual([]);

		instance.obj.set(objB);
		flush();

		expect(rigA.children).toEqual([objB]);
		expect(objA.parent).toBeNull();

		instance.target.set(rigB);
		flush();

		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([objB]);

		fixture.destroy();
	});

	it('re-seals claimed outer directive when a re-armed inner view renders nothing', () => {
		const rigA = prepare(new Group(), 'ngt-group');
		const rigB = prepare(new Group(), 'ngt-group');
		const geo = new BoxGeometry(2, 3, 4);
		const mat = new MeshBasicMaterial();

		@Component({
			template: `
				<ng-container *args="[geo, mat]">
					<ng-container *parent="target()">
						@if (show()) {
							<ngt-mesh name="inner" />
						}
					</ng-container>
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtArgs, NgtParent],
		})
		class SceneGraph {
			argsDir = viewChild.required(NgtArgs);
			geo = geo;
			mat = mat;
			target = signal<Group>(rigA);
			show = signal(false);
		}

		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rigA.children).toHaveLength(0);
		expect(instance.argsDir().validate()).toBe(false);
		expect(instance.argsDir().value).toBeNull();

		// re-arming outer *args via inner *parent swap with an empty inner view must re-seal *args
		instance.target.set(rigB);
		flush();

		expect(rigB.children).toHaveLength(0);
		expect(instance.argsDir().validate()).toBe(false);
		expect(instance.argsDir().value).toBeNull();

		// later enabling the inner content and swapping target still works cleanly
		instance.show.set(true);
		instance.target.set(rigA);
		flush();

		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geo);
		expect((rigA.children[0] as Mesh).material).toBe(mat);

		fixture.destroy();
	});

	it('shadows outer *args with inner *args and prevents a second inner child from consuming outer *args', () => {
		const outerGeo = new BoxGeometry(10, 10, 10);
		const outerMat = new MeshBasicMaterial();
		const innerGeo = new BoxGeometry(1, 2, 3);
		const innerMat = new MeshBasicMaterial();

		@Component({
			template: `
				<ng-container *args="[outerGeo, outerMat]">
					<ng-container *args="[innerGeo, innerMat]">
						<ngt-mesh name="first" />
						<ngt-mesh name="second" />
					</ng-container>
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtArgs],
		})
		class SceneGraph {
			outerGeo = outerGeo;
			outerMat = outerMat;
			innerGeo = innerGeo;
			innerMat = innerMat;
		}

		const { fixture, store } = NgtTestBed.create(SceneGraph);
		fixture.detectChanges();
		TestBed.flushEffects();

		const scene = store.snapshot.scene;
		const first = scene.getObjectByName('first') as Mesh;
		const second = scene.getObjectByName('second') as Mesh;

		expect(first).toBeInstanceOf(Mesh);
		expect(first.geometry).toBe(innerGeo);
		expect(first.material).toBe(innerMat);

		expect(second).toBeInstanceOf(Mesh);
		expect(second.geometry).not.toBe(outerGeo);
		expect(second.geometry).not.toBe(innerGeo);
		expect(second.material).not.toBe(outerMat);
		expect(second.material).not.toBe(innerMat);

		fixture.destroy();
	});
});

@Component({
	template: '',
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	imports: [NgtArgs],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class Test {
	args = viewChild(NgtArgs);
}

function createTestFixture(template: string) {
	return TestBed.overrideComponent(Test, { set: { template } }).createComponent(Test);
}
