import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	inject,
	input,
} from '@angular/core';
import { NgtArgs } from 'angular-three';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { textureResource } from 'angular-three-soba/loaders';
import { NgtsSpotLight, NgtsSpotLightShadow } from 'angular-three-soba/staging';
import * as THREE from 'three';
import { createCanopyGoboTexture } from './gobo-texture';
import windShader from './wind.frag.glsl' with { loader: 'text' };

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color *args="['#141820']" attach="background" />

		@if (textures.value(); as maps) {
			<ngt-mesh receiveShadow [rotation.x]="-Math.PI / 2">
				<ngt-circle-geometry *args="[5, 64]" />
				<ngt-mesh-standard-material
					[map]="maps.map"
					[normalMap]="maps.normalMap"
					[roughnessMap]="maps.roughnessMap"
					[aoMap]="maps.aoMap"
					[envMapIntensity]="0.2"
				/>
			</ngt-mesh>
		}

		<ngt-hemisphere-light *args="['#7095c1', '#cbc1b2', 1.5]" [position.y]="50" />

		<ngts-spot-light [options]="spotLightOptions()">
			<ngts-spot-light-shadow [shader]="wind() ? windShader : undefined" [options]="shadowOptions()" />
		</ngts-spot-light>

		<ngts-orbit-controls [options]="orbitOptions" />
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtsOrbitControls, NgtsSpotLight, NgtsSpotLightShadow],
})
export class SceneGraph {
	wind = input(true);
	debug = input(false);
	scale = input(4);
	alphaTest = input(0.5);
	intensity = input(5);
	shadowDistance = input(0.4);

	protected readonly Math = Math;
	protected readonly windShader = windShader;
	protected readonly orbitOptions = {
		makeDefault: true,
		autoRotate: true,
		autoRotateSpeed: 0.5,
		minDistance: 2,
		maxDistance: 10,
	};

	private readonly goboTexture = createCanopyGoboTexture();

	protected readonly textures = textureResource(
		() => ({
			map: './spotlight-shadows/grassy_cobblestone_diff_1k.jpg',
			normalMap: './spotlight-shadows/grassy_cobblestone_nor_gl_1k.jpg',
			roughnessMap: './spotlight-shadows/grassy_cobblestone_rough_1k.jpg',
			aoMap: './spotlight-shadows/grassy_cobblestone_ao_1k.jpg',
		}),
		{
			onLoad: (textures) => {
				for (const tex of Object.values(textures)) {
					tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
					tex.repeat.set(2, 2);
				}
				// only diffuse albedo uses sRGB; normal, roughness, and ao stay linear
				textures.map.colorSpace = THREE.SRGBColorSpace;
			},
		},
	);

	protected readonly spotLightOptions = computed(() => ({
		distance: 20,
		decay: 0,
		intensity: this.intensity(),
		angle: THREE.MathUtils.degToRad(45),
		color: '#fadcb9',
		position: [5, 7, -2] as [number, number, number],
		volumetric: false,
		debug: this.debug(),
	}));

	protected readonly shadowOptions = computed(() => ({
		scale: this.scale(),
		distance: this.shadowDistance(),
		alphaTest: this.alphaTest(),
		width: 1024,
		height: 1024,
		map: this.goboTexture,
	}));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.goboTexture.dispose();
		});
	}
}
