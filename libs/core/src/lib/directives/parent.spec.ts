import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	ElementRef,
	signal,
	viewChild,
} from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NgtTestBed } from 'angular-three/testing';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D } from 'three';
import { prepare } from '../instance';
import { NGT_STORE, storeFactory } from '../store';
import { NgtArgs } from './args';
import { NgtParent } from './parent';

describe('parent', () => {
	it('should not render if value parent that is not resolved', () => {
		const fixture = createTestFixture(`<div *parent="null"></div>`);
		fixture.detectChanges();
		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(0);
	});

	it('should not render with signal parent that is not resolved', () => {
		const fixture = createTestFixture(`<div *parent="nullParent"></div>`);
		fixture.detectChanges();
		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(0);
	});

	it('should render with element ref parent', () => {
		const fixture = createTestFixture(`
<div #parent></div>
<div *parent="parent"></div>
`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(2);
	});

	it('should render with signal element ref parent', () => {
		const fixture = createTestFixture(`
<div #parent></div>
<div *parent="parentRef"></div>
`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(2);
	});

	it('should render with signal parent that resolves later', fakeAsync(() => {
		const fixture = createTestFixture(`<div *parent="signalParent"></div>`);
		fixture.detectChanges();

		tick(101);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(1);
	}));

	it('should only able to access value once ', () => {
		const fixture = createTestFixture(`
<div #parent></div>
<div *parent="parentRef"></div>
`);
		fixture.detectChanges();

		expect(fixture.debugElement.queryAll(By.css('div')).length).toEqual(2);
		const parent = fixture.componentInstance.parent();
		expect(parent?.value).toEqual(fixture.componentInstance.parentRef()?.nativeElement);
		expect(parent?.value).toEqual(null);
	});
});

describe('parent composition and shadowing', () => {
	it('composes *parent wrapping *args on ngt-mesh across independent, simultaneous, and delayed transitions', () => {
		const rigA = prepare(new Group(), 'ngt-group');
		const rigB = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);
		const geoC = new BoxGeometry(3, 3, 3);
		const geoD = new BoxGeometry(4, 4, 4);
		const mat = new MeshBasicMaterial();

		@Component({
			template: `
				<ng-container *parent="target()">
					<ngt-mesh *args="[geo(), mat]" name="mesh" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			target = signal<Group | null>(null);
			geo = signal(geoA);
			mat = mat;
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(0);
		expect(scene.children).toHaveLength(0);

		// delayed null -> rigA
		instance.target.set(rigA);
		flush();

		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoA);
		expect((rigA.children[0] as Mesh).material).toBe(mat);
		expect(scene.children).toHaveLength(0);

		// repeated independent inner *args updates
		instance.geo.set(geoB);
		flush();
		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoB);
		expect(scene.children).toHaveLength(0);

		instance.geo.set(geoC);
		flush();
		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoC);
		expect(scene.children).toHaveLength(0);

		// repeated independent outer *parent swaps
		instance.target.set(rigB);
		flush();
		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(1);
		expect((rigB.children[0] as Mesh).geometry).toBe(geoC);

		instance.target.set(rigA);
		flush();
		expect(rigB.children).toHaveLength(0);
		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoC);

		// simultaneous outer *parent and inner *args update
		instance.target.set(rigB);
		instance.geo.set(geoD);
		flush();
		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(1);
		expect((rigB.children[0] as Mesh).geometry).toBe(geoD);
		expect(scene.children).toHaveLength(0);

		// rigB -> null -> rigA
		instance.target.set(null);
		flush();
		expect(rigA.children).toHaveLength(0);
		expect(rigB.children).toHaveLength(0);
		expect(scene.children).toHaveLength(0);

		instance.target.set(rigA);
		flush();
		expect(rigB.children).toHaveLength(0);
		expect(rigA.children).toHaveLength(1);
		expect((rigA.children[0] as Mesh).geometry).toBe(geoD);

		fixture.destroy();
	});

	it('composes *parent wrapping *args on ngt-primitive across independent, simultaneous, and delayed transitions', () => {
		const rigA = prepare(new Group(), 'ngt-group');
		const rigB = prepare(new Group(), 'ngt-group');
		const objA = new Mesh(new BoxGeometry(1, 1, 1));
		const objB = new Mesh(new BoxGeometry(2, 2, 2));
		const objC = new Mesh(new BoxGeometry(3, 3, 3));

		@Component({
			template: `
				<ng-container *parent="target()">
					<ngt-primitive *args="[obj()]" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			target = signal<Group | null>(null);
			obj = signal<Mesh>(objA);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([]);
		expect(scene.children).toEqual([]);

		// null -> rigA
		instance.target.set(rigA);
		flush();
		expect(rigA.children).toEqual([objA]);

		// independent inner *args update
		instance.obj.set(objB);
		flush();
		expect(rigA.children).toEqual([objB]);
		expect(objA.parent).toBeNull();

		// independent outer *parent swap
		instance.target.set(rigB);
		flush();
		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([objB]);

		// simultaneous update
		instance.target.set(rigA);
		instance.obj.set(objC);
		flush();
		expect(rigB.children).toEqual([]);
		expect(objB.parent).toBeNull();
		expect(rigA.children).toEqual([objC]);

		// rigA -> null -> rigB
		instance.target.set(null);
		flush();
		expect(rigA.children).toEqual([]);
		expect(objC.parent).toBeNull();

		instance.target.set(rigB);
		flush();
		expect(rigA.children).toEqual([]);
		expect(rigB.children).toEqual([objC]);
		expect(scene.children).toEqual([]);

		fixture.destroy();
	});

	it('prevents grandchild *args from stealing an already-consumed ancestor *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');

		@Component({
			template: `
				<ngt-mesh *parent="rig()" name="host">
					<ngt-box-geometry *args="dims()" />
				</ngt-mesh>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = signal(rig);
			dims = signal<[number, number, number]>([1, 2, 3]);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children).toHaveLength(1);
		expect(scene.children).toHaveLength(0);
		const mesh = rig.children[0] as Mesh;
		expect(mesh.name).toBe('host');
		expect((mesh.geometry as BoxGeometry).parameters).toMatchObject({ width: 1, height: 2, depth: 3 });

		instance.dims.set([4, 5, 6]);
		flush();

		expect(rig.children).toEqual([mesh]);
		expect(scene.children).toHaveLength(0);
		expect((mesh.geometry as BoxGeometry).parameters).toMatchObject({ width: 4, height: 5, depth: 6 });

		instance.dims.set([7, 8, 9]);
		flush();

		expect(rig.children).toEqual([mesh]);
		expect(scene.children).toHaveLength(0);
		expect((mesh.geometry as BoxGeometry).parameters).toMatchObject({ width: 7, height: 8, depth: 9 });

		fixture.destroy();
	});

	it('prevents a plain sibling from stealing *parent before a claimed *args sibling flushes', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig()">
					<ngt-mesh *args="[geo()]" name="first" />
					<ngt-mesh name="plain-second" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = signal(rig);
			geo = signal(geoA);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['first']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['plain-second']);

		instance.geo.set(geoB);
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['first']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoB);
		expect(scene.children.map((c) => c.name)).toEqual(['plain-second']);

		fixture.destroy();
	});

	it('allows only the first *args sibling to claim *parent and keeps the second sibling on the root scene', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB1 = new BoxGeometry(2, 2, 2);
		const geoB2 = new BoxGeometry(3, 3, 3);

		@Component({
			template: `
				<ng-container *parent="rig()">
					<ngt-mesh *args="[geoA()]" name="first" />
					<ngt-mesh *args="[geoB()]" name="second" />
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = signal(rig);
			geoA = signal(geoA);
			geoB = signal(geoB1);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['first']);
		expect(scene.children.map((c) => c.name)).toEqual(['second']);
		expect((scene.children[0] as Mesh).geometry).toBe(geoB1);

		instance.geoB.set(geoB2);
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['first']);
		expect(scene.children.map((c) => c.name)).toEqual(['second']);
		expect((scene.children[0] as Mesh).geometry).toBe(geoB2);

		fixture.destroy();
	});

	it('handles inner @if toggles without letting an unclaimed sibling steal a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB1 = new BoxGeometry(2, 2, 2);
		const geoB2 = new BoxGeometry(3, 3, 3);

		@Component({
			template: `
				<ng-container *parent="rig()">
					@if (showA()) {
						<ngt-mesh *args="[geoA()]" name="a" />
					}
					@if (showB()) {
						<ngt-mesh *args="[geoB()]" name="b" />
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = signal(rig);
			showA = signal(true);
			showB = signal(true);
			geoA = signal(geoA);
			geoB = signal(geoB1);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		// toggle a off: releases host claim, but b was never claimed so b must stay on root scene
		instance.showA.set(false);
		flush();

		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		instance.geoB.set(geoB2);
		flush();

		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);
		expect((scene.children[0] as Mesh).geometry).toBe(geoB2);

		// toggle a back on: new *args instance re-claims the released *parent
		instance.showA.set(true);
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		fixture.destroy();
	});

	it('prevents grandchild *args in an @else branch from stealing a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const mat = new MeshBasicMaterial();

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (branchA()) {
						<ngt-mesh *args="[geoA, mat]" name="branch-a" />
					} @else {
						<ngt-mesh name="plain-else">
							<ngt-box-geometry *args="[2, 3, 4]" />
						</ngt-mesh>
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			geoA = geoA;
			mat = mat;
			branchA = signal(true);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['branch-a']);
		expect(scene.children).toHaveLength(0);

		instance.branchA.set(false);
		flush();

		expect(rig.children).toHaveLength(0);
		const plainElse = scene.getObjectByName('plain-else') as Mesh;
		expect(plainElse).toBeInstanceOf(Mesh);
		expect((plainElse.geometry as BoxGeometry).parameters).toMatchObject({ width: 2, height: 3, depth: 4 });

		// switching back to branchA still lets branch-a re-claim rig cleanly
		instance.branchA.set(true);
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['branch-a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.getObjectByName('plain-else')).toBeUndefined();

		fixture.destroy();
	});

	it('prevents recreated sibling @if slots and late nested grandchild *args from stealing a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (showA()) {
						<ngt-mesh *args="[geoA]" name="a" />
					}
					@if (showB()) {
						<ngt-mesh *args="[geoB]" name="b" />
					}
					@if (showSibling()) {
						<ngt-mesh name="sibling">
							@if (showLateGeo()) {
								<ngt-box-geometry *args="[5, 6, 7]" />
							}
						</ngt-mesh>
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			geoA = geoA;
			geoB = geoB;
			showA = signal(true);
			showB = signal(true);
			showSibling = signal(true);
			showLateGeo = signal(false);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children.map((c) => c.name)).toEqual(['b', 'sibling']);

		// hide A so *parent claim is released
		instance.showA.set(false);
		flush();
		expect(rig.children).toHaveLength(0);

		// destroy and recreate independent sibling slot B while A is hidden: B must stay on scene
		instance.showB.set(false);
		flush();
		expect(scene.getObjectByName('b')).toBeUndefined();

		instance.showB.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		expect(scene.getObjectByName('b')).toBeInstanceOf(Mesh);
		expect((scene.getObjectByName('b') as Mesh).geometry).toBe(geoB);

		// reveal a late grandchild *args inside sibling mesh while A is hidden: must attach to sibling, not rig
		instance.showLateGeo.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		const sibling = scene.getObjectByName('sibling') as Mesh;
		expect((sibling.geometry as BoxGeometry).parameters).toMatchObject({ width: 5, height: 6, depth: 7 });

		// re-show A: original slot re-claims rig
		instance.showA.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.getObjectByName('b')).toBeInstanceOf(Mesh);

		fixture.destroy();
	});

	it('switches inner @if / @else branches cleanly onto *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const objA = new Mesh(new BoxGeometry(1, 1, 1));
		const objB = new Mesh(new BoxGeometry(2, 2, 2));

		@Component({
			template: `
				<ng-container *parent="rig()">
					@if (mode() === 'a') {
						<ngt-primitive *args="[objA]" />
					} @else {
						<ngt-primitive *args="[objB]" />
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = signal(rig);
			mode = signal<'a' | 'b'>('a');
			objA = objA;
			objB = objB;
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children).toEqual([objA]);
		expect(scene.children).toEqual([]);

		instance.mode.set('b');
		flush();

		expect(objA.parent).toBeNull();
		expect(rig.children).toEqual([objB]);
		expect(scene.children).toEqual([]);

		instance.mode.set('a');
		flush();

		expect(objB.parent).toBeNull();
		expect(rig.children).toEqual([objA]);
		expect(scene.children).toEqual([]);

		fixture.destroy();
	});

	it('re-seals claimed *parent when an inner *args view renders nothing', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig()">
					<ng-container *args="[geo()]">
						@if (show()) {
							<ngt-mesh name="inside" />
						}
					</ng-container>
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			parentDir = viewChild.required(NgtParent);
			rig = signal(rig);
			geo = signal(geoA);
			show = signal(false);
		}

		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children).toHaveLength(0);
		expect(instance.parentDir().validate()).toBe(false);
		expect(instance.parentDir().value).toBeNull();

		instance.geo.set(geoB);
		flush();

		expect(rig.children).toHaveLength(0);
		expect(instance.parentDir().validate()).toBe(false);
		expect(instance.parentDir().value).toBeNull();

		fixture.destroy();
	});

	it('shadows outer *parent with inner *parent and prevents a second inner child from consuming outer *parent', () => {
		const outerRig = prepare(new Group(), 'ngt-group');
		const innerRig = prepare(new Group(), 'ngt-group');

		@Component({
			template: `
				<ng-container *parent="outerRig">
					<ng-container *parent="innerRig">
						<ngt-mesh name="first" />
						<ngt-mesh name="second" />
					</ng-container>
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent],
		})
		class SceneGraph {
			outerRig = outerRig;
			innerRig = innerRig;
		}

		const { fixture, store } = NgtTestBed.create(SceneGraph);
		fixture.detectChanges();
		TestBed.flushEffects();

		const scene = store.snapshot.scene;
		expect(innerRig.children.map((c) => c.name)).toEqual(['first']);
		expect(outerRig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['second']);

		fixture.destroy();
	});

	it('prevents a recreated sibling inside a nested @if from stealing a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (both()) {
						@if (showA()) {
							<ngt-mesh *args="[geoA()]" name="a" />
						}
						@if (showB()) {
							<ngt-mesh *args="[geoB()]" name="b" />
						}
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			both = signal(true);
			showA = signal(true);
			showB = signal(true);
			geoA = signal(geoA);
			geoB = signal(geoB);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		// hide A, then hide and recreate B inside the nested @if
		instance.showA.set(false);
		flush();
		expect(rig.children).toHaveLength(0);

		instance.showB.set(false);
		flush();
		expect(scene.getObjectByName('b')).toBeUndefined();

		instance.showB.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);
		expect((scene.getObjectByName('b') as Mesh).geometry).toBe(geoB);

		// restore A: A re-claims rig while B stays on scene
		instance.showA.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		fixture.destroy();
		geoA.dispose();
		geoB.dispose();
	});

	it('keeps the winning sibling on *parent and trailing siblings on scene across @if / @else switches and *args updates', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB1 = new BoxGeometry(2, 2, 2);
		const geoB2 = new BoxGeometry(3, 3, 3);
		const geoC = new BoxGeometry(4, 4, 4);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (usePrimary()) {
						<ngt-mesh *args="[geoA()]" name="a" />
					} @else {
						<ngt-mesh *args="[geoB()]" name="b" />
						<ngt-mesh *args="[geoC()]" name="c" />
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			usePrimary = signal(true);
			geoA = signal(geoA);
			geoB = signal(geoB1);
			geoC = signal(geoC);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children).toHaveLength(0);

		// switch A -> B/C
		instance.usePrimary.set(false);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['b']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoB1);
		expect(scene.children.map((c) => c.name)).toEqual(['c']);
		expect((scene.children[0] as Mesh).geometry).toBe(geoC);

		// mutate geoB while in @else: B stays on rig, C stays on scene
		instance.geoB.set(geoB2);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['b']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoB2);
		expect(scene.children.map((c) => c.name)).toEqual(['c']);

		// switch back to A
		instance.usePrimary.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children).toHaveLength(0);

		// switch back to B/C
		instance.usePrimary.set(false);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['b']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoB2);
		expect(scene.children.map((c) => c.name)).toEqual(['c']);
		expect((scene.children[0] as Mesh).geometry).toBe(geoC);

		fixture.destroy();
		geoA.dispose();
		geoB1.dispose();
		geoB2.dispose();
		geoC.dispose();
	});

	it('prevents a recreated sibling containing a nested @if from stealing a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (showA()) {
						<ngt-mesh *args="[geoA]" name="a" />
					}
					@if (showB()) {
						@if (nested()) {
							<ngt-mesh *args="[geoB]" name="b" />
						}
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			geoA = geoA;
			geoB = geoB;
			showA = signal(true);
			showB = signal(true);
			nested = signal(true);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		// hide A, then hide and restore B while keeping nested true
		instance.showA.set(false);
		flush();
		expect(rig.children).toHaveLength(0);

		instance.showB.set(false);
		flush();
		expect(scene.getObjectByName('b')).toBeUndefined();

		instance.showB.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);
		expect((scene.getObjectByName('b') as Mesh).geometry).toBe(geoB);

		// restore A: A re-claims rig while B stays on scene
		instance.showA.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		fixture.destroy();
		geoA.dispose();
		geoB.dispose();
	});

	it('prevents a recreated sibling containing a nested @if inside an outer @if from stealing a released *parent', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB = new BoxGeometry(2, 2, 2);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (both()) {
						@if (showA()) {
							<ngt-mesh *args="[geoA]" name="a" />
						}
						@if (showB()) {
							@if (nested()) {
								<ngt-mesh *args="[geoB]" name="b" />
							}
						}
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			geoA = geoA;
			geoB = geoB;
			both = signal(true);
			showA = signal(true);
			showB = signal(true);
			nested = signal(true);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		// hide A, then hide and restore B while keeping nested true
		instance.showA.set(false);
		flush();
		expect(rig.children).toHaveLength(0);

		instance.showB.set(false);
		flush();
		expect(scene.getObjectByName('b')).toBeUndefined();

		instance.showB.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);
		expect((scene.getObjectByName('b') as Mesh).geometry).toBe(geoB);

		// restore A: A re-claims rig while B stays on scene
		instance.showA.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b']);

		fixture.destroy();
		geoA.dispose();
		geoB.dispose();
	});

	it('allows the original owner to re-claim *parent after a rejected nested @if branch with multiple *args consumers is recreated', () => {
		const rig = prepare(new Group(), 'ngt-group');
		const geoA = new BoxGeometry(1, 1, 1);
		const geoB1 = new BoxGeometry(2, 2, 2);
		const geoB2 = new BoxGeometry(3, 3, 3);

		@Component({
			template: `
				<ng-container *parent="rig">
					@if (both()) {
						@if (showA()) {
							<ngt-mesh *args="[geoA]" name="a" />
						}
						@if (showB()) {
							<ngt-mesh *args="[geoB1]" name="b1" />
							<ngt-mesh *args="[geoB2]" name="b2" />
						}
					}
				</ng-container>
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
			imports: [NgtParent, NgtArgs],
		})
		class SceneGraph {
			rig = rig;
			geoA = geoA;
			geoB1 = geoB1;
			geoB2 = geoB2;
			both = signal(true);
			showA = signal(true);
			showB = signal(true);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const scene = store.snapshot.scene;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		flush();

		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b1', 'b2']);

		// hide A, then hide and restore B containing multiple *args consumers
		instance.showA.set(false);
		flush();
		expect(rig.children).toHaveLength(0);

		instance.showB.set(false);
		flush();
		expect(scene.children).toHaveLength(0);

		instance.showB.set(true);
		flush();
		expect(rig.children).toHaveLength(0);
		expect(scene.children.map((c) => c.name)).toEqual(['b1', 'b2']);
		expect((scene.getObjectByName('b1') as Mesh).geometry).toBe(geoB1);
		expect((scene.getObjectByName('b2') as Mesh).geometry).toBe(geoB2);

		// restore A: A cleanly re-claims rig while b1 and b2 stay on scene
		instance.showA.set(true);
		flush();
		expect(rig.children.map((c) => c.name)).toEqual(['a']);
		expect((rig.children[0] as Mesh).geometry).toBe(geoA);
		expect(scene.children.map((c) => c.name)).toEqual(['b1', 'b2']);

		fixture.destroy();
		geoA.dispose();
		geoB1.dispose();
		geoB2.dispose();
	});
});

@Component({
	template: '',
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	imports: [NgtParent],
	changeDetection: ChangeDetectionStrategy.OnPush,
	providers: [{ provide: NGT_STORE, useFactory: storeFactory }],
})
class Test {
	parent = viewChild(NgtParent);
	parentRef = viewChild<ElementRef<Object3D>>('parent');

	nullParent = () => null;
	signalParent = signal<Object3D | null>(null);

	constructor() {
		effect(() => {
			setTimeout(() => {
				this.signalParent.set(new Object3D());
			}, 100);
		});
	}
}

function createTestFixture(template: string) {
	return TestBed.overrideComponent(Test, { set: { template } }).createComponent(Test);
}
