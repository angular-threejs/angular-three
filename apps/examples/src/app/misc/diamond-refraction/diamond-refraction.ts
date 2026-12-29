import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TweakpaneColor, TweakpaneFolder, TweakpaneNumber, TweakpanePane } from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas shadows [camera]="camera">
			<app-scene-graph
				*canvasContent
				[bounces]="bounces()"
				[aberrationStrength]="aberrationStrength()"
				[ior]="ior()"
				[fresnel]="fresnel()"
				[color]="color()"
				[causticsIntensity]="causticsIntensity()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Diamond Refraction" [expanded]="true">
				<tweakpane-number label="Bounces" [(value)]="bounces" [params]="bouncesParams" />
				<tweakpane-number label="Aberration" [(value)]="aberrationStrength" [params]="aberrationParams" />
				<tweakpane-number label="IOR" [(value)]="ior" [params]="iorParams" />
				<tweakpane-number label="Fresnel" [(value)]="fresnel" [params]="fresnelParams" />
				<tweakpane-color label="Color" [(value)]="color" />
				<tweakpane-number label="Caustics" [(value)]="causticsIntensity" [params]="causticsIntensityParams" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	imports: [NgtCanvas, SceneGraph, TweakpanePane, TweakpaneFolder, TweakpaneNumber, TweakpaneColor],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'misc-diamond-refraction' },
})
export default class MiscDiamondRefraction {
	protected readonly camera = { position: [-5, 0.5, 5] as [number, number, number], fov: 45 };

	protected readonly bouncesParams = { min: 0, max: 8, step: 1 };
	protected readonly aberrationParams = { min: 0, max: 0.1, step: 0.005 };
	protected readonly iorParams = { min: 1.0, max: 5.0, step: 0.05 };
	protected readonly fresnelParams = { min: 0, max: 1, step: 0.01 };
	protected readonly causticsIntensityParams = { min: 0, max: 0.5, step: 0.005 };

	protected readonly bounces = signal(3);
	protected readonly aberrationStrength = signal(0.01);
	protected readonly ior = signal(2.75);
	protected readonly fresnel = signal(1);
	protected readonly color = signal('#ffffff');
	protected readonly causticsIntensity = signal(0.1);
}
