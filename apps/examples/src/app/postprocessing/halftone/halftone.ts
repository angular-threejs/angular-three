import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { HalftoneShape, type NgtpHalftoneOptions } from 'angular-three-postprocessing';
import {
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { injectReducedMotion, isEditableKeyboardTarget, type ShowcasePreset } from '../shared/showcase';
import { type HalftonePalette, HalftoneScene } from './scene';

type HalftonePresetId = 'rgb-offset' | 'moire-drift' | 'noir-matrix' | 'scanline-strip';

interface HalftonePresetOptions {
	readonly shape: HalftoneShape;
	readonly radius: number;
	readonly scatter: number;
	readonly greyscale: boolean;
	readonly rotateRDeg: number;
	readonly rotateGDeg: number;
	readonly rotateBDeg: number;
}

const DEG_TO_RAD = Math.PI / 180;
const formatDegrees = (value: number) => `${Math.round(value)}°`;

const HALFTONE_PRESETS: readonly ShowcasePreset<HalftonePresetOptions>[] = [
	{
		id: 'rgb-offset',
		label: 'RGB Offset',
		options: {
			shape: HalftoneShape.Dot,
			radius: 7,
			scatter: 0.05,
			greyscale: false,
			rotateRDeg: 15,
			rotateGDeg: 30,
			rotateBDeg: 45,
		},
	},
	{
		id: 'moire-drift',
		label: 'Moire Drift',
		options: {
			shape: HalftoneShape.Ellipse,
			radius: 9,
			scatter: 0.28,
			greyscale: false,
			rotateRDeg: 8,
			rotateGDeg: 42,
			rotateBDeg: 78,
		},
	},
	{
		id: 'noir-matrix',
		label: 'Noir Matrix',
		options: {
			shape: HalftoneShape.Square,
			radius: 8,
			scatter: 0,
			greyscale: true,
			rotateRDeg: 45,
			rotateGDeg: 45,
			rotateBDeg: 45,
		},
	},
	{
		id: 'scanline-strip',
		label: 'Scanline Strip',
		options: {
			shape: HalftoneShape.Line,
			radius: 6,
			scatter: 0.04,
			greyscale: false,
			rotateRDeg: 0,
			rotateGDeg: 6,
			rotateBDeg: 12,
		},
	},
];

const PALETTE_ORDER: readonly HalftonePalette[] = ['prism', 'citrus', 'coral'];

const PALETTE_LABELS: Record<HalftonePalette, string> = {
	prism: 'Prism Studio',
	citrus: 'Citrus Press',
	coral: 'Cobalt & Coral',
};

@Component({
	template: `
		<ngt-canvas shadows [dpr]="dpr" [frameloop]="frameloop()" [camera]="camera">
			<app-halftone-scene
				*canvasContent
				[enabled]="enabled()"
				[options]="halftoneOptions()"
				[palette]="palette()"
				[autoRotate]="autoRotate()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="paneExpanded" width="268px">
			<tweakpane-folder title="Halftone Studio" [(expanded)]="folderExpanded">
				@for (rev of [enabledRev()]; track rev) {
					<tweakpane-checkbox [(value)]="enabled" label="Enabled" [debounce]="0" />
				}
				<tweakpane-list
					[value]="presetId()"
					(valueChange)="onSelectPreset($event)"
					label="Preset"
					[options]="presetOptions"
					[debounce]="0"
				/>
				@for (rev of [paletteRev()]; track rev) {
					<tweakpane-list [(value)]="palette" label="Palette" [options]="paletteOptions" [debounce]="0" />
				}
				@for (rev of [presetRev()]; track rev) {
					<tweakpane-list [(value)]="shape" label="Shape" [options]="shapeOptions" [debounce]="0" />
					<tweakpane-number [(value)]="radius" label="Radius" [params]="radiusParams" [debounce]="0" />
					<tweakpane-number [(value)]="scatter" label="Scatter" [params]="scatterParams" [debounce]="0" />
					<tweakpane-checkbox [(value)]="greyscale" label="Greyscale" [debounce]="0" />
					<tweakpane-number [(value)]="rotateRDeg" label="Rotate R" [params]="angleParams" [debounce]="0" />
					<tweakpane-number [(value)]="rotateGDeg" label="Rotate G" [params]="angleParams" [debounce]="0" />
					<tweakpane-number [(value)]="rotateBDeg" label="Rotate B" [params]="angleParams" [debounce]="0" />
				}
				@for (rev of [turntableRev()]; track rev) {
					<tweakpane-checkbox [(value)]="autoRotate" label="Turntable" [debounce]="0" />
				}
			</tweakpane-folder>
		</tweakpane-pane>

		<div
			class="pointer-events-none absolute bottom-44 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 lg:bottom-5"
		>
			<div
				class="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-slate-950/80 p-1.5 shadow-lg backdrop-blur-md"
			>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-slate-100 transition hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 focus-visible:outline-none"
					[class.bg-sky-400]="!enabled()"
					[class.text-slate-950]="!enabled()"
					[class.hover:bg-sky-300]="!enabled()"
					[attr.aria-pressed]="!enabled()"
					(click)="toggleEnabled()"
				>
					{{ enabled() ? 'Show Original' : 'Halftone' }} (O)
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-slate-100 transition hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 focus-visible:outline-none"
					(click)="cyclePalette()"
				>
					Cycle Palette: {{ paletteLabel() }}
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-slate-100 transition hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 focus-visible:outline-none"
					[attr.aria-pressed]="autoRotate()"
					(click)="toggleTurntable()"
				>
					Turntable: {{ autoRotate() ? 'On' : 'Off' }}
				</button>
			</div>
			<p class="rounded-full bg-slate-950/65 px-3 py-1 text-xs text-slate-300 backdrop-blur-sm">
				Drag to orbit · Press O to compare original
			</p>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'postprocessing-halftone',
		'(window:keydown)': 'onKeyDown($event)',
	},
	imports: [
		NgtCanvas,
		HalftoneScene,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneCheckbox,
		TweakpaneList,
		TweakpaneNumber,
	],
})
export default class PostprocessingHalftone {
	protected readonly dpr: [number, number] = [1, 2];
	protected readonly paneExpanded = typeof window === 'undefined' ? true : window.innerWidth >= 640;
	protected readonly camera = { position: [3.8, 2.3, 6.4] as [number, number, number], fov: 38 };

	protected readonly presetOptions: Record<string, HalftonePresetId> = {
		'RGB Offset': 'rgb-offset',
		'Moire Drift': 'moire-drift',
		'Noir Matrix': 'noir-matrix',
		'Scanline Strip': 'scanline-strip',
	};
	protected readonly paletteOptions: Record<string, HalftonePalette> = {
		'Prism Studio': 'prism',
		'Citrus Press': 'citrus',
		'Cobalt & Coral': 'coral',
	};
	protected readonly shapeOptions: Record<string, HalftoneShape> = {
		Dot: HalftoneShape.Dot,
		Ellipse: HalftoneShape.Ellipse,
		Line: HalftoneShape.Line,
		Square: HalftoneShape.Square,
	};

	protected readonly radiusParams = { min: 1, max: 16, step: 0.5 };
	protected readonly scatterParams = { min: 0, max: 1, step: 0.02 };
	protected readonly angleParams = { min: 0, max: 180, step: 1, format: formatDegrees };

	private readonly reducedMotion = injectReducedMotion();

	protected readonly folderExpanded = signal(true);
	protected readonly enabledRev = signal(0);
	protected readonly paletteRev = signal(0);
	protected readonly presetRev = signal(0);
	protected readonly turntableRev = signal(0);
	protected readonly enabled = signal(true);
	protected readonly presetId = signal<HalftonePresetId>('rgb-offset');
	protected readonly palette = signal<HalftonePalette>('prism');
	protected readonly shape = signal<HalftoneShape>(HalftoneShape.Dot);
	protected readonly radius = signal(7);
	protected readonly scatter = signal(0.05);
	protected readonly greyscale = signal(false);
	protected readonly rotateRDeg = signal(15);
	protected readonly rotateGDeg = signal(30);
	protected readonly rotateBDeg = signal(45);
	protected readonly autoRotate = signal(!this.reducedMotion());

	protected readonly frameloop = computed<'always' | 'demand'>(() => (this.autoRotate() ? 'always' : 'demand'));
	protected readonly paletteLabel = computed(() => PALETTE_LABELS[this.palette()]);
	protected readonly halftoneOptions = computed<NgtpHalftoneOptions>(() => ({
		shape: this.shape(),
		radius: this.radius(),
		scatter: this.scatter(),
		greyscale: this.greyscale(),
		rotateR: this.rotateRDeg() * DEG_TO_RAD,
		rotateG: this.rotateGDeg() * DEG_TO_RAD,
		rotateB: this.rotateBDeg() * DEG_TO_RAD,
	}));

	constructor() {
		let previousReduced = this.reducedMotion();
		effect(() => {
			const reduced = this.reducedMotion();
			if (reduced && !previousReduced) {
				this.autoRotate.set(false);
				this.turntableRev.update((v) => v + 1);
			}
			previousReduced = reduced;
		});
	}

	protected onSelectPreset(id: HalftonePresetId) {
		const preset = HALFTONE_PRESETS.find((entry) => entry.id === id);
		if (!preset) return;

		this.presetId.set(id);
		this.shape.set(preset.options.shape);
		this.radius.set(preset.options.radius);
		this.scatter.set(preset.options.scatter);
		this.greyscale.set(preset.options.greyscale);
		this.rotateRDeg.set(preset.options.rotateRDeg);
		this.rotateGDeg.set(preset.options.rotateGDeg);
		this.rotateBDeg.set(preset.options.rotateBDeg);
		this.presetRev.update((v) => v + 1);
	}

	protected toggleEnabled() {
		this.enabled.update((value) => !value);
		this.enabledRev.update((v) => v + 1);
	}

	protected cyclePalette() {
		this.palette.update((current) => {
			const index = PALETTE_ORDER.indexOf(current);
			return PALETTE_ORDER[(index + 1) % PALETTE_ORDER.length];
		});
		this.paletteRev.update((v) => v + 1);
	}

	protected toggleTurntable() {
		this.autoRotate.update((value) => !value);
		this.turntableRev.update((v) => v + 1);
	}

	protected onKeyDown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey || isEditableKeyboardTarget(event.target)) return;
		if (event.key === 'o' || event.key === 'O') {
			event.preventDefault();
			this.toggleEnabled();
		}
	}
}
