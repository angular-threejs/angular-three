import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { type NgtpN8AOOptions } from 'angular-three-postprocessing/n8ao';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneColor,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import * as THREE from 'three';
import { SceneGraph } from './scene';

type N8AOQualityOption = NonNullable<NgtpN8AOOptions['quality']> | 'custom';

@Component({
	template: `
		<ngt-canvas [camera]="camera">
			<app-scene-graph
				*canvasContent
				[enabled]="enabled()"
				[autoRotate]="autoRotate()"
				[skylineSeed]="skylineSeed()"
				[n8aoOptions]="n8aoOptions()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="N8AO Skyline" [expanded]="true">
				<tweakpane-checkbox [(value)]="enabled" label="Enabled" />
				<tweakpane-checkbox [(value)]="accumulate" label="Accumulate" />
				<tweakpane-checkbox [(value)]="autoRotate" label="Auto Rotate" />
				<tweakpane-button title="Shuffle Skyline" label="Geometry" (click)="onShuffleSkyline()" />
				<tweakpane-list [(value)]="quality" label="Quality" [options]="qualityOptions" />
				<tweakpane-list [(value)]="renderMode" label="Render Mode" [options]="renderModeOptions" />
				<tweakpane-number [(value)]="intensity" label="Intensity" [params]="intensityParams" />
				<tweakpane-number [(value)]="aoRadius" label="AO Radius" [params]="aoRadiusParams" />
				<tweakpane-number
					[(value)]="distanceFalloff"
					label="Distance Falloff"
					[params]="distanceFalloffParams"
				/>
				<tweakpane-color [(value)]="color" label="Color" />
				<tweakpane-checkbox [(value)]="screenSpaceRadius" label="Screen Space Radius" />
				<tweakpane-checkbox [(value)]="halfRes" label="Half Res" />
				<tweakpane-checkbox [(value)]="depthMips" label="Depth Mips" />
				<tweakpane-checkbox [(value)]="neuralDenoise" label="Neural Denoise" />

				<tweakpane-folder title="Custom Sampling" [expanded]="true" [hidden]="quality() !== 'custom'">
					<tweakpane-number [(value)]="aoSamples" label="AO Samples" [params]="aoSamplesParams" />
					<tweakpane-number
						[(value)]="denoiseSamples"
						label="Denoise Samples"
						[params]="denoiseSamplesParams"
					/>
					<tweakpane-number
						[(value)]="denoiseRadius"
						label="Denoise Radius"
						[params]="denoiseRadiusParams"
						[disabled]="neuralDenoise()"
					/>
					<tweakpane-number
						[(value)]="denoiseIterations"
						label="Denoise Iterations"
						[params]="denoiseIterationsParams"
						[disabled]="neuralDenoise()"
					/>
				</tweakpane-folder>
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-n8ao' },
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneButton,
		TweakpaneCheckbox,
		TweakpaneList,
		TweakpaneNumber,
		TweakpaneColor,
	],
})
export default class PostprocessingN8AO {
	protected readonly camera = { position: [10, 4, 10] as [number, number, number], fov: 45 };

	protected readonly enabled = signal(true);
	protected readonly accumulate = signal(false);
	protected readonly autoRotate = signal(true);
	protected readonly skylineSeed = signal(7);
	protected readonly quality = signal<N8AOQualityOption>('high');
	protected readonly renderMode = signal<NgtpN8AOOptions['renderMode']>(3);
	protected readonly intensity = signal(6);
	protected readonly aoRadius = signal(6);
	protected readonly distanceFalloff = signal(1);
	protected readonly color = signal('#000000');
	protected readonly screenSpaceRadius = signal(true);
	protected readonly halfRes = signal(false);
	protected readonly depthMips = signal(true);
	protected readonly neuralDenoise = signal(false);

	protected readonly aoSamples = signal(16);
	protected readonly denoiseSamples = signal(8);
	protected readonly denoiseRadius = signal(12);
	protected readonly denoiseIterations = signal(2);

	protected readonly qualityOptions: N8AOQualityOption[] = [
		'performance',
		'low',
		'medium',
		'high',
		'ultra',
		'custom',
	];
	protected readonly renderModeOptions: Record<string, NgtpN8AOOptions['renderMode']> = {
		Combined: 0,
		'AO Only': 1,
		'Scene Only': 2,
		'Split (Combined)': 3,
		'Split (AO Only)': 4,
	};

	protected readonly intensityParams = { min: 0, max: 10, step: 0.1 };
	protected readonly aoRadiusParams = { min: 0.1, max: 10, step: 0.1 };
	protected readonly distanceFalloffParams = { min: 0.05, max: 3, step: 0.05 };
	protected readonly aoSamplesParams = { min: 4, max: 64, step: 1 };
	protected readonly denoiseSamplesParams = { min: 2, max: 16, step: 1 };
	protected readonly denoiseRadiusParams = { min: 1, max: 50, step: 1 };
	protected readonly denoiseIterationsParams = { min: 1, max: 8, step: 1 };

	private readonly aoColor = computed(() => new THREE.Color().setStyle(this.color(), THREE.LinearSRGBColorSpace));

	protected readonly n8aoOptions = computed<Partial<NgtpN8AOOptions>>(() => {
		const quality = this.quality();
		return {
			...(quality === 'custom' ? {} : { quality }),
			renderMode: this.renderMode(),
			intensity: this.intensity(),
			aoRadius: this.aoRadius(),
			distanceFalloff: this.distanceFalloff(),
			color: this.aoColor(),
			screenSpaceRadius: this.screenSpaceRadius(),
			halfRes: this.halfRes(),
			depthMips: this.depthMips(),
			neuralDenoise: this.neuralDenoise(),
			accumulate: this.accumulate(),
			aoSamples: this.aoSamples(),
			denoiseSamples: this.denoiseSamples(),
			denoiseRadius: this.denoiseRadius(),
			denoiseIterations: this.denoiseIterations(),
		};
	});

	protected onShuffleSkyline() {
		this.skylineSeed.update((seed) => seed + 1);
	}
}
