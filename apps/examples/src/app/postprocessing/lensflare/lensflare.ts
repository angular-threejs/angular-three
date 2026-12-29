import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import {
	TweakpaneCheckbox,
	TweakpaneColor,
	TweakpaneFolder,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import * as THREE from 'three';
import { type LensFlareEffectConfig, SceneGraph } from './scene';

export function hexToColorGain255(hex: string): THREE.Color {
	return new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace).multiplyScalar(255);
}

@Component({
	template: `
		<ngt-canvas [dpr]="1" [gl]="gl" [camera]="camera">
			<app-scene-graph
				*canvasContent
				[position]="position()"
				[followMouse]="followMouse()"
				[smoothTime]="smoothTime()"
				[flareConfig]="flareConfig()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="LensFlare" [expanded]="true">
				<tweakpane-checkbox [(value)]="enabled" label="Enabled" />
				<tweakpane-checkbox [(value)]="followMouse" label="Follow Mouse" />
				<tweakpane-number [(value)]="smoothTime" label="Smooth Time" [params]="smoothTimeParams" />
				<tweakpane-number [(value)]="posX" label="Pos X" [params]="posXParams" />
				<tweakpane-number [(value)]="posY" label="Pos Y" [params]="posYParams" />
				<tweakpane-number [(value)]="posZ" label="Pos Z" [params]="posZParams" />
				<tweakpane-number [(value)]="glareSize" label="Glare Size" [params]="glareSizeParams" />
				<tweakpane-number [(value)]="starPoints" label="Star Points" [params]="starPointsParams" />
				<tweakpane-checkbox [(value)]="animated" label="Animated" />
				<tweakpane-checkbox [(value)]="anamorphic" label="Anamorphic" />
				<tweakpane-color [(value)]="colorGainHex" label="Color Gain" />

				<tweakpane-folder title="Flare" [expanded]="true">
					<tweakpane-number [(value)]="flareSpeed" label="Flare Speed" [params]="flareUnitParams" />
					<tweakpane-number [(value)]="flareShape" label="Flare Shape" [params]="flareUnitParams" />
					<tweakpane-number [(value)]="flareSize" label="Flare Size" [params]="flareSizeParams" />
				</tweakpane-folder>

				<tweakpane-folder title="Secondary Ghosts">
					<tweakpane-checkbox [(value)]="secondaryGhosts" label="Secondary Ghosts" />
					<tweakpane-number [(value)]="ghostScale" label="Ghost Scale" [params]="glareSizeParams" />
					<tweakpane-checkbox [(value)]="aditionalStreaks" label="Additional Streaks" />
				</tweakpane-folder>

				<tweakpane-folder title="Starburst">
					<tweakpane-checkbox [(value)]="starBurst" label="Starburst" />
					<tweakpane-number [(value)]="haloScale" label="Halo Scale" [params]="haloScaleParams" />
				</tweakpane-folder>
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-lensflare' },
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneCheckbox,
		TweakpaneNumber,
		TweakpaneColor,
	],
})
export default class PostprocessingLensflare {
	protected readonly gl = { antialias: false };
	protected readonly camera = { position: [0, 0, 20] as [number, number, number], near: 0.5, fov: 45 };

	protected readonly enabled = signal(true);
	protected readonly followMouse = signal(false);
	protected readonly smoothTime = signal(0.7);
	protected readonly posX = signal(-25);
	protected readonly posY = signal(6);
	protected readonly posZ = signal(-60);
	protected readonly glareSize = signal(0.35);
	protected readonly starPoints = signal(6);
	protected readonly animated = signal(true);
	protected readonly anamorphic = signal(false);
	protected readonly colorGainHex = signal('#38160b');

	protected readonly flareSpeed = signal(0.4);
	protected readonly flareShape = signal(0.1);
	protected readonly flareSize = signal(0.005);

	protected readonly secondaryGhosts = signal(true);
	protected readonly ghostScale = signal(0.1);
	protected readonly aditionalStreaks = signal(true);

	protected readonly starBurst = signal(true);
	protected readonly haloScale = signal(0.5);

	protected readonly smoothTimeParams = { min: 0.05, max: 2.0, step: 0.05 };
	protected readonly posXParams = { min: -60, max: 60, step: 1 };
	protected readonly posYParams = { min: -30, max: 30, step: 1 };
	protected readonly posZParams = { min: -100, max: -10, step: 1 };
	protected readonly glareSizeParams = { min: 0.01, max: 1.0, step: 0.01 };
	protected readonly starPointsParams = { min: 0, max: 32, step: 1 };
	protected readonly flareUnitParams = { min: 0, max: 1, step: 0.001 };
	protected readonly flareSizeParams = { min: 0, max: 0.01, step: 0.001 };
	protected readonly haloScaleParams = { min: 0.3, max: 1.0, step: 0.01 };

	// memoize colorGain separately so unrelated control changes keep the exact THREE.Color reference
	protected readonly colorGain = computed(() => hexToColorGain255(this.colorGainHex()));
	protected readonly position = computed<[number, number, number]>(() => [this.posX(), this.posY(), this.posZ()]);

	protected readonly flareConfig = computed<LensFlareEffectConfig>(() => ({
		enabled: this.enabled(),
		glareSize: this.glareSize(),
		starPoints: this.starPoints(),
		animated: this.animated(),
		anamorphic: this.anamorphic(),
		colorGain: this.colorGain(),
		flareSpeed: this.flareSpeed(),
		flareShape: this.flareShape(),
		flareSize: this.flareSize(),
		secondaryGhosts: this.secondaryGhosts(),
		ghostScale: this.ghostScale(),
		aditionalStreaks: this.aditionalStreaks(),
		starBurst: this.starBurst(),
		haloScale: this.haloScale(),
	}));
}
