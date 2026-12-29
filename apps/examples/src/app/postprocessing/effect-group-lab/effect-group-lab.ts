import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { type NgtpEffectComposerMergeMode } from 'angular-three-postprocessing';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { type ComposerTelemetry, SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas [camera]="camera">
			<app-effect-group-lab-scene
				*canvasContent
				[mergeMode]="mergeMode()"
				[enableNormalPass]="enableNormalPass()"
				[mountGroups]="mountGroups()"
				[fxGroupEnabled]="fxGroupEnabled()"
				[gradeGroupEnabled]="gradeGroupEnabled()"
				[speed]="speed()"
				[maxRadius]="maxRadius()"
				[waveSize]="waveSize()"
				[amplitude]="amplitude()"
				[autoFire]="autoFire()"
				[explodeTrigger]="explodeTrigger()"
				[followMouse]="followMouse()"
				[smoothTime]="smoothTime()"
				[bloomIntensity]="bloomIntensity()"
				[orbitOccluders]="orbitOccluders()"
				[shutterX]="shutterX()"
				[glassX]="glassX()"
				(telemetryChange)="telemetry.set($event)"
			/>
		</ngt-canvas>

		<div
			class="pointer-events-none absolute bottom-14 left-1/2 -translate-x-1/2 rounded-full border border-white/15 bg-black/60 px-3.5 py-1.5 font-mono text-xs text-neutral-200 tabular-nums backdrop-blur-md"
		>
			merge: {{ telemetry().mergeMode }} · effectPasses: {{ telemetry().activeEffectPasses }}/{{
				telemetry().totalEffectPasses
			}}
			· normalPass: {{ telemetry().normalPass }}
		</div>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Effect Group Lab" [expanded]="true">
				<tweakpane-folder title="Composer" [expanded]="true">
					<tweakpane-list label="Merge Mode" [(value)]="mergeMode" [options]="mergeModeOptions" />
					<tweakpane-checkbox label="Normal Pass" [(value)]="enableNormalPass" />
					<tweakpane-checkbox label="Mount Groups" [(value)]="mountGroups" />
				</tweakpane-folder>

				<tweakpane-folder title="Effect Groups" [expanded]="true">
					<tweakpane-checkbox label="ShockWave + Flare" [(value)]="fxGroupEnabled" />
					<tweakpane-checkbox label="Bloom + Vignette" [(value)]="gradeGroupEnabled" />
				</tweakpane-folder>

				<tweakpane-folder title="ShockWave">
					<tweakpane-number label="Speed" [(value)]="speed" [params]="speedParams" />
					<tweakpane-number label="Max Radius" [(value)]="maxRadius" [params]="maxRadiusParams" />
					<tweakpane-number label="Wave Size" [(value)]="waveSize" [params]="waveSizeParams" />
					<tweakpane-number label="Amplitude" [(value)]="amplitude" [params]="amplitudeParams" />
					<tweakpane-checkbox label="Auto Fire" [(value)]="autoFire" />
					<tweakpane-button title="Explode" label="Pulse" (click)="triggerExplode()" />
				</tweakpane-folder>

				<tweakpane-folder title="LensFlare & Occlusion" [expanded]="true">
					<tweakpane-checkbox label="Follow Mouse" [(value)]="followMouse" />
					<tweakpane-number label="Smooth Time" [(value)]="smoothTime" [params]="smoothTimeParams" />
					<tweakpane-number
						label="Bloom Intensity"
						[(value)]="bloomIntensity"
						[params]="bloomIntensityParams"
					/>
					<tweakpane-checkbox label="Animate Occluders" [(value)]="orbitOccluders" />
					<tweakpane-number
						label="Shutter X"
						[(value)]="shutterX"
						[params]="occluderXParams"
						[disabled]="orbitOccluders()"
					/>
					<tweakpane-number
						label="Glass X"
						[(value)]="glassX"
						[params]="occluderXParams"
						[disabled]="orbitOccluders()"
					/>
				</tweakpane-folder>
			</tweakpane-folder>
		</tweakpane-pane>

		<p class="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 text-sm text-neutral-400">
			Click floor or blocks to fire shockwave · Slide shutter/glass to test flare occlusion
		</p>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-effect-group-lab' },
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
export default class PostprocessingEffectGroupLab {
	protected readonly camera = { position: [0, 6.5, 11] as [number, number, number], fov: 52 };
	protected readonly mergeModeOptions: NgtpEffectComposerMergeMode[] = ['auto', 'all', 'none'];

	protected readonly mergeMode = signal<NgtpEffectComposerMergeMode>('auto');
	protected readonly enableNormalPass = signal(true);
	protected readonly mountGroups = signal(true);
	protected readonly telemetry = signal<ComposerTelemetry>({
		mergeMode: 'auto',
		activeEffectPasses: 2,
		totalEffectPasses: 2,
		normalPass: 'active',
	});

	protected readonly fxGroupEnabled = signal(true);
	protected readonly gradeGroupEnabled = signal(true);

	protected readonly speed = signal(1.25);
	protected readonly maxRadius = signal(1.0);
	protected readonly waveSize = signal(0.2);
	protected readonly amplitude = signal(0.05);
	protected readonly autoFire = signal(false);
	protected readonly explodeTrigger = signal(0);

	protected readonly followMouse = signal(false);
	protected readonly smoothTime = signal(0.4);
	protected readonly bloomIntensity = signal(0.8);
	protected readonly orbitOccluders = signal(false);
	protected readonly shutterX = signal(-2.8);
	protected readonly glassX = signal(2.8);

	protected readonly speedParams = { min: 0.1, max: 5, step: 0.05 };
	protected readonly maxRadiusParams = { min: 0.1, max: 3, step: 0.05 };
	protected readonly waveSizeParams = { min: 0.01, max: 1, step: 0.01 };
	protected readonly amplitudeParams = { min: 0, max: 0.3, step: 0.005 };
	protected readonly smoothTimeParams = { min: 0.05, max: 1.5, step: 0.05 };
	protected readonly bloomIntensityParams = { min: 0, max: 3, step: 0.05 };
	protected readonly occluderXParams = { min: -4, max: 4, step: 0.05 };

	protected triggerExplode() {
		this.explodeTrigger.update((count) => count + 1);
	}
}
