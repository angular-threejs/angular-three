import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TweakpaneCheckbox, TweakpaneFolder, TweakpaneNumber, TweakpanePane } from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas shadows [camera]="camera">
			<app-scene-graph
				*canvasContent
				[wind]="wind()"
				[debug]="debug()"
				[scale]="scale()"
				[alphaTest]="alphaTest()"
				[intensity]="intensity()"
				[shadowDistance]="shadowDistance()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Spotlight Gobo Shadows" [expanded]="true">
				<tweakpane-checkbox [(value)]="wind" label="Wind" />
				<tweakpane-checkbox [(value)]="debug" label="Debug" />
				<tweakpane-number [(value)]="scale" label="Scale" [params]="scaleParams" />
				<tweakpane-number [(value)]="alphaTest" label="Alpha Test" [params]="alphaTestParams" />
				<tweakpane-number [(value)]="intensity" label="Intensity" [params]="intensityParams" />
				<tweakpane-number [(value)]="shadowDistance" label="Gobo Distance" [params]="shadowDistanceParams" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'misc-spotlight-shadows' },
	imports: [NgtCanvas, SceneGraph, TweakpanePane, TweakpaneFolder, TweakpaneCheckbox, TweakpaneNumber],
})
export default class MiscSpotlightShadows {
	protected readonly camera = {
		position: [1, 3, 1] as [number, number, number],
		fov: 60,
		near: 0.01,
		far: 50,
	};

	protected readonly wind = signal(true);
	protected readonly debug = signal(false);
	protected readonly scale = signal(4);
	protected readonly alphaTest = signal(0.5);
	protected readonly intensity = signal(5);
	protected readonly shadowDistance = signal(0.4);

	protected readonly scaleParams = { min: 1, max: 8, step: 0.1 };
	protected readonly alphaTestParams = { min: 0.1, max: 0.9, step: 0.05 };
	protected readonly intensityParams = { min: 0.5, max: 15, step: 0.5 };
	protected readonly shadowDistanceParams = { min: 0.1, max: 1.0, step: 0.05 };
}
