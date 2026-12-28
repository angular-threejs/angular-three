import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { type TiltShift2EffectOptions, type TiltShiftEffectOptions } from 'angular-three-postprocessing';
import {
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
	TweakpanePoint,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { KernelSize } from 'postprocessing';
import { SceneGraph, type TiltShiftMode } from './scene';

@Component({
	template: `
		<ngt-canvas shadows [camera]="camera">
			<app-scene-graph
				*canvasContent
				[enabled]="enabled()"
				[mode]="mode()"
				[tiltShiftOptions]="tiltShiftOptions()"
				[tiltShift2Options]="tiltShift2Options()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="Tilt Shift" [expanded]="true">
				<tweakpane-checkbox label="enabled" [(value)]="enabled" />
				<tweakpane-list label="mode" [(value)]="mode" [options]="modeOptions" />

				<tweakpane-folder title="TiltShift" [expanded]="true" [hidden]="mode() !== 'TiltShift'">
					<tweakpane-number label="offset" [(value)]="offset" [params]="offsetParams" />
					<tweakpane-number label="rotation" [(value)]="rotation" [params]="rotationParams" />
					<tweakpane-number label="focusArea" [(value)]="focusArea" [params]="unitParams" />
					<tweakpane-number label="feather" [(value)]="feather" [params]="unitParams" />
					<tweakpane-list label="kernelSize" [(value)]="kernelSize" [options]="kernelSizeOptions" />
				</tweakpane-folder>

				<tweakpane-folder title="TiltShift2" [expanded]="true" [hidden]="mode() !== 'TiltShift2'">
					<tweakpane-number label="blur" [(value)]="blur" [params]="unitParams" />
					<tweakpane-number label="taper" [(value)]="taper" [params]="taperParams" />
					<tweakpane-number label="samples" [(value)]="samples" [params]="samplesParams" />
					<tweakpane-point label="start" [(value)]="start" [params]="pointParams" />
					<tweakpane-point label="end" [(value)]="end" [params]="pointParams" />
				</tweakpane-folder>
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-tilt-shift' },
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneCheckbox,
		TweakpaneList,
		TweakpaneNumber,
		TweakpanePoint,
	],
})
export default class PostprocessingTiltShift {
	protected readonly camera = { position: [24, 22, 24] as [number, number, number], fov: 30 };

	protected readonly enabled = signal(true);
	protected readonly mode = signal<TiltShiftMode>('TiltShift');
	protected readonly modeOptions: TiltShiftMode[] = ['TiltShift', 'TiltShift2'];

	protected readonly offset = signal(0);
	protected readonly rotation = signal(0);
	protected readonly focusArea = signal(0.35);
	protected readonly feather = signal(0.3);
	protected readonly kernelSize = signal<KernelSize>(KernelSize.LARGE);
	protected readonly offsetParams = { min: -0.5, max: 0.5, step: 0.01 };
	protected readonly rotationParams = { min: -1.57, max: 1.57, step: 0.01 };
	protected readonly unitParams = { min: 0, max: 1, step: 0.01 };
	protected readonly taperParams = { min: 0.01, max: 1, step: 0.01 };
	protected readonly samplesParams = { min: 3, max: 50, step: 1 };
	protected readonly kernelSizeOptions: Record<string, KernelSize> = {
		'Very small': KernelSize.VERY_SMALL,
		Small: KernelSize.SMALL,
		Medium: KernelSize.MEDIUM,
		Large: KernelSize.LARGE,
		'Very large': KernelSize.VERY_LARGE,
		Huge: KernelSize.HUGE,
	};

	protected readonly blur = signal(0.25);
	protected readonly taper = signal(0.5);
	protected readonly samples = signal(10);
	protected readonly start = signal<[number, number]>([0, 0.5]);
	protected readonly end = signal<[number, number]>([1, 0.5]);
	protected readonly pointParams = {
		x: { min: 0, max: 1, step: 0.01 },
		y: { min: 0, max: 1, step: 0.01 },
	};

	protected readonly tiltShiftOptions = computed<Omit<TiltShiftEffectOptions, 'blendFunction'>>(() => ({
		offset: this.offset(),
		rotation: this.rotation(),
		focusArea: this.focusArea(),
		feather: this.feather(),
		kernelSize: this.kernelSize(),
	}));

	protected readonly tiltShift2Options = computed<Omit<TiltShift2EffectOptions, 'blendFunction'>>(() => {
		const [startX, startY] = this.start();
		const [rawEndX, rawEndY] = this.end();
		const start: [number, number] = [startX, startY];
		let end: [number, number] = [rawEndX, rawEndY];
		if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 1e-4) {
			const fallbackX = start[0] < 0.99 ? start[0] + 0.01 : start[0] - 0.01;
			end = [fallbackX, start[1]];
		}
		return {
			blur: this.blur(),
			taper: Math.max(0.01, this.taper()),
			samples: Math.max(3, this.samples()),
			start,
			end,
		};
	});
}
