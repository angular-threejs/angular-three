import { Component, CUSTOM_ELEMENTS_SCHEMA, ElementRef, Injector, input, signal, viewChild } from '@angular/core';
import { extend, injectStore, NGT_STORE } from 'angular-three';
import { NgtTestBed } from 'angular-three/testing';
import * as THREE from 'three';
import { BoxGeometry, Mesh, MeshBasicMaterial } from 'three';
import { vi } from 'vitest';
import { NgtsHUD, NgtsHUDImpl } from './hud';

describe(NgtsHUDImpl.name, () => {
	afterEach(() => vi.restoreAllMocks());

	it('creates a dedicated virtual scene and renders projected content with container and injector context', () => {
		let childStoreScene: THREE.Scene | undefined;

		@Component({
			selector: 'test-hud-probe',
			template: ``,
		})
		class HudProbe {
			container = input<THREE.Scene>();
			injector = input<Injector>();

			constructor() {
				const store = injectStore();
				childStoreScene = store.snapshot.scene;
			}
		}

		@Component({
			template: `
				<ngts-hud>
					<ng-template hudContent let-container="container" let-injector="injector">
						<test-hud-probe [container]="container" [injector]="injector" />
						<ngt-mesh #hudMesh>
							<ngt-box-geometry />
							<ngt-mesh-basic-material color="orange" />
						</ngt-mesh>
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD, HudProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			hud = viewChild.required(NgtsHUDImpl);
			probe = viewChild.required(HudProbe);
			hudMesh = viewChild.required<ElementRef<THREE.Mesh>>('hudMesh');

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, scene, store } = NgtTestBed.create(SceneGraph);
		const hud = sceneGraphComponentRef.instance.hud();
		const probe = sceneGraphComponentRef.instance.probe();
		const hudMesh = sceneGraphComponentRef.instance.hudMesh().nativeElement;

		const capturedContainer = probe.container();
		const capturedInjector = probe.injector();

		expect(hud.virtualScene).toBeInstanceOf(THREE.Scene);
		expect(hud.virtualScene.name).toMatch(/^ngts-hud-virtual-scene-\d+$/);
		expect(hud.virtualScene).not.toBe(scene);

		expect(capturedContainer).toBe(hud.virtualScene);
		expect(capturedInjector).toBeDefined();
		expect(capturedInjector?.get(NGT_STORE)).not.toBe(store);
		expect(capturedInjector?.get(NGT_STORE).snapshot.scene).toBe(hud.virtualScene);
		expect(childStoreScene).toBe(hud.virtualScene);

		expect(hud.virtualScene.children).toContain(hudMesh);
		expect(scene.children).not.toContain(hudMesh);
	});

	it('renders main scene, clears depth, and renders primary HUD on priority 1; stacked priority 2 skips parent render', async () => {
		@Component({
			template: `
				<ngts-hud #hud1>
					<ng-template hudContent>
						<ngt-mesh>
							<ngt-box-geometry />
							<ngt-mesh-basic-material />
						</ngt-mesh>
					</ng-template>
				</ngts-hud>

				<ngts-hud #hud2 [renderPriority]="2">
					<ng-template hudContent>
						<ngt-mesh>
							<ngt-box-geometry />
							<ngt-mesh-basic-material />
						</ngt-mesh>
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			hud1 = viewChild.required<NgtsHUDImpl>('hud1');
			hud2 = viewChild.required<NgtsHUDImpl>('hud2');

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, scene, store, advance } = NgtTestBed.create(SceneGraph);
		const hud1 = sceneGraphComponentRef.instance.hud1();
		const hud2 = sceneGraphComponentRef.instance.hud2();
		const gl = store.snapshot.gl;

		const calls: Array<string> = [];
		vi.spyOn(gl, 'render').mockImplementation((renderedScene) => {
			if (renderedScene === scene) calls.push('render:main');
			else if (renderedScene === hud1.virtualScene) calls.push('render:hud1');
			else if (renderedScene === hud2.virtualScene) calls.push('render:hud2');
			else calls.push('render:other');
		});
		vi.spyOn(gl, 'clearDepth').mockImplementation(() => {
			calls.push('clearDepth');
		});

		await advance(1);

		expect(calls).toEqual(['render:main', 'clearDepth', 'render:hud1', 'clearDepth', 'render:hud2']);
	});

	it('sets portal events.priority to renderPriority + 1 and updates reactively', () => {
		@Component({
			selector: 'test-portal-store-probe',
			template: ``,
		})
		class PortalStoreProbe {
			portalStore = injectStore();
		}

		@Component({
			template: `
				<ngts-hud [renderPriority]="priority()">
					<ng-template hudContent>
						<test-portal-store-probe />
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD, PortalStoreProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			priority = signal(1);
			hud = viewChild.required(NgtsHUDImpl);
			probe = viewChild.required(PortalStoreProbe);
		}

		const { sceneGraphComponentRef, fixture } = NgtTestBed.create(SceneGraph);
		const probe = sceneGraphComponentRef.instance.probe();

		expect(probe.portalStore.snapshot.events.priority).toBe(2);

		sceneGraphComponentRef.instance.priority.set(3);
		fixture.detectChanges();

		expect(sceneGraphComponentRef.instance.hud().renderPriority()).toBe(3);
		expect(probe.portalStore.snapshot.events.priority).toBe(4);
	});

	it('clamps renderPriority <= 0 to 1', () => {
		@Component({
			selector: 'test-portal-store-probe',
			template: ``,
		})
		class PortalStoreProbe {
			portalStore = injectStore();
		}

		@Component({
			template: `
				<ngts-hud [renderPriority]="priority()">
					<ng-template hudContent>
						<test-portal-store-probe />
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD, PortalStoreProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			priority = signal(0);
			hud = viewChild.required(NgtsHUDImpl);
			probe = viewChild.required(PortalStoreProbe);
		}

		const { sceneGraphComponentRef, fixture, store } = NgtTestBed.create(SceneGraph);
		const hud = sceneGraphComponentRef.instance.hud();
		const probe = sceneGraphComponentRef.instance.probe();

		expect(hud.renderPriority()).toBe(1);
		expect(probe.portalStore.snapshot.events.priority).toBe(2);
		expect(store.snapshot.internal.subscribers[0]?.priority).toBe(1);

		sceneGraphComponentRef.instance.priority.set(-5);
		fixture.detectChanges();

		expect(hud.renderPriority()).toBe(1);
		expect(probe.portalStore.snapshot.events.priority).toBe(2);
		expect(store.snapshot.internal.subscribers[0]?.priority).toBe(1);
	});

	it('preserves parent events.enabled when parent toggles event enablement', () => {
		@Component({
			selector: 'test-portal-store-probe',
			template: ``,
		})
		class PortalStoreProbe {
			portalStore = injectStore();
		}

		@Component({
			template: `
				<ngts-hud>
					<ng-template hudContent>
						<test-portal-store-probe />
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD, PortalStoreProbe],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			probe = viewChild.required(PortalStoreProbe);
		}

		const { sceneGraphComponentRef, fixture, store } = NgtTestBed.create(SceneGraph);
		const probe = sceneGraphComponentRef.instance.probe();

		expect(store.snapshot.events.enabled).toBe(true);
		expect(probe.portalStore.snapshot.events.enabled).toBe(true);

		store.snapshot.setEvents({ enabled: false });
		fixture.detectChanges();

		expect(probe.portalStore.snapshot.events.enabled).toBe(false);

		store.snapshot.setEvents({ enabled: true });
		fixture.detectChanges();

		expect(probe.portalStore.snapshot.events.enabled).toBe(true);
	});

	it('disposes virtualScene when NgtsHUD is destroyed', () => {
		@Component({
			template: `
				<ngts-hud>
					<ng-template hudContent>
						<ngt-mesh>
							<ngt-box-geometry />
							<ngt-mesh-basic-material />
						</ngt-mesh>
					</ng-template>
				</ngts-hud>
			`,
			imports: [NgtsHUD],
			schemas: [CUSTOM_ELEMENTS_SCHEMA],
		})
		class SceneGraph {
			hud = viewChild.required(NgtsHUDImpl);

			constructor() {
				extend({ Mesh, BoxGeometry, MeshBasicMaterial });
			}
		}

		const { sceneGraphComponentRef, destroy } = NgtTestBed.create(SceneGraph);
		const virtualScene = sceneGraphComponentRef.instance.hud().virtualScene as THREE.Scene & {
			dispose?: () => void;
		};

		const disposeSpy = vi.fn();
		virtualScene.dispose = disposeSpy;

		destroy();

		expect(disposeSpy).toHaveBeenCalledTimes(1);
	});
});
