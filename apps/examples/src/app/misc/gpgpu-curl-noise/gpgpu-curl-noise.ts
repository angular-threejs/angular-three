import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TweakpaneFolder, TweakpaneNumber, TweakpanePane } from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas linear [camera]="camera" [gl]="gl">
			<app-scene-graph
				*canvasContent
				[focus]="focus()"
				[speed]="speed()"
				[aperture]="aperture()"
				[fov]="fov()"
				[curl]="curl()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Curl Noise DOF" [expanded]="true">
				<tweakpane-number [(value)]="focus" label="Focus" [params]="focusParams" />
				<tweakpane-number [(value)]="speed" label="Speed" [params]="speedParams" />
				<tweakpane-number [(value)]="aperture" label="Aperture" [params]="apertureParams" />
				<tweakpane-number [(value)]="fov" label="FOV" [params]="fovParams" />
				<tweakpane-number [(value)]="curl" label="Curl" [params]="curlParams" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'misc-gpgpu-curl-noise' },
	imports: [NgtCanvas, SceneGraph, TweakpanePane, TweakpaneFolder, TweakpaneNumber],
})
export default class MiscGpgpuCurlNoise {
	protected readonly camera = { fov: 25, position: [0, 0, 6] as [number, number, number] };
	protected readonly gl = { antialias: true, alpha: true };

	protected readonly focus = signal(5.1);
	protected readonly speed = signal(100);
	protected readonly aperture = signal(1.8);
	protected readonly fov = signal(20);
	protected readonly curl = signal(0.25);

	protected readonly focusParams = { min: 3, max: 7, step: 0.01 };
	protected readonly speedParams = { min: 0.1, max: 100, step: 0.1 };
	protected readonly apertureParams = { min: 1, max: 5.6, step: 0.1 };
	protected readonly fovParams = { min: 1, max: 200, step: 1 };
	protected readonly curlParams = { min: 0.01, max: 0.5, step: 0.01 };
}
