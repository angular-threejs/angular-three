import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	inject,
	input,
	signal,
	viewChild,
	viewChildren,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgtTestBed } from 'angular-three/testing';
import {
	BoxGeometry,
	BufferGeometry,
	Group,
	InstancedMesh,
	Line,
	LineBasicMaterial,
	LineLoop,
	LineSegments,
	Mesh,
	MeshBasicMaterial,
	Object3D,
	PointLight,
	Points,
	PointsMaterial,
	SkinnedMesh,
} from 'three';
import { extend } from '../renderer/catalogue';
import { NgtArgs } from './args';
import { NgtSelect, NgtSelection, NgtSelectionApi } from './selection';

describe('NgtSelection', () => {
	describe('disabled-context cleanup', () => {
		it('toggles [selection] true -> false -> true yielding N -> 0 -> N with zero duplicates for direct and group selections', () => {
			@Component({
				template: `
					<ngt-group [selection]="enabled()">
						<ngt-mesh name="direct" select />
						<ngt-group select>
							<ngt-mesh name="childA" />
							<ngt-mesh name="childB" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				enabled = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const direct = scene.getObjectByName('direct') as Mesh;
			const childA = scene.getObjectByName('childA') as Mesh;
			const childB = scene.getObjectByName('childB') as Mesh;
			const api = instance.api();

			expect(api.selected()).toHaveLength(3);
			expect(api.selected()).toEqual(expect.arrayContaining([direct, childA, childB]));

			instance.enabled.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toHaveLength(3);
			expect(api.selected()).toEqual(expect.arrayContaining([direct, childA, childB]));

			instance.enabled.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toHaveLength(3);
			expect(api.selected()).toEqual(expect.arrayContaining([direct, childA, childB]));

			fixture.destroy();
		});

		it('does not resurrect a selected object destroyed via @if while [selection]="false"', () => {
			@Component({
				template: `
					<ngt-group [selection]="enabled()">
						@if (showTransient()) {
							<ngt-mesh name="transient" select />
						}
						<ngt-mesh name="kept" select />
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				enabled = signal(true);
				showTransient = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const transient = scene.getObjectByName('transient') as Mesh;
			const kept = scene.getObjectByName('kept') as Mesh;
			const api = instance.api();

			expect(api.selected()).toHaveLength(2);
			expect(api.selected()).toEqual(expect.arrayContaining([transient, kept]));

			instance.enabled.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.showTransient.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toEqual([kept]);

			fixture.destroy();
		});

		it('removes claim when [select]="false" is toggled while [selection]="false"', () => {
			@Component({
				template: `
					<ngt-group [selection]="enabled()">
						<ngt-mesh name="toggleable" [select]="meshSelected()" />
						<ngt-mesh name="kept" select />
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				enabled = signal(true);
				meshSelected = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const toggleable = scene.getObjectByName('toggleable') as Mesh;
			const kept = scene.getObjectByName('kept') as Mesh;
			const api = instance.api();

			expect(api.selected()).toEqual([toggleable, kept]);

			instance.enabled.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.meshSelected.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toEqual([kept]);

			fixture.destroy();
		});

		it('persists manual api.update() removals and additions performed while [selection]="false"', () => {
			@Component({
				template: `
					<ngt-group [selection]="enabled()" />
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				enabled = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			const meshA = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			const meshB = new Mesh(new BoxGeometry(), new MeshBasicMaterial());

			api.update((prev) => [...prev, meshA]);
			flush();
			expect(api.selected()).toEqual([meshA]);

			instance.enabled.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			api.update((prev) => prev.filter((x) => x !== meshA));
			flush();

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(false);
			flush();
			api.update((prev) => [...prev, meshB]);
			flush();
			expect(api.selected()).toEqual([]);

			instance.enabled.set(true);
			flush();
			expect(api.selected()).toEqual([meshB]);

			fixture.destroy();
		});
	});

	describe('broadened direct-host selector and subtree duck-typing', () => {
		it('supports direct select on Mesh, InstancedMesh, SkinnedMesh, Line, LineSegments, LineLoop, Points, Group, and Object3D', () => {
			const boxGeo = new BoxGeometry();
			const meshMat = new MeshBasicMaterial();
			const lineGeo = new BufferGeometry();
			const lineMat = new LineBasicMaterial();
			const pointsGeo = new BufferGeometry();
			const pointsMat = new PointsMaterial();

			@Component({
				template: `
					<ngt-group selection>
						<ngt-mesh name="mesh" select />
						<ngt-instanced-mesh
							*args="[boxGeo, meshMat, 2]"
							name="instanced"
							[select]="instancedSelected()"
						/>
						<ngt-skinned-mesh *args="[boxGeo, meshMat]" name="skinned" select />
						<ngt-line *args="[lineGeo, lineMat]" name="line" select />
						<ngt-line-segments *args="[lineGeo, lineMat]" name="lineSegments" select />
						<ngt-line-loop *args="[lineGeo, lineMat]" name="lineLoop" select />
						<ngt-points *args="[pointsGeo, pointsMat]" name="points" select />
						<ngt-group name="group" select>
							<ngt-mesh name="groupChild" />
							<ngt-point-light name="groupLight" />
						</ngt-group>
						<ngt-object3D name="obj3d" select>
							<ngt-mesh name="obj3dChild" />
						</ngt-object3D>
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				boxGeo = boxGeo;
				meshMat = meshMat;
				lineGeo = lineGeo;
				lineMat = lineMat;
				pointsGeo = pointsGeo;
				pointsMat = pointsMat;
				instancedSelected = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const mesh = scene.getObjectByName('mesh') as Mesh;
			const instanced = scene.getObjectByName('instanced') as InstancedMesh;
			const skinned = scene.getObjectByName('skinned') as SkinnedMesh;
			const line = scene.getObjectByName('line') as Line;
			const lineSegments = scene.getObjectByName('lineSegments') as LineSegments;
			const lineLoop = scene.getObjectByName('lineLoop') as LineLoop;
			const points = scene.getObjectByName('points') as Points;
			const group = scene.getObjectByName('group') as Group;
			const groupChild = scene.getObjectByName('groupChild') as Mesh;
			const groupLight = scene.getObjectByName('groupLight') as PointLight;
			const obj3d = scene.getObjectByName('obj3d') as Object3D;
			const obj3dChild = scene.getObjectByName('obj3dChild') as Mesh;

			expect(instanced).toBeInstanceOf(InstancedMesh);
			expect(skinned).toBeInstanceOf(SkinnedMesh);
			expect(line).toBeInstanceOf(Line);
			expect(lineSegments).toBeInstanceOf(LineSegments);
			expect(lineLoop).toBeInstanceOf(LineLoop);
			expect(points).toBeInstanceOf(Points);

			const api = instance.api();
			expect(api.selected()).toHaveLength(9);
			expect(api.selected()).toEqual(
				expect.arrayContaining([
					mesh,
					instanced,
					skinned,
					line,
					lineSegments,
					lineLoop,
					points,
					groupChild,
					obj3dChild,
				]),
			);
			expect(api.selected()).not.toContain(group);
			expect(api.selected()).not.toContain(groupLight);
			expect(api.selected()).not.toContain(obj3d);

			instance.instancedSelected.set(false);
			flush();
			expect(api.selected()).toHaveLength(8);
			expect(api.selected()).not.toContain(instanced);

			fixture.destroy();
		});

		it('selects unprepared GLTF-like descendants inside ngt-primitive while skipping non-selectable objects', () => {
			const gltfRoot = new Group();
			const rawMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			const rawLine = new Line(new BufferGeometry(), new LineBasicMaterial());
			const rawPoints = new Points(new BufferGeometry(), new PointsMaterial());
			const rawLight = new PointLight();
			const rawContainer = new Object3D();
			const nestedMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			rawContainer.add(nestedMesh);
			gltfRoot.add(rawMesh, rawLine, rawPoints, rawLight, rawContainer);

			@Component({
				template: `
					<ngt-group selection>
						<ngt-primitive *args="[gltfRoot]" select />
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				gltfRoot = gltfRoot;
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const selected = instance.api().selected();
			expect(selected).toHaveLength(4);
			expect(selected).toEqual(expect.arrayContaining([rawMesh, rawLine, rawPoints, nestedMesh]));
			expect(selected).not.toContain(gltfRoot);
			expect(selected).not.toContain(rawLight);
			expect(selected).not.toContain(rawContainer);

			fixture.destroy();
		});

		it('supports custom extend()-ed Mesh subclasses', () => {
			class CustomSelectionMesh extends Mesh {}
			const cleanup = extend({ CustomSelectionMesh });

			try {
				@Component({
					template: `
						<ngt-group selection>
							<ngt-custom-selection-mesh name="custom" select />
						</ngt-group>
					`,
					imports: [NgtSelection],
					schemas: [CUSTOM_ELEMENTS_SCHEMA],
					changeDetection: ChangeDetectionStrategy.OnPush,
				})
				class SceneGraph {
					api = viewChild.required(NgtSelectionApi);
				}

				const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
				const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
				const flush = () => {
					fixture.detectChanges();
					TestBed.flushEffects();
				};
				flush();

				const custom = scene.getObjectByName('custom');
				expect(custom).toBeInstanceOf(CustomSelectionMesh);
				expect(instance.api().selected()).toEqual([custom]);

				fixture.destroy();
			} finally {
				cleanup();
			}
		});

		it('selects both host mesh and selectable children on <ngt-mesh select> while skipping non-selectable objects', () => {
			const lineGeo = new BufferGeometry();
			const lineMat = new LineBasicMaterial();
			const pointsGeo = new BufferGeometry();
			const pointsMat = new PointsMaterial();

			@Component({
				template: `
					<ngt-group selection>
						<ngt-mesh name="hostMesh" select>
							<ngt-mesh name="childMesh" />
							<ngt-line *args="[lineGeo, lineMat]" name="childLine" />
							<ngt-points *args="[pointsGeo, pointsMat]" name="childPoints" />
							<ngt-group name="childGroup" />
							<ngt-point-light name="childLight" />
							<ngt-object3D name="childObj3d" />
						</ngt-mesh>
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				lineGeo = lineGeo;
				lineMat = lineMat;
				pointsGeo = pointsGeo;
				pointsMat = pointsMat;
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const hostMesh = scene.getObjectByName('hostMesh') as Mesh;
			const childMesh = scene.getObjectByName('childMesh') as Mesh;
			const childLine = scene.getObjectByName('childLine') as Line;
			const childPoints = scene.getObjectByName('childPoints') as Points;
			const childGroup = scene.getObjectByName('childGroup') as Group;
			const childLight = scene.getObjectByName('childLight') as PointLight;
			const childObj3d = scene.getObjectByName('childObj3d') as Object3D;

			const selected = instance.api().selected();
			expect(selected).toHaveLength(4);
			expect(selected).toEqual(expect.arrayContaining([hostMesh, childMesh, childLine, childPoints]));
			expect(selected).not.toContain(childGroup);
			expect(selected).not.toContain(childLight);
			expect(selected).not.toContain(childObj3d);

			fixture.destroy();
		});

		it('does not throw or warn on <input (select)="onSelect()"> without an ancestor NgtSelectionApi', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

			try {
				@Component({
					template: `
						<input (select)="onSelect()" />
					`,
					imports: [NgtSelection],
					changeDetection: ChangeDetectionStrategy.OnPush,
				})
				class DomHost {
					selectCount = 0;
					onSelect() {
						this.selectCount++;
					}
				}

				const fixture = TestBed.createComponent(DomHost);
				const flush = () => {
					fixture.detectChanges();
					TestBed.flushEffects();
				};
				flush();

				const inputEl = fixture.nativeElement.querySelector('input') as HTMLInputElement;
				inputEl.dispatchEvent(new Event('select'));
				flush();

				expect(fixture.componentInstance.selectCount).toBe(1);
				expect(warnSpy).not.toHaveBeenCalled();

				fixture.destroy();
			} finally {
				warnSpy.mockRestore();
			}
		});

		it('warns once in dev mode for truthy select on a non-Object3D host', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

			try {
				@Component({
					template: `
						<div [select]="active()"></div>
					`,
					imports: [NgtSelection],
					changeDetection: ChangeDetectionStrategy.OnPush,
				})
				class DomHost {
					active = signal(true);
				}

				const fixture = TestBed.createComponent(DomHost);
				const flush = () => {
					fixture.detectChanges();
					TestBed.flushEffects();
				};
				flush();

				expect(warnSpy).toHaveBeenCalledTimes(1);
				expect(warnSpy.mock.calls[0][0]).toContain('Object3D');

				fixture.componentInstance.active.set(false);
				flush();
				fixture.componentInstance.active.set(true);
				flush();

				expect(warnSpy).toHaveBeenCalledTimes(1);

				fixture.destroy();
			} finally {
				warnSpy.mockRestore();
			}
		});

		it('warns once in dev mode for truthy selectExclude on a non-Object3D host', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

			try {
				@Component({
					template: `
						<div [selectExclude]="excluded()"></div>
					`,
					imports: [NgtSelection],
					changeDetection: ChangeDetectionStrategy.OnPush,
				})
				class DomHost {
					excluded = signal(true);
				}

				const fixture = TestBed.createComponent(DomHost);
				const flush = () => {
					fixture.detectChanges();
					TestBed.flushEffects();
				};
				flush();

				expect(warnSpy).toHaveBeenCalledTimes(1);
				expect(warnSpy.mock.calls[0][0]).toContain('Object3D');

				fixture.componentInstance.excluded.set(false);
				flush();
				fixture.componentInstance.excluded.set(true);
				flush();

				expect(warnSpy).toHaveBeenCalledTimes(1);

				fixture.destroy();
			} finally {
				warnSpy.mockRestore();
			}
		});

		it('warns once in dev mode when truthy select is used on an Object3D host without an ancestor NgtSelectionApi', () => {
			const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

			try {
				@Component({
					template: `
						<ngt-mesh [select]="active()" />
					`,
					imports: [NgtSelection],
					schemas: [CUSTOM_ELEMENTS_SCHEMA],
					changeDetection: ChangeDetectionStrategy.OnPush,
				})
				class SceneGraph {
					active = signal(false);
				}

				const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
				const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
				const flush = () => {
					fixture.detectChanges();
					TestBed.flushEffects();
				};
				flush();

				const ngtWarnings = () =>
					warnSpy.mock.calls.filter(([msg]) => typeof msg === 'string' && msg.includes('NgtSelect'));

				expect(ngtWarnings()).toHaveLength(0);

				instance.active.set(true);
				flush();
				expect(ngtWarnings()).toHaveLength(1);
				expect(ngtWarnings()[0][0]).toContain('NgtSelectionApi');

				instance.active.set(false);
				flush();
				instance.active.set(true);
				flush();
				expect(ngtWarnings()).toHaveLength(1);

				fixture.destroy();
			} finally {
				warnSpy.mockRestore();
			}
		});
	});

	describe('[selectExclude] opt-out and reactivity', () => {
		it('prunes bare and reactive excluded subtrees (Mesh, Line, Points) and reactively restores on toggle', () => {
			const lineGeo = new BufferGeometry();
			const lineMat = new LineBasicMaterial();
			const pointsGeo = new BufferGeometry();
			const pointsMat = new PointsMaterial();

			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-mesh name="included" />
							<ngt-group selectExclude>
								<ngt-mesh name="staticExcluded" />
							</ngt-group>
							<ngt-group [selectExclude]="excluded()">
								<ngt-mesh name="subMesh" />
								<ngt-line *args="[lineGeo, lineMat]" name="subLine" />
								<ngt-points *args="[pointsGeo, pointsMat]" name="subPoints" />
							</ngt-group>
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				lineGeo = lineGeo;
				lineMat = lineMat;
				pointsGeo = pointsGeo;
				pointsMat = pointsMat;
				excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const included = scene.getObjectByName('included') as Mesh;
			const staticExcluded = scene.getObjectByName('staticExcluded') as Mesh;
			const subMesh = scene.getObjectByName('subMesh') as Mesh;
			const subLine = scene.getObjectByName('subLine') as Line;
			const subPoints = scene.getObjectByName('subPoints') as Points;
			const api = instance.api();

			expect(api.selected()).toEqual([included]);
			expect(api.selected()).not.toContain(staticExcluded);

			instance.excluded.set(false);
			flush();
			expect(api.selected()).toHaveLength(4);
			expect(api.selected()).toEqual(expect.arrayContaining([included, subMesh, subLine, subPoints]));
			expect(api.selected()).not.toContain(staticExcluded);

			instance.excluded.set(true);
			flush();
			expect(api.selected()).toEqual([included]);

			fixture.destroy();
		});

		it('honors [selectExclude] when mounted and unmounted inside an @if block', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-mesh name="base" />
							@if (showBranch()) {
								<ngt-group [selectExclude]="excluded()">
									<ngt-mesh name="conditionalMesh" />
								</ngt-group>
							}
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				showBranch = signal(false);
				excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const base = scene.getObjectByName('base') as Mesh;
			const api = instance.api();
			expect(api.selected()).toEqual([base]);

			instance.showBranch.set(true);
			flush();
			expect(api.selected()).toEqual([base]);

			const conditionalMesh = scene.getObjectByName('conditionalMesh') as Mesh;
			instance.excluded.set(false);
			flush();
			expect(api.selected()).toEqual([base, conditionalMesh]);

			instance.showBranch.set(false);
			flush();
			expect(api.selected()).toEqual([base]);

			fixture.destroy();
		});

		it('honors [selectExclude] inside a child Angular component rendered under <ngt-group select>', () => {
			@Component({
				selector: 'test-excluded-child',
				template: `
					<ngt-mesh name="childIncluded" />
					<ngt-mesh name="childExcluded" [selectExclude]="excluded()" />
				`,
				imports: [NgtSelect],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class ChildBranch {
				excluded = input(true);
			}

			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<test-excluded-child [excluded]="excluded()" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection, ChildBranch],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const childIncluded = scene.getObjectByName('childIncluded') as Mesh;
			const childExcluded = scene.getObjectByName('childExcluded') as Mesh;
			const api = instance.api();

			expect(api.selected()).toEqual([childIncluded]);

			instance.excluded.set(false);
			flush();
			expect(api.selected()).toEqual([childIncluded, childExcluded]);

			instance.excluded.set(true);
			flush();
			expect(api.selected()).toEqual([childIncluded]);

			fixture.destroy();
		});

		it('honors [selectExclude] across a nested [selection] context', () => {
			@Component({
				template: `
					<ngt-group #outerApi selection>
						<ngt-group select>
							<ngt-mesh name="outerMesh" />
							<ngt-group #innerApi selection>
								<ngt-mesh name="innerMesh" [selectExclude]="excluded()" />
							</ngt-group>
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				excluded = signal(true);
				outerApi = viewChild.required('outerApi', { read: NgtSelectionApi });
				innerApi = viewChild.required('innerApi', { read: NgtSelectionApi });
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const outerMesh = scene.getObjectByName('outerMesh') as Mesh;
			const innerMesh = scene.getObjectByName('innerMesh') as Mesh;
			const outerApi = instance.outerApi();
			const innerApi = instance.innerApi();

			expect(outerApi.selected()).toEqual([outerMesh]);
			expect(innerApi.selected()).toEqual([]);

			instance.excluded.set(false);
			flush();
			expect(outerApi.selected()).toEqual([outerMesh, innerMesh]);
			expect(innerApi.selected()).toEqual([]);

			instance.excluded.set(true);
			flush();
			expect(outerApi.selected()).toEqual([outerMesh]);

			fixture.destroy();
		});

		it('keeps a host excluded when select and selectExclude are on the same host', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-mesh name="sameHost" select [selectExclude]="excluded()" />
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const sameHost = scene.getObjectByName('sameHost') as Mesh;
			const api = instance.api();

			expect(api.selected()).toEqual([]);

			instance.excluded.set(false);
			flush();
			expect(api.selected()).toEqual([sameHost]);

			instance.excluded.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			fixture.destroy();
		});

		it('allows nested <ngt-mesh select> inside an excluded <ngt-group selectExclude> to opt back in', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-mesh name="outside" />
							<ngt-group selectExclude>
								<ngt-mesh name="siblingExcluded" />
								<ngt-mesh name="optedIn" [select]="optIn()" />
							</ngt-group>
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				optIn = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const outside = scene.getObjectByName('outside') as Mesh;
			const siblingExcluded = scene.getObjectByName('siblingExcluded') as Mesh;
			const optedIn = scene.getObjectByName('optedIn') as Mesh;
			const api = instance.api();

			expect(api.selected()).toHaveLength(2);
			expect(api.selected()).toEqual(expect.arrayContaining([outside, optedIn]));
			expect(api.selected()).not.toContain(siblingExcluded);

			instance.optIn.set(false);
			flush();
			expect(api.selected()).toEqual([outside]);

			instance.optIn.set(true);
			flush();
			expect(api.selected()).toEqual(expect.arrayContaining([outside, optedIn]));
			expect(api.selected()).not.toContain(siblingExcluded);

			fixture.destroy();
		});

		it('supports both [select] and [selectExclude] with standalone imports: [NgtSelect] and hostDirectives: [NgtSelectionApi]', () => {
			@Component({
				template: `
					<ngt-group select>
						<ngt-mesh name="kept" />
						<ngt-mesh name="excluded" [selectExclude]="excluded()" />
					</ngt-group>
				`,
				hostDirectives: [NgtSelectionApi],
				imports: [NgtSelect],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				api = inject(NgtSelectionApi);
				excluded = signal(true);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const kept = scene.getObjectByName('kept') as Mesh;
			const excluded = scene.getObjectByName('excluded') as Mesh;

			expect(instance.api.selected()).toEqual([kept]);

			instance.excluded.set(false);
			flush();
			expect(instance.api.selected()).toEqual([kept, excluded]);

			fixture.destroy();
		});
	});

	describe('ref-counted claims, deduplication, and stability', () => {
		it('deduplicates overlapping NgtSelect claims and preserves selected() array reference across 1 -> 2 -> 1 transitions', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-group [select]="outer()">
							<ngt-mesh name="shared" [select]="inner()" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				outer = signal(true);
				inner = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const shared = scene.getObjectByName('shared') as Mesh;
			const api = instance.api();

			const ref1 = api.selected();
			expect(ref1).toEqual([shared]);

			// 1 -> 2 overlapping claims keeps exact same selected() array reference
			instance.inner.set(true);
			flush();
			expect(api.selected()).toEqual([shared]);
			expect(api.selected()).toBe(ref1);

			// 2 -> 1 releasing inner first retains [shared] with exact same array reference
			instance.inner.set(false);
			flush();
			expect(api.selected()).toEqual([shared]);
			expect(api.selected()).toBe(ref1);

			// 1 -> 0 releasing outer drops selection to []
			instance.outer.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			// test outer-first release order
			instance.outer.set(true);
			instance.inner.set(true);
			flush();
			const ref2 = api.selected();
			expect(ref2).toEqual([shared]);

			instance.outer.set(false);
			flush();
			expect(api.selected()).toEqual([shared]);
			expect(api.selected()).toBe(ref2);

			instance.inner.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			fixture.destroy();
		});

		it('isolates claims across separate NgtSelectionApi contexts and supports same-element selection + select', () => {
			@Component({
				template: `
					<ngt-group #ctxA selection select>
						<ngt-mesh name="meshA" />
					</ngt-group>
					<ngt-group #ctxB selection>
						<ngt-mesh name="meshB" [select]="selectB()" />
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				selectB = signal(true);
				ctxA = viewChild.required('ctxA', { read: NgtSelectionApi });
				ctxB = viewChild.required('ctxB', { read: NgtSelectionApi });
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const meshA = scene.getObjectByName('meshA') as Mesh;
			const meshB = scene.getObjectByName('meshB') as Mesh;

			expect(instance.ctxA().selected()).toEqual([meshA]);
			expect(instance.ctxB().selected()).toEqual([meshB]);

			instance.selectB.set(false);
			flush();
			expect(instance.ctxA().selected()).toEqual([meshA]);
			expect(instance.ctxB().selected()).toEqual([]);

			fixture.destroy();
		});

		it('deduplicates manual raw Object3D and ElementRef entries against declarative claims, preserves unresolved refs, and survives declarative release', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-mesh #meshRef name="mesh" [select]="declarative()" />
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				declarative = signal(false);
				api = viewChild.required(NgtSelectionApi);
				meshRef = viewChild.required<ElementRef<Mesh>>('meshRef');
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			const mesh = scene.getObjectByName('mesh') as Mesh;
			const meshRef = instance.meshRef();

			// distinct unresolved ElementRef entries do not throw and are not collapsed
			const unresolvedA = { nativeElement: undefined } as unknown as ElementRef<Object3D>;
			const unresolvedB = { nativeElement: undefined } as unknown as ElementRef<Object3D>;
			api.update(() => [unresolvedA, unresolvedB]);
			flush();
			expect(api.selected()).toEqual([unresolvedA, unresolvedB]);

			// manual raw Object3D deduplicates with declarative claim and survives release
			api.update(() => [mesh]);
			flush();
			expect(api.selected()).toEqual([mesh]);

			instance.declarative.set(true);
			flush();
			expect(api.selected()).toEqual([mesh]);

			instance.declarative.set(false);
			flush();
			expect(api.selected()).toEqual([mesh]);

			// manual ElementRef<Object3D> deduplicates with declarative claim and survives release
			api.update(() => [meshRef]);
			flush();
			expect(api.selected()).toEqual([meshRef]);

			instance.declarative.set(true);
			flush();
			expect(api.selected()).toHaveLength(1);
			expect(api.selected()[0]).toBe(meshRef);

			instance.declarative.set(false);
			flush();
			expect(api.selected()).toEqual([meshRef]);

			fixture.destroy();
		});

		it('preserves selected() array reference equality across unrelated hierarchy changes and unrelated-branch [selectExclude] toggles', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-mesh name="stable" />
							@if (showLight()) {
								<ngt-point-light name="light" />
							}
							@if (showEmptyGroup()) {
								<ngt-group name="emptyGroup" />
							}
						</ngt-group>
						<ngt-group name="unrelatedBranch">
							<ngt-mesh name="unrelatedMesh" [selectExclude]="unrelatedExcluded()" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				showLight = signal(false);
				showEmptyGroup = signal(false);
				unrelatedExcluded = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const stable = scene.getObjectByName('stable') as Mesh;
			const api = instance.api();
			const before = api.selected();
			expect(before).toEqual([stable]);

			instance.showLight.set(true);
			flush();
			expect(api.selected()).toBe(before);

			instance.showLight.set(false);
			flush();
			expect(api.selected()).toBe(before);

			instance.showEmptyGroup.set(true);
			flush();
			expect(api.selected()).toBe(before);

			instance.showEmptyGroup.set(false);
			flush();
			expect(api.selected()).toBe(before);

			instance.unrelatedExcluded.set(true);
			flush();
			expect(api.selected()).toBe(before);

			instance.unrelatedExcluded.set(false);
			flush();
			expect(api.selected()).toBe(before);

			fixture.destroy();
		});

		it('reactively updates selected() when dynamic children mount and unmount via @if inside an active <ngt-group select>', () => {
			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-mesh name="base" />
							@if (showDynamic()) {
								<ngt-mesh name="dynamic" />
							}
						</ngt-group>
					</ngt-group>
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				showDynamic = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef, scene } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const base = scene.getObjectByName('base') as Mesh;
			const api = instance.api();
			expect(api.selected()).toEqual([base]);

			instance.showDynamic.set(true);
			flush();
			const dynamic = scene.getObjectByName('dynamic') as Mesh;
			expect(api.selected()).toEqual([base, dynamic]);

			instance.showDynamic.set(false);
			flush();
			expect(api.selected()).toEqual([base]);

			fixture.destroy();
		});

		it('does not clobber active exclusion when overlapping ngt-primitive views remount the same Mesh', () => {
			const holderGroup = new Group();
			const sharedMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			holderGroup.add(sharedMesh);

			@Component({
				selector: 'test-primitive-slot-1',
				template: `
					@if (open()) {
						<ng-content />
					}
				`,
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class ClosedSlot {
				open = signal(false);
			}

			@Component({
				template: `
					<test-primitive-slot-1>
						@if (showView1()) {
							<ngt-primitive *args="[sharedMesh]" selectExclude />
						}
						@if (showView2()) {
							<ngt-primitive *args="[sharedMesh]" [selectExclude]="view2Excluded()" />
						}
					</test-primitive-slot-1>
					<ngt-group selection>
						<ngt-group select>
							<ngt-primitive *args="[holderGroup]" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [ClosedSlot, NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				holderGroup = holderGroup;
				sharedMesh = sharedMesh;
				showView1 = signal(true);
				showView2 = signal(false);
				view2Excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			expect(api.selected()).toEqual([]);

			// mount View 2 with selectExclude while View 1 is still alive (sharedMesh.parent is holderGroup)
			instance.showView2.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			// destroy View 1: must not clobber View 2's active exclusion
			instance.showView1.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			// turning off View 2's exclusion restores sharedMesh
			instance.view2Excluded.set(false);
			flush();
			expect(api.selected()).toEqual([sharedMesh]);

			fixture.destroy();
		});

		it('restores selection when an active selectExclude directive on a primitive destroys without triggering ancestor objects()', () => {
			const holderGroup = new Group();
			const sharedMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			holderGroup.add(sharedMesh);

			@Component({
				selector: 'test-primitive-slot-2',
				template: `
					@if (open()) {
						<ng-content />
					}
				`,
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class ClosedSlot {
				open = signal(false);
			}

			@Component({
				template: `
					<test-primitive-slot-2>
						@if (showExcludedView()) {
							<ngt-primitive *args="[sharedMesh]" selectExclude />
						}
						@if (showPlainView()) {
							<ngt-primitive *args="[sharedMesh]" />
						}
					</test-primitive-slot-2>
					<ngt-group selection>
						<ngt-group select>
							<ngt-primitive *args="[holderGroup]" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [ClosedSlot, NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				holderGroup = holderGroup;
				sharedMesh = sharedMesh;
				showExcludedView = signal(true);
				showPlainView = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			expect(api.selected()).toEqual([]);

			// tick 1: mount plain ngt-primitive while excluded view is still alive
			instance.showPlainView.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			// tick 2: destroy excluded view without changing holderGroup.objects() -> exclusionRegistryVersion restores sharedMesh
			instance.showExcludedView.set(false);
			flush();
			expect(api.selected()).toEqual([sharedMesh]);

			fixture.destroy();
		});

		it('preserves active exclusion when overlapping ngt-primitive views destroy in reverse order or have conflicting values', () => {
			const holderGroup = new Group();
			const sharedMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			holderGroup.add(sharedMesh);

			@Component({
				selector: 'test-primitive-slot-3',
				template: `
					@if (open()) {
						<ng-content />
					}
				`,
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class ClosedSlot {
				open = signal(false);
			}

			@Component({
				template: `
					<test-primitive-slot-3>
						@if (showView1()) {
							<ngt-primitive *args="[sharedMesh]" [selectExclude]="view1Excluded()" />
						}
						@if (showView2()) {
							<ngt-primitive *args="[sharedMesh]" [selectExclude]="view2Excluded()" />
						}
					</test-primitive-slot-3>
					<ngt-group selection>
						<ngt-group select>
							<ngt-primitive *args="[holderGroup]" />
						</ngt-group>
					</ngt-group>
				`,
				imports: [ClosedSlot, NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				holderGroup = holderGroup;
				sharedMesh = sharedMesh;
				showView1 = signal(true);
				showView2 = signal(false);
				view1Excluded = signal(true);
				view2Excluded = signal(true);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			expect(api.selected()).toEqual([]);

			// mount View 2 alongside View 1
			instance.showView2.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			// conflicting values: View 2 becomes false while View 1 stays true -> remains excluded
			instance.view2Excluded.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			// destroy View 2 first while View 1 remains active -> remains excluded
			instance.view2Excluded.set(true);
			flush();
			instance.showView2.set(false);
			flush();
			expect(api.selected()).toEqual([]);

			// once View 1 also turns off, sharedMesh becomes selectable
			instance.view1Excluded.set(false);
			flush();
			expect(api.selected()).toEqual([sharedMesh]);

			fixture.destroy();
		});

		it('releases stale claims when an unprepared GLTF descendant or intermediate group is reparented by ngt-primitive', () => {
			const gltfGroup = new Group();
			const directMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			const subGroup = new Group();
			const nestedMesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			subGroup.add(nestedMesh);
			gltfGroup.add(directMesh, subGroup);

			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-primitive *args="[gltfGroup]" />
						</ngt-group>
					</ngt-group>
					<ngt-group name="unselected-target">
						@if (reparentDirect()) {
							<ngt-primitive *args="[directMesh]" />
						}
						@if (reparentSubGroup()) {
							<ngt-primitive *args="[subGroup]" />
						}
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				gltfGroup = gltfGroup;
				directMesh = directMesh;
				subGroup = subGroup;
				reparentDirect = signal(false);
				reparentSubGroup = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			expect(api.selected()).toHaveLength(2);
			expect(api.selected()).toEqual(expect.arrayContaining([directMesh, nestedMesh]));

			// reparent unprepared directMesh into an unselected group via plain ngt-primitive
			instance.reparentDirect.set(true);
			flush();
			expect(api.selected()).toEqual([nestedMesh]);

			// reparent unprepared intermediate subGroup into an unselected group via plain ngt-primitive
			instance.reparentSubGroup.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			fixture.destroy();
		});

		it('resynchronizes removal listeners after membership-preserving reparenting within a selected subtree', () => {
			const gltfGroup = new Group();
			const groupA = new Group();
			const groupB = new Group();
			const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
			groupA.add(mesh);
			gltfGroup.add(groupA, groupB);

			@Component({
				template: `
					<ngt-group selection>
						<ngt-group select>
							<ngt-primitive *args="[gltfGroup]" />
						</ngt-group>
					</ngt-group>
					<ngt-group name="unselected-target">
						@if (reparentGroupB()) {
							<ngt-primitive *args="[groupB]" />
						}
					</ngt-group>
				`,
				imports: [NgtSelection, NgtArgs],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				gltfGroup = gltfGroup;
				groupB = groupB;
				reparentGroupB = signal(false);
				api = viewChild.required(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const api = instance.api();
			const initial = api.selected();
			expect(initial).toEqual([mesh]);

			// stage 1: move mesh from groupA to groupB inside the same selected subtree (membership unchanged)
			groupB.add(mesh);
			flush();
			expect(api.selected()).toBe(initial);

			// stage 2: reparent groupB out of gltfGroup via plain ngt-primitive -> must release mesh
			instance.reparentGroupB.set(true);
			flush();
			expect(api.selected()).toEqual([]);

			fixture.destroy();
		});

		it('isolates empty contexts from in-place mutations inside api.update() and protects disabled EMPTY_SELECTION', () => {
			const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());

			@Component({
				template: `
					<ngt-group selection />
					<ngt-group [selection]="ctxBEnabled()" />
				`,
				imports: [NgtSelection],
				schemas: [CUSTOM_ELEMENTS_SCHEMA],
				changeDetection: ChangeDetectionStrategy.OnPush,
			})
			class SceneGraph {
				ctxBEnabled = signal(false);
				apis = viewChildren(NgtSelectionApi);
			}

			const { fixture, sceneGraphComponentRef } = NgtTestBed.create(SceneGraph);
			const instance = sceneGraphComponentRef.instance as unknown as SceneGraph;
			const flush = () => {
				fixture.detectChanges();
				TestBed.flushEffects();
			};
			flush();

			const [apiA, apiB] = instance.apis();
			expect(apiA.selected()).toEqual([]);
			expect(apiB.selected()).toEqual([]);

			// mutating prev inside apiA.update must not contaminate apiB (disabled or enabled)
			apiA.update((prev) => {
				prev.push(mesh);
				return [...prev];
			});
			flush();

			expect(apiA.selected()).toEqual([mesh]);
			expect(apiB.selected()).toEqual([]);

			instance.ctxBEnabled.set(true);
			flush();
			expect(apiB.selected()).toEqual([]);
			expect(Object.isFrozen(apiB.selected())).toBe(true);

			fixture.destroy();
		});
	});
});
