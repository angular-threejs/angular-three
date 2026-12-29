import { ChangeDetectionStrategy, Component, computed, effect, signal } from '@angular/core';
import { type NgtpKuwaharaOptions } from 'angular-three-postprocessing';
import {
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { injectReducedMotion, isEditableKeyboardTarget, type ShowcasePreset } from '../shared/showcase';
import { type KuwaharaMood, KuwaharaScene } from './scene';

type KuwaharaPresetId = 'fine-gouache' | 'oil-impasto' | 'palette-knife';

const KUWAHARA_PRESETS: readonly ShowcasePreset<Required<NgtpKuwaharaOptions>>[] = [
	{ id: 'fine-gouache', label: 'Fine Gouache', options: { radius: 3, sectorCount: 8 } },
	{ id: 'oil-impasto', label: 'Oil Impasto', options: { radius: 6, sectorCount: 8 } },
	{ id: 'palette-knife', label: 'Broad Palette Knife', options: { radius: 10, sectorCount: 4 } },
];

const MOOD_ORDER: readonly KuwaharaMood[] = ['golden', 'chiaroscuro', 'garden'];

const MOOD_LABELS: Record<KuwaharaMood, string> = {
	golden: 'Golden Atelier',
	chiaroscuro: 'Vermeer Chiaroscuro',
	garden: 'Monet Garden',
};

@Component({
	template: `
		<ngt-canvas shadows [dpr]="dpr" [frameloop]="frameloop()" [camera]="camera">
			<app-kuwahara-scene
				*canvasContent
				[enabled]="enabled()"
				[options]="kuwaharaOptions()"
				[mood]="mood()"
				[autoRotate]="autoRotate()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="paneExpanded" width="268px">
			<tweakpane-folder title="Kuwahara Painterly" [(expanded)]="folderExpanded">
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
				@for (rev of [presetRev()]; track rev) {
					<tweakpane-number [(value)]="radius" label="Radius" [params]="radiusParams" [debounce]="0" />
					<tweakpane-number
						[(value)]="sectorCount"
						label="Sector Count"
						[params]="sectorCountParams"
						[debounce]="0"
					/>
				}
				@for (rev of [moodRev()]; track rev) {
					<tweakpane-list [(value)]="mood" label="Lighting Mood" [options]="moodOptions" [debounce]="0" />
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
				class="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-full border border-stone-900/15 bg-stone-50/85 p-1.5 shadow-lg backdrop-blur-md"
			>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-stone-900 transition hover:bg-stone-900/10 focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-2 focus-visible:outline-none"
					[class.bg-stone-900]="!enabled()"
					[class.text-stone-50]="!enabled()"
					[class.hover:bg-stone-800]="!enabled()"
					[attr.aria-pressed]="!enabled()"
					(click)="toggleEnabled()"
				>
					{{ enabled() ? 'Show Original' : 'Painterly' }} (O)
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-stone-900 transition hover:bg-stone-900/10 focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-2 focus-visible:outline-none"
					(click)="cycleMood()"
				>
					Cycle Mood: {{ moodLabel() }}
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full px-4 text-xs font-medium text-stone-900 transition hover:bg-stone-900/10 focus-visible:ring-2 focus-visible:ring-amber-700 focus-visible:ring-offset-2 focus-visible:outline-none"
					[attr.aria-pressed]="autoRotate()"
					(click)="toggleTurntable()"
				>
					Turntable: {{ autoRotate() ? 'On' : 'Off' }}
				</button>
			</div>
			<p class="rounded-full bg-stone-50/75 px-3 py-1 text-xs text-stone-700 backdrop-blur-sm">
				Drag to orbit · Press O to compare original
			</p>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'postprocessing-kuwahara',
		'(window:keydown)': 'onKeyDown($event)',
	},
	imports: [
		NgtCanvas,
		KuwaharaScene,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneCheckbox,
		TweakpaneList,
		TweakpaneNumber,
	],
})
export default class PostprocessingKuwahara {
	protected readonly dpr: [number, number] = [1, 2];
	protected readonly paneExpanded = typeof window === 'undefined' ? true : window.innerWidth >= 640;
	protected readonly camera = { position: [3.2, 2.0, 6.2] as [number, number, number], fov: 38 };

	protected readonly presetOptions: Record<string, KuwaharaPresetId> = {
		'Fine Gouache': 'fine-gouache',
		'Oil Impasto': 'oil-impasto',
		'Broad Palette Knife': 'palette-knife',
	};
	protected readonly moodOptions: Record<string, KuwaharaMood> = {
		'Golden Atelier': 'golden',
		'Vermeer Chiaroscuro': 'chiaroscuro',
		'Monet Garden': 'garden',
	};

	protected readonly radiusParams = { min: 1, max: 12, step: 0.5 };
	protected readonly sectorCountParams = { min: 2, max: 8, step: 1 };

	private readonly reducedMotion = injectReducedMotion();

	protected readonly folderExpanded = signal(true);
	protected readonly enabledRev = signal(0);
	protected readonly presetRev = signal(0);
	protected readonly moodRev = signal(0);
	protected readonly turntableRev = signal(0);
	protected readonly enabled = signal(true);
	protected readonly presetId = signal<KuwaharaPresetId>('oil-impasto');
	protected readonly radius = signal(6);
	protected readonly sectorCount = signal(8);
	protected readonly mood = signal<KuwaharaMood>('golden');
	protected readonly autoRotate = signal(!this.reducedMotion());

	protected readonly frameloop = computed<'always' | 'demand'>(() => (this.autoRotate() ? 'always' : 'demand'));
	protected readonly moodLabel = computed(() => MOOD_LABELS[this.mood()]);
	protected readonly kuwaharaOptions = computed<NgtpKuwaharaOptions>(() => ({
		radius: this.radius(),
		sectorCount: this.sectorCount(),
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

	protected onSelectPreset(id: KuwaharaPresetId) {
		const preset = KUWAHARA_PRESETS.find((entry) => entry.id === id);
		if (!preset) return;

		this.presetId.set(id);
		this.radius.set(preset.options.radius);
		this.sectorCount.set(preset.options.sectorCount);
		this.presetRev.update((v) => v + 1);
	}

	protected toggleEnabled() {
		this.enabled.update((value) => !value);
		this.enabledRev.update((v) => v + 1);
	}

	protected cycleMood() {
		this.mood.update((current) => {
			const index = MOOD_ORDER.indexOf(current);
			return MOOD_ORDER[(index + 1) % MOOD_ORDER.length];
		});
		this.moodRev.update((v) => v + 1);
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
