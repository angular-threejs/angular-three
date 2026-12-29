import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { HalftoneShape } from 'angular-three-postprocessing';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { type DepthPickingTelemetry, SceneGraph, type StylizedMode } from './scene';

@Component({
	template: `
		<ngt-canvas shadows [frameloop]="frameloop()" [camera]="camera">
			<app-depth-picking-lab-scene
				*canvasContent
				[stylizedMode]="stylizedMode()"
				[spinHero]="spinHero()"
				[lensEnabled]="lensEnabled()"
				[lensDistortion]="lensDistortion()"
				[lensFocal]="lensFocal()"
				[lensSkew]="lensSkew()"
				[sharpness]="sharpness()"
				[sharpnessRadius]="sharpnessRadius()"
				[halftoneShape]="halftoneShape()"
				[halftoneRadius]="halftoneRadius()"
				[halftoneScatter]="halftoneScatter()"
				[halftoneGreyscale]="halftoneGreyscale()"
				[kuwaharaRadius]="kuwaharaRadius()"
				[kuwaharaSectors]="kuwaharaSectors()"
				[linocutScale]="linocutScale()"
				[linocutNoise]="linocutNoise()"
				[linocutRotation]="linocutRotation()"
				[autofocusEnabled]="autofocusEnabled()"
				[autofocusMouse]="autofocusMouse()"
				[autofocusManual]="autofocusManual()"
				[autofocusDebug]="autofocusDebug()"
				[autofocusSmooth]="autofocusSmooth()"
				[autofocusBokeh]="autofocusBokeh()"
				[manualAction]="manualAction()"
				(telemetryChange)="telemetry.set($event)"
			/>
		</ngt-canvas>

		<div
			class="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-3.5 py-1.5 font-mono text-xs whitespace-nowrap text-neutral-200 tabular-nums backdrop-blur-md"
		>
			frames: {{ telemetry().frames }} · effects: {{ telemetry().effectsCreated }} ·
			@if (telemetry().point; as pt) {
				pick d={{ telemetry().depth?.toFixed(3) }} ({{ pt[0].toFixed(1) }}, {{ pt[1].toFixed(1) }},
				{{ pt[2].toFixed(1) }})
			} @else {
				click surface to depth-pick
			}
			· af.hit ({{ telemetry().hitpoint[0].toFixed(1) }}, {{ telemetry().hitpoint[1].toFixed(1) }},
			{{ telemetry().hitpoint[2].toFixed(1) }})
		</div>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="276px">
			<tweakpane-folder title="Depth Picking & Stylized Lab" [expanded]="true">
				<tweakpane-folder title="Scene" [expanded]="true">
					<tweakpane-list label="Frameloop" [(value)]="frameloop" [options]="frameloopOptions" />
					<tweakpane-checkbox label="Spin Hero" [(value)]="spinHero" />
					<tweakpane-list label="Stylized Effect" [(value)]="stylizedMode" [options]="stylizedModeOptions" />
				</tweakpane-folder>

				@if (stylizedMode() === 'sharpness') {
					<tweakpane-folder title="NgtpSharpness" [expanded]="true">
						<tweakpane-number label="Sharpness" [(value)]="sharpness" [params]="sharpnessParams" />
						<tweakpane-number label="Radius" [(value)]="sharpnessRadius" [params]="sharpnessRadiusParams" />
					</tweakpane-folder>
				}

				@if (stylizedMode() === 'halftone') {
					<tweakpane-folder title="NgtpHalftone" [expanded]="true">
						<tweakpane-list label="Shape" [(value)]="halftoneShape" [options]="halftoneShapeOptions" />
						<tweakpane-number label="Radius" [(value)]="halftoneRadius" [params]="halftoneRadiusParams" />
						<tweakpane-number label="Scatter" [(value)]="halftoneScatter" [params]="unitParams" />
						<tweakpane-checkbox label="Greyscale" [(value)]="halftoneGreyscale" />
					</tweakpane-folder>
				}

				@if (stylizedMode() === 'kuwahara') {
					<tweakpane-folder title="NgtpKuwahara" [expanded]="true">
						<tweakpane-number label="Radius" [(value)]="kuwaharaRadius" [params]="kuwaharaRadiusParams" />
						<tweakpane-number label="Sectors" [(value)]="kuwaharaSectors" [params]="kuwaharaSectorParams" />
					</tweakpane-folder>
				}

				@if (stylizedMode() === 'linocut') {
					<tweakpane-folder title="NgtpLinocut" [expanded]="true">
						<tweakpane-number label="Scale" [(value)]="linocutScale" [params]="linocutScaleParams" />
						<tweakpane-number label="Noise Scale" [(value)]="linocutNoise" [params]="unitParams" />
						<tweakpane-number label="Rotation" [(value)]="linocutRotation" [params]="rotationParams" />
					</tweakpane-folder>
				}

				<tweakpane-folder title="NgtpLensDistortion">
					<tweakpane-checkbox label="Enabled" [(value)]="lensEnabled" />
					<tweakpane-number label="Distortion" [(value)]="lensDistortion" [params]="distortionParams" />
					<tweakpane-number label="Focal Length" [(value)]="lensFocal" [params]="focalParams" />
					<tweakpane-number label="Skew" [(value)]="lensSkew" [params]="skewParams" />
				</tweakpane-folder>

				<tweakpane-folder title="NgtpAutofocus (EffectGroup)" [expanded]="true">
					<tweakpane-checkbox label="Group Enabled" [(value)]="autofocusEnabled" />
					<tweakpane-checkbox label="Mouse Tracking" [(value)]="autofocusMouse" />
					<tweakpane-checkbox label="Manual Mode" [(value)]="autofocusManual" />
					<tweakpane-checkbox label="Debug Spheres" [(value)]="autofocusDebug" />
					<tweakpane-number label="Bokeh Scale" [(value)]="autofocusBokeh" [params]="bokehParams" />
					<tweakpane-number label="Smooth Time" [(value)]="autofocusSmooth" [params]="unitParams" />
					<tweakpane-button title="Sample Hit" label="update(0, false)" (click)="triggerManual(false)" />
					<tweakpane-button title="Focus Now" label="update(0, true)" (click)="triggerManual(true)" />
				</tweakpane-folder>
			</tweakpane-folder>
		</tweakpane-pane>

		<p class="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-neutral-400">
			Click any mesh to test NgtpDepthPicking · Toggle Stylized Effect, LensDistortion, and Autofocus
		</p>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-depth-picking-lab' },
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneList,
		TweakpaneCheckbox,
		TweakpaneNumber,
		TweakpaneButton,
	],
})
export default class PostprocessingDepthPickingLab {
	protected readonly camera = { position: [0, 2.4, 7.2] as [number, number, number], fov: 50 };
	protected readonly frameloopOptions: Array<'always' | 'demand'> = ['always', 'demand'];
	protected readonly stylizedModeOptions: StylizedMode[] = ['none', 'sharpness', 'halftone', 'kuwahara', 'linocut'];
	protected readonly halftoneShapeOptions = {
		Dot: HalftoneShape.Dot,
		Ellipse: HalftoneShape.Ellipse,
		Line: HalftoneShape.Line,
		Square: HalftoneShape.Square,
	};

	protected readonly frameloop = signal<'always' | 'demand'>('always');
	protected readonly spinHero = signal(true);
	protected readonly stylizedMode = signal<StylizedMode>('kuwahara');

	protected readonly lensEnabled = signal(false);
	protected readonly lensDistortion = signal(0.18);
	protected readonly lensFocal = signal(0.88);
	protected readonly lensSkew = signal(0);

	protected readonly sharpness = signal(1.5);
	protected readonly sharpnessRadius = signal(1.2);

	protected readonly halftoneShape = signal<HalftoneShape>(HalftoneShape.Dot);
	protected readonly halftoneRadius = signal(6);
	protected readonly halftoneScatter = signal(0.1);
	protected readonly halftoneGreyscale = signal(false);

	protected readonly kuwaharaRadius = signal(4);
	protected readonly kuwaharaSectors = signal(8);

	protected readonly linocutScale = signal(0.85);
	protected readonly linocutNoise = signal(0.05);
	protected readonly linocutRotation = signal(0);

	protected readonly autofocusEnabled = signal(true);
	protected readonly autofocusMouse = signal(true);
	protected readonly autofocusManual = signal(false);
	protected readonly autofocusDebug = signal(true);
	protected readonly autofocusSmooth = signal(0.25);
	protected readonly autofocusBokeh = signal(5);

	private actionSeq = 0;
	protected readonly manualAction = signal<{ seq: number; updateTarget: boolean } | null>(null);
	protected readonly telemetry = signal<DepthPickingTelemetry>({
		depth: null,
		point: null,
		hitpoint: [0, 0, 0],
		dofTarget: [0, 0, 0],
		frames: 0,
		effectsCreated: 0,
	});

	protected readonly sharpnessParams = { min: 0, max: 3, step: 0.05 };
	protected readonly sharpnessRadiusParams = { min: 0.5, max: 4, step: 0.1 };
	protected readonly halftoneRadiusParams = { min: 1, max: 16, step: 0.5 };
	protected readonly kuwaharaRadiusParams = { min: 1, max: 10, step: 1 };
	protected readonly kuwaharaSectorParams = { min: 2, max: 8, step: 1 };
	protected readonly linocutScaleParams = { min: 0.05, max: 1, step: 0.02 };
	protected readonly rotationParams = { min: 0, max: 6.28, step: 0.05 };
	protected readonly distortionParams = { min: -0.6, max: 0.6, step: 0.02 };
	protected readonly focalParams = { min: 0.5, max: 1.5, step: 0.02 };
	protected readonly skewParams = { min: -0.3, max: 0.3, step: 0.01 };
	protected readonly bokehParams = { min: 0, max: 10, step: 0.5 };
	protected readonly unitParams = { min: 0, max: 1, step: 0.05 };

	protected triggerManual(updateTarget: boolean) {
		this.manualAction.set({ seq: ++this.actionSeq, updateTarget });
	}
}
