import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	DestroyRef,
	computed,
	inject,
	input,
} from '@angular/core';
import { NgtArgs } from 'angular-three';
import { NgtpBloom, NgtpEffectComposer } from 'angular-three-postprocessing';
import { NgtsCameraContent, NgtsCubeCamera, type NgtsCubeCameraOptions } from 'angular-three-soba/cameras';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import {
	NgtsMeshRefractionMaterial,
	type NgtsMeshRefractionMaterialOptions,
	NgtsMeshTransmissionMaterial,
	type NgtsMeshTransmissionMaterialOptions,
} from 'angular-three-soba/materials';
import {
	NgtsAccumulativeShadows,
	type NgtsAccumulativeShadowsOptions,
	NgtsCaustics,
	type NgtsCausticsOptions,
	NgtsEnvironment,
	type NgtsEnvironmentOptions,
	NgtsRandomizedLights,
	type NgtsRandomizedLightsOptions,
	environmentResource,
} from 'angular-three-soba/staging';
import { createBrilliantDiamondGeometry } from './diamond-geometry';

@Component({
	selector: 'app-scene-graph',
	template: `
		<ngt-color *args="['#f0f0f0']" attach="background" />

		<ngt-ambient-light [intensity]="ambientIntensity" />
		<ngt-spot-light [decay]="0" [position]="[5, 5, -10]" [angle]="0.15" [penumbra]="1" />
		<ngt-point-light [decay]="0" [position]="[-10, -10, -10]" />

		@if (env.texture()) {
			<ngts-environment [options]="envOptions()" />

			<ngts-cube-camera [options]="cubeCameraOptions()">
				<ng-template cameraContent let-cubeTex>
					<ngts-caustics [options]="diamondCausticsOptions()">
						<ngt-mesh castShadow [geometry]="gemGeometry" [position.y]="0.6" [rotation.z]="0.715">
							<ngts-mesh-refraction-material [envMap]="cubeTex" [options]="refractionOptions()" />
						</ngt-mesh>
					</ngts-caustics>
				</ng-template>
			</ngts-cube-camera>
		}

		<ngts-caustics [options]="sphereCausticsOptions">
			<ngt-mesh castShadow receiveShadow [position]="[-2, 0.5, -1]" [scale]="0.5">
				<ngt-sphere-geometry *args="[1, 64, 64]" />
				<ngts-mesh-transmission-material [options]="transmissionOptions" />
			</ngt-mesh>
		</ngts-caustics>

		<ngt-mesh castShadow receiveShadow [position]="[1.75, 0.25, 1]" [scale]="0.75">
			<ngt-sphere-geometry *args="[1, 64, 64]" />
			<ngt-mesh-standard-material color="hotpink" />
		</ngt-mesh>

		<ngts-accumulative-shadows [options]="shadowOptions">
			<ngts-randomized-lights [options]="randomizedLightOptions" />
		</ngts-accumulative-shadows>

		<ngts-orbit-controls [options]="orbitOptions" />

		<ngtp-effect-composer>
			<ngtp-bloom [options]="bloomOptions" />
		</ngtp-effect-composer>
	`,
	imports: [
		NgtArgs,
		NgtsEnvironment,
		NgtsCubeCamera,
		NgtsCameraContent,
		NgtsCaustics,
		NgtsMeshRefractionMaterial,
		NgtsMeshTransmissionMaterial,
		NgtsAccumulativeShadows,
		NgtsRandomizedLights,
		NgtsOrbitControls,
		NgtpEffectComposer,
		NgtpBloom,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SceneGraph {
	bounces = input(3);
	aberrationStrength = input(0.01);
	ior = input(2.75);
	fresnel = input(1);
	color = input('#ffffff');
	causticsIntensity = input(0.1);

	protected readonly ambientIntensity = 0.5 * Math.PI;
	protected readonly gemGeometry = createBrilliantDiamondGeometry();

	protected readonly env = environmentResource(() => ({
		files: './diamond-refraction/aerodynamics_workshop_1k.hdr',
	}));

	protected readonly envOptions = computed<NgtsEnvironmentOptions>(() => {
		const map = this.env.texture();
		return map ? { map } : {};
	});

	protected readonly cubeCameraOptions = computed<Partial<NgtsCubeCameraOptions>>(() => ({
		resolution: 256,
		frames: 1,
		envMap: this.env.texture() ?? undefined,
	}));

	protected readonly diamondCausticsOptions = computed<Partial<NgtsCausticsOptions>>(() => {
		const intensity = this.causticsIntensity();
		const enabled = intensity > 0;
		return {
			position: [0, -0.5, 0],
			lightSource: [5, 5, -10],
			causticsOnly: false,
			backside: true,
			backsideIOR: 1.1,
			worldRadius: 0.1,
			ior: this.ior(),
			// @pmndrs/vanilla skips falsy intensity; zero projection via black color when intensity is 0
			intensity: enabled ? intensity : 0.0001,
			color: enabled ? this.color() : '#000000',
			frames: Infinity,
			resolution: 512,
		};
	});

	protected readonly refractionOptions = computed<Partial<NgtsMeshRefractionMaterialOptions>>(() => ({
		bounces: this.bounces(),
		aberrationStrength: this.aberrationStrength(),
		ior: this.ior(),
		fresnel: this.fresnel(),
		color: this.color(),
		toneMapped: false,
	}));

	protected readonly sphereCausticsOptions: Partial<NgtsCausticsOptions> = {
		causticsOnly: false,
		backside: false,
		color: '#FF8F20',
		position: [0, -0.5, 0],
		lightSource: [5, 5, -10],
		worldRadius: 0.01,
		ior: 1.2,
		intensity: 0.005,
		resolution: 512,
	};

	protected readonly transmissionOptions: Partial<NgtsMeshTransmissionMaterialOptions> = {
		resolution: 512,
		distortion: 0.25,
		color: '#FF8F20',
		thickness: 1,
		anisotropy: 1,
	};

	protected readonly shadowOptions: Partial<NgtsAccumulativeShadowsOptions> = {
		temporal: true,
		frames: 100,
		color: 'orange',
		colorBlend: 2,
		toneMapped: true,
		alphaTest: 0.7,
		opacity: 1,
		scale: 12,
		position: [0, -0.5, 0],
	};

	protected readonly randomizedLightOptions: Partial<NgtsRandomizedLightsOptions> = {
		amount: 8,
		radius: 10,
		ambient: 0.5,
		position: [5, 5, -10],
		bias: 0.001,
	};

	protected readonly orbitOptions = {
		makeDefault: true,
		autoRotate: true,
		autoRotateSpeed: 0.1,
		minPolarAngle: 0,
		maxPolarAngle: Math.PI / 2,
	};

	protected readonly bloomOptions = {
		luminanceThreshold: 1,
		intensity: 2,
		levels: 9,
		mipmapBlur: true,
	};

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.gemGeometry.dispose();
		});
	}
}
