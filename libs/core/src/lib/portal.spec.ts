import { Component, CUSTOM_ELEMENTS_SCHEMA, effect, input, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import {
	BoxGeometry,
	Group,
	type Intersection,
	Mesh,
	OrthographicCamera,
	PerspectiveCamera,
	Scene,
	Vector3,
} from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtArgs } from './directives/args';
import { createEvents } from './events';
import { getInstanceState } from './instance';
import { NgtPortal, NgtPortalAutoRender, NgtPortalImpl, type NgtPortalState } from './portal';
import { injectStore } from './store';
import type { NgtComputeFunction, NgtDomEvent, NgtState } from './types';
import type { SignalState } from './utils/signal-state';

describe('NgtPortal', () => {
	it('notifies portal-local invalidations while forwarding them to the parent', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({ selector: 'portal-invalidation-probe', template: '' })
		class PortalInvalidationProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				<ngt-portal [container]="container">
					<ng-template portalContent><portal-invalidation-probe /></ng-template>
				</ngt-portal>
			`,
			imports: [NgtPortal, PortalInvalidationProbe],
		})
		class SceneGraph {
			container = new Scene();
			portal = viewChild.required(NgtPortalImpl);
		}

		const { sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const parentInvalidate = vi.fn();
		store.update({ invalidate: parentInvalidate });
		TestBed.flushEffects();

		const portalInvalidated = vi.fn();
		const unsubscribe = instance.portal().onInvalidate(portalInvalidated);

		portalStore.snapshot.invalidate(2);
		expect(portalInvalidated).toHaveBeenCalledOnce();
		expect(parentInvalidate).toHaveBeenCalledWith(2);

		store.snapshot.invalidate();
		expect(portalInvalidated).toHaveBeenCalledOnce();

		unsubscribe();
		portalStore.snapshot.invalidate();
		expect(portalInvalidated).toHaveBeenCalledOnce();
		expect(parentInvalidate).toHaveBeenCalledTimes(3);
	});

	it('preserves a local camera projection until the portal overrides size', () => {
		let portalStore!: SignalState<NgtState>;
		const camera = new OrthographicCamera(-1, 1, 1, -1);

		@Component({ selector: 'portal-camera-probe', template: '' })
		class PortalCameraProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				<ngt-portal [container]="container" [state]="portalState()">
					<ng-template portalContent><portal-camera-probe /></ng-template>
				</ngt-portal>
			`,
			imports: [NgtPortal, PortalCameraProbe],
		})
		class SceneGraph {
			container = new Scene();
			portalState = signal<Partial<NgtPortalState>>({ camera });
		}

		const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;

		expect(portalStore.snapshot.camera).toBe(camera);
		expect([camera.left, camera.right, camera.top, camera.bottom]).toEqual([-1, 1, 1, -1]);

		instance.portalState.set({
			camera,
			size: { width: 200, height: 80, top: 0, left: 0 },
		});
		fixture.detectChanges();
		TestBed.flushEffects();

		expect([camera.left, camera.right, camera.top, camera.bottom]).toEqual([-100, 100, 40, -40]);
		fixture.destroy();
	});

	it('layers reactive parent, local, and declarative state while moving live content between containers', () => {
		let portalStore!: SignalState<NgtState>;
		let revealLateChild!: () => void;

		@Component({
			selector: 'portal-probe',
			template: `
				<ngt-group name="portal-child" />
				@if (showLateChild()) {
					<ngt-group name="late-portal-child" />
				}
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class PortalProbe {
			showLateChild = signal(false);

			constructor() {
				portalStore = injectStore();
				revealLateChild = () => this.showLateChild.set(true);
			}
		}

		const declarativeCamera = new PerspectiveCamera(40);
		@Component({
			template: `
				<ngt-group #firstContainer name="first" />
				<ngt-group #secondContainer name="second" />
				@if (showPortal()) {
					<ngt-portal [container]="useSecond() ? secondContainer : firstContainer" [state]="portalState()">
						<ng-template portalContent>
							<portal-probe />
						</ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, PortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			showPortal = signal(true);
			useSecond = signal(false);
			portalState = signal<Partial<NgtPortalState>>({
				camera: declarativeCamera,
				events: { priority: 4 },
				size: { width: 100, height: 50, top: 1, left: 2 },
			});
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const first = scene.getObjectByName('first') as Group;
		const second = scene.getObjectByName('second') as Group;
		const child = first.getObjectByName('portal-child')!;

		expect(portalStore.snapshot.camera).toBe(declarativeCamera);
		expect(portalStore.snapshot.events.priority).toBe(4);
		expect(portalStore.snapshot.size).toEqual({ width: 100, height: 50, top: 1, left: 2 });
		expect(getInstanceState(first)?.store).toBe(store);
		expect(getInstanceState(second)?.store).toBe(store);
		expect(getInstanceState(child)?.store).toBe(portalStore);

		const inheritedCamera = new PerspectiveCamera(55);
		const inheritedPerformance = { ...store.snapshot.performance, current: 0.75 };
		store.update({ camera: inheritedCamera, performance: inheritedPerformance });
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(declarativeCamera);

		instance.portalState.set({
			flat: true,
			events: { priority: 7 },
			size: { width: 200, height: 80, top: 3, left: 4 },
		});
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(inheritedCamera);
		expect(portalStore.snapshot.performance).toBe(inheritedPerformance);
		expect(portalStore.snapshot.flat).toBe(true);
		expect(portalStore.snapshot.events.priority).toBe(7);

		portalStore.snapshot.setEvents({ enabled: false });
		const localCamera = new PerspectiveCamera(65);
		portalStore.update({ camera: localCamera });
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(localCamera);
		expect(localCamera.aspect).toBe(2.5);
		expect(portalStore.snapshot.viewport.aspect).toBe(2.5);

		const nextParentCamera = new PerspectiveCamera(75);
		store.update({ camera: nextParentCamera });
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(localCamera);
		expect(portalStore.snapshot.events.enabled).toBe(false);

		const explicitCamera = new PerspectiveCamera(85);
		instance.portalState.set({ camera: explicitCamera });
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(explicitCamera);
		instance.portalState.set({});
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(portalStore.snapshot.camera).toBe(localCamera);

		instance.useSecond.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(first.getObjectByName('portal-child')).toBeUndefined();
		expect(second.getObjectByName('portal-child')).toBe(child);
		expect(getInstanceState(first)?.store).toBe(store);
		expect(getInstanceState(second)?.store).toBe(store);
		expect(getInstanceState(child)?.store).toBe(portalStore);

		revealLateChild();
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(first.getObjectByName('late-portal-child')).toBeUndefined();
		const latePortalChild = second.getObjectByName('late-portal-child');
		expect(latePortalChild).toBeDefined();
		expect(getInstanceState(latePortalChild)?.store).toBe(portalStore);

		instance.showPortal.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(second)?.store).toBe(store);
		fixture.destroy();
	});

	it('layers overlapping container ownership and restores it in either cleanup order', () => {
		let firstPortalStore!: SignalState<NgtState>;
		let secondPortalStore!: SignalState<NgtState>;
		let revealFirstChild!: () => void;

		@Component({
			selector: 'first-portal-probe',
			template: `
				@if (showChild()) {
					<ngt-group name="first-late-child" />
				}
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class FirstPortalProbe {
			showChild = signal(false);

			constructor() {
				firstPortalStore = injectStore();
				revealFirstChild = () => this.showChild.set(true);
			}
		}

		@Component({ selector: 'second-portal-probe', template: '' })
		class SecondPortalProbe {
			constructor() {
				secondPortalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (showFirst()) {
					<ngt-portal [container]="container">
						<ng-template portalContent><first-portal-probe /></ng-template>
					</ngt-portal>
				}
				@if (showSecond()) {
					<ngt-portal [container]="container">
						<ng-template portalContent><second-portal-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, FirstPortalProbe, SecondPortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			container = new Group();
			showFirst = signal(true);
			showSecond = signal(true);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const container = instance.container;
		expect(getInstanceState(container)?.store).toBe(secondPortalStore);
		revealFirstChild();
		fixture.detectChanges();
		TestBed.flushEffects();
		const firstLateChild = container.getObjectByName('first-late-child')!;
		expect(firstLateChild).toBeDefined();
		expect(getInstanceState(firstLateChild)?.store).toBe(firstPortalStore);
		expect(getInstanceState(container)?.store).toBe(secondPortalStore);

		instance.showSecond.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(container)?.store).toBe(firstPortalStore);

		instance.showSecond.set(true);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(container)?.store).toBe(secondPortalStore);

		instance.showFirst.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(container)?.store).toBe(secondPortalStore);

		instance.showSecond.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(container)?.store).toBe(store);
		fixture.destroy();
	});

	it('keeps a shared declarative container on the parent store across overlapping portals', () => {
		let firstPortalStore!: SignalState<NgtState>;
		let secondPortalStore!: SignalState<NgtState>;
		let revealFirstLate!: () => void;
		let revealSecondLate!: () => void;

		@Component({
			selector: 'first-shared-probe',
			template: `
				<ngt-group name="first-child" />
				@if (showLate()) {
					<ngt-group name="first-late" />
				}
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class FirstSharedProbe {
			showLate = signal(false);

			constructor() {
				firstPortalStore = injectStore();
				revealFirstLate = () => this.showLate.set(true);
			}
		}

		@Component({
			selector: 'second-shared-probe',
			template: `
				<ngt-group name="second-child" />
				@if (showLate()) {
					<ngt-group name="second-late" />
				}
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SecondSharedProbe {
			showLate = signal(false);

			constructor() {
				secondPortalStore = injectStore();
				revealSecondLate = () => this.showLate.set(true);
			}
		}

		@Component({
			template: `
				<ngt-group #shared name="shared" />
				@if (showFirst()) {
					<ngt-portal [container]="shared">
						<ng-template portalContent><first-shared-probe /></ng-template>
					</ngt-portal>
				}
				@if (showSecond()) {
					<ngt-portal [container]="shared">
						<ng-template portalContent><second-shared-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, FirstSharedProbe, SecondSharedProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			showFirst = signal(true);
			showSecond = signal(true);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const shared = scene.getObjectByName('shared') as Group;

		expect(getInstanceState(shared)?.store).toBe(store);
		expect(getInstanceState(shared.getObjectByName('first-child'))?.store).toBe(firstPortalStore);
		expect(getInstanceState(shared.getObjectByName('second-child'))?.store).toBe(secondPortalStore);

		revealFirstLate();
		revealSecondLate();
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(shared)?.store).toBe(store);
		expect(getInstanceState(shared.getObjectByName('first-late'))?.store).toBe(firstPortalStore);
		expect(getInstanceState(shared.getObjectByName('second-late'))?.store).toBe(secondPortalStore);

		instance.showSecond.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(shared)?.store).toBe(store);
		expect(getInstanceState(shared.getObjectByName('first-child'))?.store).toBe(firstPortalStore);

		instance.showFirst.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(shared)?.store).toBe(store);
		fixture.destroy();
	});

	it('restores a raw portal container to the parent store after teardown', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({ selector: 'raw-portal-probe', template: '' })
		class RawPortalProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (showPortal()) {
					<ngt-portal [container]="rawContainer">
						<ng-template portalContent><raw-portal-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, RawPortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			showPortal = signal(true);
			rawContainer = new Group();
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const rawContainer = instance.rawContainer;
		expect(getInstanceState(rawContainer)?.store).toBe(portalStore);

		instance.showPortal.set(false);
		fixture.detectChanges();
		TestBed.flushEffects();
		expect(getInstanceState(rawContainer)?.store).toBe(store);
		expect(getInstanceState(rawContainer)?.store).not.toBe(portalStore);
		fixture.destroy();
	});

	it('attaches and auto-renders content in a raw HUD scene after the parent scene', async () => {
		const hudCamera = new PerspectiveCamera(50);

		@Component({ selector: 'hud-camera-probe', template: '' })
		class HudCameraProbe {
			private store = injectStore();

			constructor() {
				effect((onCleanup) => {
					const previousCamera = this.store.snapshot.camera;
					this.store.update({ camera: hudCamera });
					onCleanup(() => this.store.update({ camera: previousCamera }));
				});
			}
		}

		@Component({
			template: `
				<ngt-portal [container]="hudScene" autoRender>
					<ng-template portalContent>
						<hud-camera-probe />
						<ngt-group name="hud-child" />
					</ng-template>
				</ngt-portal>
			`,
			imports: [HudCameraProbe, NgtPortal, NgtPortalAutoRender],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			hudScene = new Scene();
		}

		const { advance, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const hudScene = instance.hudScene;
		const portalStore = getInstanceState(hudScene)?.store;
		expect(hudScene.getObjectByName('hud-child')).toBeDefined();
		expect(portalStore).not.toBeNull();
		expect(portalStore?.snapshot.camera).toBe(hudCamera);
		expect(store.snapshot.internal.priority).toBe(1);

		const render = vi.spyOn(store.snapshot.gl, 'render').mockImplementation(() => undefined);
		await advance(1);

		expect(render).toHaveBeenNthCalledWith(1, store.snapshot.scene, store.snapshot.camera);
		expect(render).toHaveBeenNthCalledWith(2, hudScene, portalStore!.snapshot.camera);
	});

	it('preserves root scene store ownership when portaling into store.scene()', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({
			selector: 'root-portal-wrapped',
			template: '<ngt-group name="wrapped-portal-child" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class RootPortalWrapped {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (showLateRoot()) {
					<ngt-group name="late-root-child" />
				}
				@if (showPortal()) {
					<ngt-portal [container]="useAlt() ? altContainer : store.scene()">
						<ng-template portalContent>
							<ngt-group name="direct-portal-child" />
							<root-portal-wrapped />
							@if (showLatePortal()) {
								<ngt-group name="late-portal-child" />
							}
						</ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, RootPortalWrapped],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			store = injectStore();
			altContainer = new Group();
			showPortal = signal(false);
			useAlt = signal(false);
			showLatePortal = signal(false);
			showLateRoot = signal(false);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};

		// before portal mount
		expect(getInstanceState(scene)?.store).toBe(store);

		// mount portal targeting root store.scene()
		instance.showPortal.set(true);
		flush();

		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(scene.getObjectByName('direct-portal-child'))?.store).toBe(portalStore);
		expect(getInstanceState(scene.getObjectByName('wrapped-portal-child'))?.store).toBe(portalStore);

		// mount late portal child and late root child while portal is active
		instance.showLatePortal.set(true);
		instance.showLateRoot.set(true);
		flush();

		const latePortalChild = scene.getObjectByName('late-portal-child');
		const lateRootChild = scene.getObjectByName('late-root-child');
		expect(latePortalChild).toBeDefined();
		expect(lateRootChild).toBeDefined();
		expect(getInstanceState(latePortalChild)?.store).toBe(portalStore);
		expect(getInstanceState(lateRootChild)?.store).toBe(store);
		expect(getInstanceState(scene)?.store).toBe(store);

		// switching portal away moves only portal children; late root child stays in scene
		instance.useAlt.set(true);
		flush();

		const altContainer = instance.altContainer;
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(altContainer)?.store).toBe(portalStore);
		expect(scene.getObjectByName('direct-portal-child')).toBeUndefined();
		expect(scene.getObjectByName('wrapped-portal-child')).toBeUndefined();
		expect(scene.getObjectByName('late-portal-child')).toBeUndefined();
		expect(scene.getObjectByName('late-root-child')).toBe(lateRootChild);
		expect(getInstanceState(lateRootChild)?.store).toBe(store);
		expect(altContainer.getObjectByName('direct-portal-child')).toBeDefined();
		expect(altContainer.getObjectByName('wrapped-portal-child')).toBeDefined();
		expect(altContainer.getObjectByName('late-portal-child')).toBeDefined();
		expect(altContainer.getObjectByName('late-root-child')).toBeUndefined();

		// unmount portal
		instance.showPortal.set(false);
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(altContainer)?.store).toBe(store);
		fixture.destroy();
	});

	it('switches between owned containers and a virtual scene without hijacking or kidnapping parent children', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({
			selector: 'switch-portal-probe',
			template: '<ngt-group name="portal-payload" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SwitchPortalProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				<ngt-group #rig name="rig">
					@if (showLateRigChild()) {
						<ngt-group name="late-rig-child" />
					}
				</ngt-group>
				@if (showPortal()) {
					<ngt-portal
						[container]="target() === 'scene' ? store.scene() : target() === 'rig' ? rig : virtualScene"
					>
						<ng-template portalContent><switch-portal-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, SwitchPortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			store = injectStore();
			virtualScene = new Scene();
			target = signal<'scene' | 'rig' | 'virtual'>('scene');
			showLateRigChild = signal(false);
			showPortal = signal(true);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const rig = scene.getObjectByName('rig') as Group;
		const virtualScene = instance.virtualScene;
		const payload = scene.getObjectByName('portal-payload');

		expect(payload).toBeDefined();
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(rig)?.store).toBe(store);
		expect(getInstanceState(payload)?.store).toBe(portalStore);

		// scene -> owned rig
		instance.target.set('rig');
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(rig)?.store).toBe(store);
		expect(rig.getObjectByName('portal-payload')).toBe(payload);

		// mount a late parent child directly under rig while portal targets rig
		instance.showLateRigChild.set(true);
		flush();
		const lateRigChild = rig.getObjectByName('late-rig-child');
		expect(lateRigChild).toBeDefined();
		expect(getInstanceState(lateRigChild)?.store).toBe(store);

		// owned rig -> standalone virtual scene: lateRigChild stays in rig, virtualScene is claimed
		instance.target.set('virtual');
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(rig)?.store).toBe(store);
		expect(getInstanceState(virtualScene)?.store).toBe(portalStore);
		expect(virtualScene.getObjectByName('portal-payload')).toBe(payload);
		expect(virtualScene.getObjectByName('late-rig-child')).toBeUndefined();
		expect(rig.getObjectByName('late-rig-child')).toBe(lateRigChild);
		expect(getInstanceState(lateRigChild)?.store).toBe(store);

		// virtual scene -> back to owned rig: virtualScene restores to root store
		instance.target.set('rig');
		flush();
		expect(getInstanceState(virtualScene)?.store).toBe(store);
		expect(getInstanceState(rig)?.store).toBe(store);
		expect(rig.getObjectByName('portal-payload')).toBe(payload);
		expect(rig.getObjectByName('late-rig-child')).toBe(lateRigChild);

		// re-target previously released virtualScene: re-claims cleanly as portalStore
		instance.target.set('virtual');
		flush();
		expect(getInstanceState(virtualScene)?.store).toBe(portalStore);
		expect(virtualScene.getObjectByName('portal-payload')).toBe(payload);
		expect(rig.getObjectByName('late-rig-child')).toBe(lateRigChild);

		// teardown restores virtualScene to root store
		instance.showPortal.set(false);
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(rig)?.store).toBe(store);
		expect(getInstanceState(virtualScene)?.store).toBe(store);
		fixture.destroy();
	});

	it('preserves portalStore and moves all items cleanly on @for prepend and reorder in an owned container', () => {
		let portalStore!: SignalState<NgtState>;
		const sharedGeometry = new BoxGeometry(1, 1, 1);

		@Component({
			selector: 'portal-for-item',
			template: '<ngt-group [name]="name()" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class PortalForItem {
			name = input.required<string>();

			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				<ngt-portal [container]="useVirtual() ? virtualScene : store.scene()">
					<ng-template portalContent>
						@for (item of items(); track item) {
							<ngt-mesh [name]="'mesh-' + item" />
						}
						@for (item of items(); track item) {
							<ngt-mesh *args="[geometry]" [name]="'args-' + item" />
						}
						@for (item of items(); track item) {
							<portal-for-item [name]="'comp-' + item" />
						}
					</ng-template>
				</ngt-portal>
			`,
			imports: [NgtArgs, NgtPortal, PortalForItem],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			store = injectStore();
			geometry = sharedGeometry;
			virtualScene = new Scene();
			items = signal<string[]>(['b']);
			useVirtual = signal(false);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const childNames = (parent: Scene) => parent.children.map((child) => child.name);
		const expectAllPortalOwned = (parent: Scene, expectedOrder: string[]) => {
			expect(childNames(parent)).toEqual(expectedOrder);
			for (const name of expectedOrder) {
				const node = parent.getObjectByName(name);
				expect(node).toBeDefined();
				expect(getInstanceState(node)?.store).toBe(portalStore);
			}
		};

		expect(getInstanceState(scene)?.store).toBe(store);
		expectAllPortalOwned(scene, ['mesh-b', 'args-b', 'comp-b']);

		// prepend 'a' before 'b' across mesh, *args mesh, and child component @for blocks
		instance.items.set(['a', 'b']);
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expectAllPortalOwned(scene, ['mesh-a', 'mesh-b', 'args-a', 'args-b', 'comp-a', 'comp-b']);

		// reorder ['b', 'a']
		instance.items.set(['b', 'a']);
		flush();
		expect(getInstanceState(scene)?.store).toBe(store);
		expectAllPortalOwned(scene, ['mesh-b', 'mesh-a', 'args-b', 'args-a', 'comp-b', 'comp-a']);

		// switch container to virtualScene: all items move with zero orphans left in root scene
		instance.useVirtual.set(true);
		flush();
		const virtualScene = instance.virtualScene;
		expect(getInstanceState(scene)?.store).toBe(store);
		expect(getInstanceState(virtualScene)?.store).toBe(portalStore);
		expect(scene.children).toHaveLength(0);
		expectAllPortalOwned(virtualScene, ['mesh-b', 'mesh-a', 'args-b', 'args-a', 'comp-b', 'comp-a']);

		fixture.destroy();
		sharedGeometry.dispose();
	});

	it('treats a raw container adopted via ngt-primitive as parent-owned and guards late release', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({
			selector: 'adopted-portal-probe',
			template: '<ngt-group name="adopted-portal-child" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class AdoptedPortalProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				<ngt-primitive *args="[preAdopted]" />
				@if (showFirstPortal()) {
					<ngt-portal [container]="preAdopted">
						<ng-template portalContent><adopted-portal-probe /></ng-template>
					</ngt-portal>
				}
				@if (adoptLater()) {
					<ngt-primitive *args="[postAdopted]" />
				}
				@if (showSecondPortal()) {
					<ngt-portal [container]="postAdopted">
						<ng-template portalContent><ngt-group name="post-adopted-child" /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtArgs, NgtPortal, AdoptedPortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			preAdopted = new Group();
			postAdopted = new Group();
			showFirstPortal = signal(true);
			adoptLater = signal(false);
			showSecondPortal = signal(true);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { preAdopted, postAdopted } = instance;

		// already-adopted primitive is never hijacked by portal
		expect(preAdopted.parent).toBe(scene);
		expect(getInstanceState(preAdopted)?.store).toBe(store);
		expect(getInstanceState(preAdopted.getObjectByName('adopted-portal-child'))?.store).toBe(portalStore);

		instance.showFirstPortal.set(false);
		flush();
		expect(getInstanceState(preAdopted)?.store).toBe(store);

		// standalone container claimed first, then adopted into scene before portal teardown
		const secondPortalStore = getInstanceState(postAdopted)?.store;
		expect(secondPortalStore).toBeDefined();
		expect(secondPortalStore).not.toBe(store);

		instance.adoptLater.set(true);
		flush();
		expect(postAdopted.parent).toBe(scene);
		expect(getInstanceState(postAdopted)?.store).toBe(store);

		instance.showSecondPortal.set(false);
		flush();
		expect(postAdopted.parent).toBe(scene);
		expect(getInstanceState(postAdopted)?.store).toBe(store);
		fixture.destroy();
	});

	it('dispatches pointer events in separate root and portal layers on a shared owned container', () => {
		let portalStore!: SignalState<NgtState>;
		const calls: string[] = [];

		@Component({
			selector: 'portal-events-probe',
			template: '<ngt-mesh name="portal-mesh" (pointermove)="onPortalMove()" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class PortalEventsProbe {
			constructor() {
				portalStore = injectStore();
			}

			onPortalMove() {
				calls.push('portal');
			}
		}

		const portalCompute = vi.fn<NgtComputeFunction>((_, state) => {
			state.snapshot.raycaster.camera = state.snapshot.camera;
		});

		@Component({
			template: `
				<ngt-group #shared name="shared">
					<ngt-mesh name="root-mesh" (pointermove)="onRootMove('root')" />
					@if (showLateRoot()) {
						<ngt-mesh name="late-root-mesh" (pointermove)="onRootMove('late-root')" />
					}
				</ngt-group>
				@if (showPortal()) {
					<ngt-portal [container]="shared" [state]="portalState()">
						<ng-template portalContent><portal-events-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, PortalEventsProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			showPortal = signal(true);
			showLateRoot = signal(false);
			portalState = signal<Partial<NgtPortalState>>({
				events: { enabled: true, priority: 2, compute: portalCompute },
			});

			onRootMove(label: string) {
				calls.push(label);
			}
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const rootCompute = vi.fn<NgtComputeFunction>((_, state) => {
			state.snapshot.raycaster.camera = state.snapshot.camera;
		});
		store.update((state) => ({
			events: { ...state.events, enabled: true, priority: 1, compute: rootCompute },
		}));
		flush();

		// mount a late parent mesh under shared while the portal is active
		instance.showLateRoot.set(true);
		flush();

		const shared = scene.getObjectByName('shared') as Group;
		const rootMesh = shared.getObjectByName('root-mesh') as Mesh;
		const lateRootMesh = shared.getObjectByName('late-root-mesh') as Mesh;
		const portalMesh = shared.getObjectByName('portal-mesh') as Mesh;

		expect(getInstanceState(shared)?.store).toBe(store);
		expect(getInstanceState(rootMesh)?.store).toBe(store);
		expect(getInstanceState(lateRootMesh)?.store).toBe(store);
		expect(getInstanceState(portalMesh)?.store).toBe(portalStore);

		const rootIntersect = vi.spyOn(store.snapshot.raycaster, 'intersectObjects').mockImplementation(
			(objects) =>
				objects.map((object, index) => ({
					object,
					distance: index + 1,
					point: new Vector3(),
				})) as Intersection[],
		);
		const portalIntersect = vi.spyOn(portalStore.snapshot.raycaster, 'intersectObjects').mockImplementation(
			(objects) =>
				objects
					.filter((object) => object === portalMesh)
					.map((object) => ({
						object,
						distance: 100,
						point: new Vector3(),
					})) as Intersection[],
		);

		const domEvent = {
			offsetX: 10,
			offsetY: 10,
			pointerId: 1,
			target: document.createElement('canvas'),
		} as unknown as NgtDomEvent;
		const events = createEvents(store);

		events.handlePointer('pointermove')(domEvent);

		expect(rootCompute).toHaveBeenCalledOnce();
		expect(portalCompute).toHaveBeenCalledOnce();
		expect(rootIntersect).toHaveBeenCalledOnce();
		expect(rootIntersect).toHaveBeenCalledWith([rootMesh, lateRootMesh], true);
		expect(portalIntersect).toHaveBeenCalledOnce();
		const [portalObjects, portalRecursive] = portalIntersect.mock.calls[0];
		expect(portalRecursive).toBe(true);
		expect(portalObjects).toContain(portalMesh);
		expect(portalObjects).not.toContain(rootMesh);
		expect(portalObjects).not.toContain(lateRootMesh);
		expect(portalObjects.every((object) => getInstanceState(object)?.store === portalStore)).toBe(true);
		// portal priority (2) dispatches ahead of root priority (1) despite larger distance
		expect(calls).toEqual(['portal', 'root', 'late-root']);

		// disabling portal events suppresses only portal hits; root and late root still dispatch
		calls.length = 0;
		rootIntersect.mockClear();
		portalIntersect.mockClear();
		instance.portalState.set({
			events: { enabled: false, priority: 2, compute: portalCompute },
		});
		flush();

		events.handlePointer('pointermove')(domEvent);
		expect(portalIntersect).not.toHaveBeenCalled();
		expect(rootIntersect).toHaveBeenCalledWith([rootMesh, lateRootMesh], true);
		expect(calls).toEqual(['root', 'late-root']);

		// unmounting portal cleans up portal interactivity while leaving root meshes intact
		calls.length = 0;
		rootIntersect.mockClear();
		instance.showPortal.set(false);
		flush();

		expect(store.snapshot.internal.interaction).not.toContain(portalMesh);
		expect(store.snapshot.internal.interaction).toContain(rootMesh);
		expect(store.snapshot.internal.interaction).toContain(lateRootMesh);

		events.handlePointer('pointermove')(domEvent);
		expect(rootIntersect).toHaveBeenCalledWith([rootMesh, lateRootMesh], true);
		expect(calls).toEqual(['root', 'late-root']);
		fixture.destroy();
	});

	it('keeps root descendants revealed before a sibling portal on rootStore across raycasting and portal retargeting', () => {
		let portalStore!: SignalState<NgtState>;
		const calls: string[] = [];

		@Component({
			selector: 'root-wrapper-comp',
			template: '<ngt-mesh name="root-wrapped-mesh" (pointermove)="onRootMove()" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class RootWrapperComp {
			onRootMove() {
				calls.push('root-wrapped');
			}
		}

		@Component({
			selector: 'sibling-portal-probe',
			template: '<ngt-mesh name="portal-mesh" (pointermove)="onPortalMove()" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SiblingPortalProbe {
			constructor() {
				portalStore = injectStore();
			}

			onPortalMove() {
				calls.push('portal');
			}
		}

		const portalCompute = vi.fn<NgtComputeFunction>((_, state) => {
			state.snapshot.raycaster.camera = state.snapshot.camera;
		});

		@Component({
			template: `
				<ngt-group #rig name="rig">
					@if (showRoot()) {
						<root-wrapper-comp />
						<div>
							<ngt-group name="ordinary" />
						</div>
					}
					<ngt-portal [container]="useSecond() ? second : rig" [state]="portalState()">
						<ng-template portalContent><sibling-portal-probe /></ng-template>
					</ngt-portal>
				</ngt-group>
				<ngt-group #second name="second" />
			`,
			imports: [NgtPortal, RootWrapperComp, SiblingPortalProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			showRoot = signal(false);
			useSecond = signal(false);
			portalState = signal<Partial<NgtPortalState>>({
				events: { enabled: true, priority: 2, compute: portalCompute },
			});
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const rootCompute = vi.fn<NgtComputeFunction>((_, state) => {
			state.snapshot.raycaster.camera = state.snapshot.camera;
		});
		store.update((state) => ({
			events: { ...state.events, enabled: true, priority: 1, compute: rootCompute },
		}));
		flush();

		// reveal root component + platform wrapper BEFORE the already-mounted sibling portal
		instance.showRoot.set(true);
		flush();

		const rig = scene.getObjectByName('rig') as Group;
		const second = scene.getObjectByName('second') as Group;
		const rootWrappedMesh = rig.getObjectByName('root-wrapped-mesh') as Mesh;
		const ordinary = rig.getObjectByName('ordinary') as Group;
		const portalMesh = rig.getObjectByName('portal-mesh') as Mesh;

		expect(rootWrappedMesh).toBeDefined();
		expect(ordinary).toBeDefined();
		expect(portalMesh).toBeDefined();
		expect(getInstanceState(rootWrappedMesh)?.store).toBe(store);
		expect(getInstanceState(ordinary)?.store).toBe(store);
		expect(getInstanceState(portalMesh)?.store).toBe(portalStore);

		const rootIntersect = vi.spyOn(store.snapshot.raycaster, 'intersectObjects').mockImplementation(
			(objects) =>
				objects.map((object, index) => ({
					object,
					distance: index + 1,
					point: new Vector3(),
				})) as Intersection[],
		);
		const portalIntersect = vi.spyOn(portalStore.snapshot.raycaster, 'intersectObjects').mockImplementation(
			(objects) =>
				objects
					.filter((object) => object === portalMesh)
					.map((object) => ({
						object,
						distance: 100,
						point: new Vector3(),
					})) as Intersection[],
		);

		const domEvent = {
			offsetX: 10,
			offsetY: 10,
			pointerId: 1,
			target: document.createElement('canvas'),
		} as unknown as NgtDomEvent;
		createEvents(store).handlePointer('pointermove')(domEvent);

		expect(rootIntersect).toHaveBeenCalledWith([rootWrappedMesh], true);
		const [portalObjects] = portalIntersect.mock.calls[0];
		expect(portalObjects).toContain(portalMesh);
		expect(portalObjects).not.toContain(rootWrappedMesh);
		expect(calls).toEqual(['portal', 'root-wrapped']);

		// retarget portal to second: root descendants remain on rig while portal mesh moves
		instance.useSecond.set(true);
		flush();

		expect(rig.getObjectByName('root-wrapped-mesh')).toBe(rootWrappedMesh);
		expect(rig.getObjectByName('ordinary')).toBe(ordinary);
		expect(getInstanceState(rootWrappedMesh)?.store).toBe(store);
		expect(getInstanceState(ordinary)?.store).toBe(store);
		expect(rig.getObjectByName('portal-mesh')).toBeUndefined();
		expect(second.getObjectByName('portal-mesh')).toBe(portalMesh);
		expect(getInstanceState(portalMesh)?.store).toBe(portalStore);

		fixture.destroy();
	});

	it('moves both object and non-object portal children cleanly after ngt-primitive adoption and unmount', () => {
		let adoptedPortalStore!: SignalState<NgtState>;
		let hollowPortalStore!: SignalState<NgtState>;

		@Component({
			selector: 'adopted-move-probe',
			template: `
				<ngt-mesh name="adopted-portal-mesh" />
				<ngt-value [rawValue]="'tag'" attach="userData.tag" />
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class AdoptedMoveProbe {
			constructor() {
				adoptedPortalStore = injectStore();
			}
		}

		@Component({
			selector: 'hollow-move-probe',
			template: `
				<ngt-mesh name="hollow-portal-mesh" />
				<ngt-value [rawValue]="'hollow-tag'" attach="userData.tag" />
			`,
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class HollowMoveProbe {
			constructor() {
				hollowPortalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (adoptLive()) {
					<ngt-primitive *args="[rawLive]" />
				}
				<ngt-portal [container]="useSecondLive() ? secondLive : rawLive">
					<ng-template portalContent><adopted-move-probe /></ng-template>
				</ngt-portal>

				@if (adoptHollow()) {
					<ngt-primitive *args="[rawHollow]" />
				}
				<ngt-portal [container]="useSecondHollow() ? secondHollow : rawHollow">
					<ng-template portalContent><hollow-move-probe /></ng-template>
				</ngt-portal>
			`,
			imports: [NgtArgs, NgtPortal, AdoptedMoveProbe, HollowMoveProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawLive = new Group();
			secondLive = new Group();
			adoptLive = signal(false);
			useSecondLive = signal(false);

			rawHollow = new Group();
			secondHollow = new Group();
			adoptHollow = signal(false);
			useSecondHollow = signal(false);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawLive, secondLive, rawHollow, secondHollow } = instance;

		expect(rawLive.getObjectByName('adopted-portal-mesh')).toBeDefined();
		expect(rawLive.userData['tag']).toBe('tag');
		expect(rawHollow.getObjectByName('hollow-portal-mesh')).toBeDefined();
		expect(rawHollow.userData['tag']).toBe('hollow-tag');

		// Case 1: adopt rawLive via ngt-primitive, then retarget portal to secondLive
		instance.adoptLive.set(true);
		flush();
		expect(rawLive.parent).toBe(scene);
		expect(getInstanceState(rawLive)?.store).toBe(store);

		instance.useSecondLive.set(true);
		flush();
		expect(rawLive.getObjectByName('adopted-portal-mesh')).toBeUndefined();
		expect(rawLive.userData['tag']).toBeUndefined();
		const movedLiveMesh = secondLive.getObjectByName('adopted-portal-mesh');
		expect(movedLiveMesh).toBeDefined();
		expect(getInstanceState(movedLiveMesh)?.store).toBe(adoptedPortalStore);
		expect(secondLive.userData['tag']).toBe('tag');

		// Case 2: adopt rawHollow via ngt-primitive, unmount ngt-primitive (leaving hollow shell), then retarget portal
		instance.adoptHollow.set(true);
		flush();
		expect(rawHollow.parent).toBe(scene);

		instance.adoptHollow.set(false);
		flush();
		expect(rawHollow.parent).toBeNull();

		expect(() => {
			instance.useSecondHollow.set(true);
			flush();
		}).not.toThrow();

		expect(rawHollow.getObjectByName('hollow-portal-mesh')).toBeUndefined();
		expect(rawHollow.userData['tag']).toBeUndefined();
		const movedHollowMesh = secondHollow.getObjectByName('hollow-portal-mesh');
		expect(movedHollowMesh).toBeDefined();
		expect(getInstanceState(movedHollowMesh)?.store).toBe(hollowPortalStore);
		expect(secondHollow.userData['tag']).toBe('hollow-tag');

		// Switching back to the previously hollow rawHollow container re-prepares cleanly
		expect(() => {
			instance.useSecondHollow.set(false);
			flush();
		}).not.toThrow();
		expect(rawHollow.getObjectByName('hollow-portal-mesh')).toBe(movedHollowMesh);
		expect(rawHollow.userData['tag']).toBe('hollow-tag');
		expect(getInstanceState(rawHollow)?.store).toBe(hollowPortalStore);

		fixture.destroy();
	});

	it('restores a remounted standalone container to its current parent portal store rather than a stale root store', () => {
		let firstPortalStore!: SignalState<NgtState>;
		let outerPortalStore!: SignalState<NgtState>;
		let nestedPortalStore!: SignalState<NgtState>;

		@Component({ selector: 'first-cycle-probe', template: '' })
		class FirstCycleProbe {
			constructor() {
				firstPortalStore = injectStore();
			}
		}

		@Component({ selector: 'nested-cycle-probe', template: '' })
		class NestedCycleProbe {
			constructor() {
				nestedPortalStore = injectStore();
			}
		}

		@Component({
			selector: 'outer-portal-host',
			template: `
				@if (showNested()) {
					<ngt-portal [container]="rawGroup()">
						<ng-template portalContent><nested-cycle-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtPortal, NestedCycleProbe],
		})
		class OuterPortalHost {
			rawGroup = input.required<Group>();
			showNested = input.required<boolean>();

			constructor() {
				outerPortalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (showFirst()) {
					<ngt-portal [container]="rawGroup">
						<ng-template portalContent><first-cycle-probe /></ng-template>
					</ngt-portal>
				}
				<ngt-portal [container]="outerScene">
					<ng-template portalContent>
						<outer-portal-host [rawGroup]="rawGroup" [showNested]="showNested()" />
					</ng-template>
				</ngt-portal>
			`,
			imports: [NgtPortal, FirstCycleProbe, OuterPortalHost],
		})
		class SceneGraph {
			rawGroup = new Group();
			outerScene = new Scene();
			showFirst = signal(true);
			showNested = signal(false);
		}

		const { fixture, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup } = instance;

		// Cycle 1: mounted under root store -> teardown restores root store
		expect(getInstanceState(rawGroup)?.store).toBe(firstPortalStore);
		instance.showFirst.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		// Cycle 2: remounted inside a nested portal under outerPortalStore -> teardown restores outerPortalStore
		instance.showNested.set(true);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(nestedPortalStore);

		instance.showNested.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(outerPortalStore);
		expect(getInstanceState(rawGroup)?.store).not.toBe(store);

		fixture.destroy();
	});

	it('preserves portal child order across ngt-primitive adoption, late @if reveal, and retargeting', () => {
		@Component({
			template: `
				@if (adopt()) {
					<ngt-primitive *args="[rawGroup]" />
				}
				<ngt-portal [container]="useSecond() ? secondContainer : rawGroup">
					<ng-template portalContent>
						<ngt-mesh name="a" />
						@if (showB()) {
							<ngt-mesh name="b" />
						}
					</ng-template>
				</ngt-portal>
			`,
			imports: [NgtArgs, NgtPortal],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawGroup = new Group();
			secondContainer = new Group();
			adopt = signal(false);
			showB = signal(false);
			useSecond = signal(false);
		}

		const { fixture, scene, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup, secondContainer } = instance;

		expect(rawGroup.children.map((c) => c.name)).toEqual(['a']);

		// adopt rawGroup via ngt-primitive, then reveal trailing @if portal mesh B
		instance.adopt.set(true);
		flush();
		expect(rawGroup.parent).toBe(scene);

		instance.showB.set(true);
		flush();
		expect(rawGroup.children.map((c) => c.name)).toEqual(['a', 'b']);

		// retarget portal to secondContainer: child order must remain ['a', 'b']
		instance.useSecond.set(true);
		flush();
		expect(rawGroup.children).toHaveLength(0);
		expect(secondContainer.children.map((c) => c.name)).toEqual(['a', 'b']);

		fixture.destroy();
	});

	it('re-claims an active hollow container when portal state updates without retargeting', () => {
		let portalStore!: SignalState<NgtState>;

		@Component({
			selector: 'hollow-reclaim-probe',
			template: '<ngt-mesh name="payload" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class HollowReclaimProbe {
			constructor() {
				portalStore = injectStore();
			}
		}

		@Component({
			template: `
				@if (adopt()) {
					<ngt-primitive *args="[rawGroup]" />
				}
				@if (showPortal()) {
					<ngt-portal [container]="rawGroup" [state]="portalState()">
						<ng-template portalContent><hollow-reclaim-probe /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtArgs, NgtPortal, HollowReclaimProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawGroup = new Group();
			adopt = signal(false);
			showPortal = signal(true);
			portalState = signal<Partial<NgtPortalState>>({});
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup } = instance;

		expect(getInstanceState(rawGroup)?.store).toBe(portalStore);

		// adopt and unmount rawGroup via ngt-primitive, leaving a hollow shell
		instance.adopt.set(true);
		flush();
		expect(rawGroup.parent).toBe(scene);
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		instance.adopt.set(false);
		flush();
		expect(rawGroup.parent).toBeNull();

		// update portal [state] without changing [container]: re-prepares and re-claims rawGroup
		instance.portalState.set({ size: { width: 320, height: 180, top: 0, left: 0 } });
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(portalStore);

		// tearing down portal restores rawGroup to parent store
		instance.showPortal.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		fixture.destroy();
	});

	it('re-claims overlapping portals on a hollow container and restores root store when tearing down A then B', () => {
		let storeA!: SignalState<NgtState>;
		let storeB!: SignalState<NgtState>;

		@Component({
			selector: 'overlap-hollow-probe-a1',
			template: '<ngt-mesh name="payload-a" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OverlapHollowProbeA {
			constructor() {
				storeA = injectStore();
			}
		}

		@Component({
			selector: 'overlap-hollow-probe-b1',
			template: '<ngt-mesh name="payload-b" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OverlapHollowProbeB {
			constructor() {
				storeB = injectStore();
			}
		}

		@Component({
			template: `
				@if (adopt()) {
					<ngt-primitive *args="[rawGroup]" />
				}
				@if (showA()) {
					<ngt-portal [container]="rawGroup" [state]="stateA()">
						<ng-template portalContent><overlap-hollow-probe-a1 /></ng-template>
					</ngt-portal>
				}
				@if (showB()) {
					<ngt-portal [container]="rawGroup">
						<ng-template portalContent><overlap-hollow-probe-b1 /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtArgs, NgtPortal, OverlapHollowProbeA, OverlapHollowProbeB],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawGroup = new Group();
			adopt = signal(false);
			showA = signal(true);
			showB = signal(true);
			stateA = signal<Partial<NgtPortalState>>({});
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup } = instance;

		expect(storeA).not.toBe(storeB);
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// adopt and unmount rawGroup via ngt-primitive, leaving a hollow shell
		instance.adopt.set(true);
		flush();
		expect(rawGroup.parent).toBe(scene);
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		instance.adopt.set(false);
		flush();
		expect(rawGroup.parent).toBeNull();

		// update only portal A's [state] size: re-prepares and re-claims for both active portals
		instance.stateA.set({ size: { width: 320, height: 180, top: 0, left: 0 } });
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// destroying A leaves B's store intact
		instance.showA.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// destroying B restores rootStore
		instance.showB.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		fixture.destroy();
	});

	it('re-claims overlapping portals on a hollow container and restores root store when tearing down B then A', () => {
		let storeA!: SignalState<NgtState>;
		let storeB!: SignalState<NgtState>;

		@Component({
			selector: 'overlap-hollow-probe-a2',
			template: '<ngt-mesh name="payload-a" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OverlapHollowProbeA {
			constructor() {
				storeA = injectStore();
			}
		}

		@Component({
			selector: 'overlap-hollow-probe-b2',
			template: '<ngt-mesh name="payload-b" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class OverlapHollowProbeB {
			constructor() {
				storeB = injectStore();
			}
		}

		@Component({
			template: `
				@if (adopt()) {
					<ngt-primitive *args="[rawGroup]" />
				}
				@if (showA()) {
					<ngt-portal [container]="rawGroup" [state]="stateA()">
						<ng-template portalContent><overlap-hollow-probe-a2 /></ng-template>
					</ngt-portal>
				}
				@if (showB()) {
					<ngt-portal [container]="rawGroup">
						<ng-template portalContent><overlap-hollow-probe-b2 /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtArgs, NgtPortal, OverlapHollowProbeA, OverlapHollowProbeB],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawGroup = new Group();
			adopt = signal(false);
			showA = signal(true);
			showB = signal(true);
			stateA = signal<Partial<NgtPortalState>>({});
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup } = instance;

		expect(storeA).not.toBe(storeB);
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// adopt and unmount rawGroup via ngt-primitive, leaving a hollow shell
		instance.adopt.set(true);
		flush();
		expect(rawGroup.parent).toBe(scene);
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		instance.adopt.set(false);
		flush();
		expect(rawGroup.parent).toBeNull();

		// update only portal A's [state] size: re-prepares and re-claims for both active portals
		instance.stateA.set({ size: { width: 320, height: 180, top: 0, left: 0 } });
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// destroying B leaves A's store intact
		instance.showB.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(storeA);

		// destroying A restores rootStore
		instance.showA.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		fixture.destroy();
	});

	it('rebinds an existing active portal on a hollow container when a newly mounted portal claims it first', () => {
		let storeA!: SignalState<NgtState>;
		let storeB!: SignalState<NgtState>;

		@Component({
			selector: 'late-peer-hollow-probe-a',
			template: '<ngt-mesh name="payload-a" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class LatePeerHollowProbeA {
			constructor() {
				storeA = injectStore();
			}
		}

		@Component({
			selector: 'late-peer-hollow-probe-b',
			template: '<ngt-mesh name="payload-b" />',
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class LatePeerHollowProbeB {
			constructor() {
				storeB = injectStore();
			}
		}

		@Component({
			template: `
				@if (adopt()) {
					<ngt-primitive *args="[rawGroup]" />
				}
				@if (showA()) {
					<ngt-portal [container]="rawGroup">
						<ng-template portalContent><late-peer-hollow-probe-a /></ng-template>
					</ngt-portal>
				}
				@if (showB()) {
					<ngt-portal [container]="rawGroup">
						<ng-template portalContent><late-peer-hollow-probe-b /></ng-template>
					</ngt-portal>
				}
			`,
			imports: [NgtArgs, NgtPortal, LatePeerHollowProbeA, LatePeerHollowProbeB],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			rawGroup = new Group();
			adopt = signal(false);
			showA = signal(true);
			showB = signal(false);
		}

		const { fixture, scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph);
		const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
		const flush = () => {
			fixture.detectChanges();
			TestBed.flushEffects();
		};
		const { rawGroup } = instance;

		expect(getInstanceState(rawGroup)?.store).toBe(storeA);

		// adopt and unmount rawGroup via ngt-primitive, leaving a hollow shell while A stays active
		instance.adopt.set(true);
		flush();
		expect(rawGroup.parent).toBe(scene);
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		instance.adopt.set(false);
		flush();
		expect(rawGroup.parent).toBeNull();

		// mount newly created portal B without updating A: re-prepares rawGroup and rebinds A before claiming B
		instance.showB.set(true);
		flush();
		expect(storeB).not.toBe(storeA);
		expect(getInstanceState(rawGroup)?.store).toBe(storeB);

		// destroying B while A remains active restores storeA
		instance.showB.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(storeA);

		// destroying A afterward restores rootStore
		instance.showA.set(false);
		flush();
		expect(getInstanceState(rawGroup)?.store).toBe(store);

		fixture.destroy();
	});
});
