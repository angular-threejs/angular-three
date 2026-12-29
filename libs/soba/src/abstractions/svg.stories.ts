import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	ElementRef,
	input,
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { NgtsSVG, NgtsSVGOptions } from 'angular-three-soba/abstractions';
import * as THREE from 'three';
import { GridHelper, Group } from 'three';
import { number, select, storyDecorators, storyObject } from '../setup-canvas';

const EMBLEM_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
	<circle cx="100" cy="100" r="88" fill="#0f172a" stroke="#38bdf8" stroke-width="5" />
	<circle cx="100" cy="100" r="72" fill="none" stroke="#1e3a5f" stroke-width="2.5" />
	<polygon points="100,20 170,60 170,140 100,180 30,140 30,60" fill="#1e293b" stroke="#6366f1" stroke-width="4" />
	<path d="M 100 34 C 142 34 166 64 166 100 C 166 136 142 166 100 166 C 58 166 34 136 34 100 C 34 64 58 34 100 34 Z" fill="#312e81" stroke="#818cf8" stroke-width="3.5" />
	<polygon points="100,40 152,132 48,132" fill="#f43f5e" stroke="#fda4af" stroke-width="4" />
	<polygon points="100,158 144,78 56,78" fill="#06b6d4" stroke="#cffafe" stroke-width="3.5" />
	<circle cx="100" cy="102" r="24" fill="#0f172a" stroke="#f59e0b" stroke-width="4" />
	<circle cx="100" cy="102" r="10" fill="#f8fafc" stroke="#38bdf8" stroke-width="2.5" />
</svg>
`;

@Component({
	template: `
		<ngt-group #rig>
			<ngts-svg [src]="svgSource" [options]="svgOptions()" />
		</ngt-group>

		<ngt-grid-helper *args="[10, 10, '#334155', '#1e293b']" [position.y]="-2.15" />
	`,
	imports: [NgtArgs, NgtsSVG],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultSVGStory {
	depth = input<'renderOrder' | 'offset'>('renderOrder');
	skipFills = input(false);
	skipStrokes = input(false);
	fillOpacity = input(1);
	strokeOpacity = input(1);
	curveSegments = input(12);

	protected readonly svgSource = { svg: EMBLEM_SVG };

	protected svgOptions = computed<Partial<NgtsSVGOptions>>(() => ({
		depth: this.depth(),
		skipFills: this.skipFills(),
		skipStrokes: this.skipStrokes(),
		fillOpacity: this.fillOpacity(),
		strokeOpacity: this.strokeOpacity(),
		curveSegments: this.curveSegments(),
		scale: 0.018,
		position: [-1.8, 1.8, 0],
	}));

	private rigRef = viewChild<ElementRef<THREE.Group>>('rig');

	constructor() {
		extend({ GridHelper, Group });

		beforeRender(({ clock }) => {
			const rig = this.rigRef()?.nativeElement;
			if (rig) {
				rig.rotation.y = Math.sin(clock.elapsedTime * 0.65) * 0.48;
			}
		});
	}
}

export default {
	title: 'Abstractions/SVG',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultSVGStory, {
	background: '#050814',
	lights: false,
	camera: { position: [0, 0.35, 5.2], fov: 48 },
	argsOptions: {
		depth: select('renderOrder', { options: ['renderOrder', 'offset'] }),
		skipFills: false,
		skipStrokes: false,
		fillOpacity: number(1, { range: true, min: 0.1, max: 1, step: 0.05 }),
		strokeOpacity: number(1, { range: true, min: 0.1, max: 1, step: 0.05 }),
		curveSegments: number(12, { range: true, min: 2, max: 32, step: 1 }),
	},
});
