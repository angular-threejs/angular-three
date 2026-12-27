import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { type SelectiveBloomOptions } from 'angular-three-postprocessing';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas [shadows]="true" [camera]="camera">
			<app-scene-graph
				*canvasContent
				[torusGlow]="torusGlow()"
				[bloomOptions]="bloomOptions()"
				[resetTrigger]="resetTrigger()"
			/>
		</ngt-canvas>

		<div class="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-neutral-400">
			Hover or click shapes to bloom
		</div>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Selective Bloom" [expanded]="true">
				<tweakpane-checkbox [(value)]="torusGlow" label="Torus Always Glows" />
				<tweakpane-number [(value)]="intensity" label="Intensity" [params]="intensityParams" />
				<tweakpane-number [(value)]="luminanceThreshold" label="Luminance Threshold" [params]="unitParams" />
				<tweakpane-number [(value)]="luminanceSmoothing" label="Luminance Smoothing" [params]="unitParams" />
				<tweakpane-checkbox [(value)]="mipmapBlur" label="Mipmap Blur" />
				<tweakpane-number [(value)]="radius" label="Radius" [params]="unitParams" />
				<tweakpane-checkbox [(value)]="inverted" label="Invert Selection" />
				<tweakpane-checkbox [(value)]="ignoreBackground" label="Ignore Background" />
				<tweakpane-button title="Reset Pins" label="Pins" (click)="onResetPins()" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-selective-bloom' },
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneCheckbox,
		TweakpaneNumber,
		TweakpaneButton,
	],
})
export default class PostprocessingSelectiveBloom {
	protected readonly camera = { position: [0, 1.2, 9] as [number, number, number], fov: 50 };

	protected readonly torusGlow = signal(true);
	protected readonly intensity = signal(3);
	protected readonly luminanceThreshold = signal(0);
	protected readonly luminanceSmoothing = signal(0.2);
	protected readonly mipmapBlur = signal(true);
	protected readonly radius = signal(0.8);
	protected readonly inverted = signal(false);
	protected readonly ignoreBackground = signal(false);
	protected readonly resetTrigger = signal(0);

	protected readonly intensityParams = { min: 0, max: 10, step: 0.1 };
	protected readonly unitParams = { min: 0, max: 1, step: 0.01 };

	protected readonly bloomOptions = computed<Partial<SelectiveBloomOptions>>(() => ({
		intensity: this.intensity(),
		luminanceThreshold: this.luminanceThreshold(),
		luminanceSmoothing: this.luminanceSmoothing(),
		mipmapBlur: this.mipmapBlur(),
		radius: this.radius(),
		inverted: this.inverted(),
		ignoreBackground: this.ignoreBackground(),
	}));

	protected onResetPins() {
		this.resetTrigger.update((value) => value + 1);
	}
}
