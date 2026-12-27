import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	signal,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs, NgtThreeEvent } from 'angular-three';
import { NgtsMeshDiscardMaterial } from 'angular-three-soba/materials';
import * as THREE from 'three';
import { BoxGeometry, GridHelper, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { storyDecorators, storyObject } from '../setup-canvas';

const INDICATOR_PALETTE = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa'];

@Component({
	template: `
		<!-- Translucent wireframe outer frame showing hitbox bounds -->
		<ngt-mesh>
			<ngt-box-geometry *args="[2.2, 2.2, 2.2]" />
			<ngt-mesh-basic-material
				wireframe
				[transparent]="true"
				[opacity]="hovered() ? 0.85 : 0.35"
				[color]="hovered() ? indicatorColor() : '#94a3b8'"
			/>
		</ngt-mesh>

		<!-- Solid hitbox mesh rendered with MeshDiscardMaterial: zero pixels drawn, still raycastable -->
		<ngt-mesh (pointerover)="onPointerOver($event)" (pointerout)="onPointerOut($event)" (click)="onClick($event)">
			<ngt-box-geometry *args="[2.1, 2.1, 2.1]" />
			<ngts-mesh-discard-material />
		</ngt-mesh>

		<!-- Central floating indicator icosahedron reacting to invisible hitbox events -->
		<ngt-mesh #indicator>
			<ngt-icosahedron-geometry *args="[0.65, 1]" />
			<ngt-mesh-standard-material
				[color]="indicatorColor()"
				[emissive]="indicatorColor()"
				[emissiveIntensity]="hovered() ? 0.75 : 0.25"
				[roughness]="0.25"
				[metalness]="0.35"
			/>
		</ngt-mesh>

		<ngt-grid-helper *args="[10, 10, '#334155', '#1e293b']" [position]="[0, -1.8, 0]" />
	`,
	imports: [NgtArgs, NgtsMeshDiscardMaterial],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultMeshDiscardMaterialStory {
	protected hovered = signal(false);
	private colorIndex = signal(0);
	private clickBoost = signal(0);

	protected indicatorColor = computed(() => INDICATOR_PALETTE[this.colorIndex() % INDICATOR_PALETTE.length]);

	private indicatorRef = viewChild<ElementRef<THREE.Mesh>>('indicator');
	private phase = 0;

	constructor() {
		extend({ BoxGeometry, GridHelper, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial });

		inject(DestroyRef).onDestroy(() => {
			if (typeof document !== 'undefined') {
				document.body.style.cursor = 'auto';
			}
		});

		beforeRender(({ delta }) => {
			const mesh = this.indicatorRef()?.nativeElement;
			if (!mesh) return;

			const boost = this.clickBoost();
			if (boost > 0) {
				this.clickBoost.set(Math.max(0, boost - delta * 2.5));
			}

			const speed = (this.hovered() ? 3.2 : 1.0) + boost * 4.5;
			this.phase += delta * speed;

			mesh.rotation.x += delta * speed * 0.65;
			mesh.rotation.y += delta * speed * 0.9;
			mesh.position.y = Math.sin(this.phase * 1.6) * 0.2;

			const pulseScale = 1 + Math.sin(this.phase * 2.5) * (this.hovered() ? 0.14 : 0.05) + boost * 0.2;
			mesh.scale.setScalar(pulseScale);
		});
	}

	protected onPointerOver(event: NgtThreeEvent<PointerEvent>) {
		event.stopPropagation();
		this.hovered.set(true);
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'pointer';
		}
	}

	protected onPointerOut(event: NgtThreeEvent<PointerEvent>) {
		event.stopPropagation();
		this.hovered.set(false);
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'auto';
		}
	}

	protected onClick(event: NgtThreeEvent<MouseEvent>) {
		event.stopPropagation();
		this.colorIndex.update((index) => (index + 1) % INDICATOR_PALETTE.length);
		this.clickBoost.set(1);
	}
}

export default {
	title: 'Materials/MeshDiscardMaterial',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultMeshDiscardMaterialStory, {
	background: '#0f172a',
	camera: { position: [3.2, 2.4, 4.4], fov: 50 },
});
