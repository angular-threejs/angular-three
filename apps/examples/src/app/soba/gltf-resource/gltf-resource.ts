import { CUSTOM_ELEMENTS_SCHEMA, Component, computed, input, signal } from '@angular/core';
import { NgtArgs, extend } from 'angular-three';
import { gltfResource } from 'angular-three-soba/loaders';
import { NgtCanvas } from 'angular-three/dom';
import { AmbientLight, Box3, DirectionalLight, Group, Object3D, Vector3 } from 'three';

extend({ AmbientLight, DirectionalLight, Group });

@Component({
	selector: 'app-gltf-resource-scene',
	template: `
		<ngt-ambient-light [intensity]="1.5" />
		<ngt-directional-light [position]="[3, 5, 4]" [intensity]="3" />
		@if (model(); as model) {
			<ngt-group [scale]="model.scale">
				<ngt-group [position]="model.offset">
					<ngt-primitive *args="[model.scene]" />
				</ngt-group>
			</ngt-group>
		}
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
class GltfResourceScene {
	readonly scene = input<Object3D>();

	protected readonly model = computed(() => {
		const scene = this.scene();
		if (!scene) return undefined;
		const bounds = new Box3().setFromObject(scene);
		const { x, y, z } = bounds.getSize(new Vector3());
		return {
			scene,
			scale: 2 / (Math.max(x, y, z) || 1),
			offset: bounds.getCenter(new Vector3()).negate(),
		};
	});
}

@Component({
	template: `
		<ngt-canvas [camera]="{ position: [2, 1.5, 4] }">
			<app-gltf-resource-scene *canvasContent [scene]="scene()" />
		</ngt-canvas>

		<section aria-label="GLTF loader" class="absolute top-4 left-4 rounded bg-white p-4 text-black">
			<div class="mb-2 flex gap-2">
				@for (model of models; track model.url) {
					<button
						type="button"
						class="rounded border px-2 aria-pressed:bg-slate-200"
						[attr.aria-pressed]="selected() === model"
						(click)="selected.set(model)"
					>
						{{ model.label }}
					</button>
				}
			</div>
			<p role="status">
				@if (asset.error()) {
					Could not load {{ selected().label }}.
				} @else if (asset.isLoading()) {
					Loading {{ selected().label }}…
				} @else if (asset.hasValue()) {
					Showing {{ selected().label }}.
				}
			</p>
			@if (asset.error()) {
				<button type="button" class="mt-2 rounded border px-2" (click)="asset.reload()">Retry</button>
			}
		</section>
	`,
	imports: [NgtCanvas, GltfResourceScene],
})
export default class GltfResourceExample {
	protected readonly models = [
		{ label: 'Suzanne', url: './suzanne.glb' },
		{ label: 'Bowl', url: './bowl.glb' },
	];
	protected readonly selected = signal(this.models[0]);
	protected readonly asset = gltfResource(() => this.selected().url);
	protected readonly scene = computed(() => (this.asset.hasValue() ? this.asset.value()?.scene : undefined));
}
