import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import {
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { GRADE_NAMES, type Grade } from './luts';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas [shadows]="true" [camera]="camera">
			<app-scene-graph *canvasContent [grade]="grade()" [opacity]="opacity()" [tetrahedral]="tetrahedral()" />
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="true" width="268px">
			<tweakpane-folder title="3D LUT Grading" [expanded]="true">
				<tweakpane-list label="Grade" [(value)]="grade" [options]="gradeNames" />
				<tweakpane-number label="Opacity" [(value)]="opacity" [params]="opacityParams" />
				<tweakpane-checkbox label="Tetrahedral Interp" [(value)]="tetrahedral" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	imports: [NgtCanvas, SceneGraph, TweakpanePane, TweakpaneFolder, TweakpaneList, TweakpaneNumber, TweakpaneCheckbox],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'postprocessing-lut' },
})
export default class PostprocessingLUT {
	protected readonly camera = { position: [24, 11, 24] as [number, number, number], fov: 40 };
	protected readonly opacityParams = { min: 0, max: 1, step: 0.01 };
	protected readonly gradeNames = GRADE_NAMES;
	protected readonly grade = signal<Grade>('Teal & orange');
	protected readonly opacity = signal(1);
	protected readonly tetrahedral = signal(true);
}
