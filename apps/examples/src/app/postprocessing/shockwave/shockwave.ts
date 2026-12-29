import { ChangeDetectionStrategy, Component, computed, effect, signal, untracked } from '@angular/core';
import { type ShockWaveEffectOptions } from 'angular-three-postprocessing';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { injectReducedMotion, isEditableKeyboardTarget, type ShowcasePreset } from '../shared/showcase';
import { SceneGraph, type ShockWavePulseTrigger } from './scene';

interface ShockWavePresetOptions {
	readonly speed: number;
	readonly maxRadius: number;
	readonly waveSize: number;
	readonly amplitude: number;
}

const SHOCKWAVE_PRESETS: readonly ShowcasePreset<ShockWavePresetOptions>[] = [
	{
		id: 'crisp-ping',
		label: 'Crisp Ping',
		options: { speed: 1.45, maxRadius: 1.15, waveSize: 0.18, amplitude: 0.055 },
	},
	{
		id: 'seismic-surge',
		label: 'Seismic Surge',
		options: { speed: 0.85, maxRadius: 2.1, waveSize: 0.42, amplitude: 0.14 },
	},
	{
		id: 'micro-ripple',
		label: 'Micro Ripple',
		options: { speed: 2.4, maxRadius: 0.65, waveSize: 0.08, amplitude: 0.03 },
	},
];

const DEFAULT_PRESET = SHOCKWAVE_PRESETS[0];

const PRESET_LIST_OPTIONS: Record<string, string> = Object.fromEntries(
	SHOCKWAVE_PRESETS.map((preset) => [preset.label, preset.id]),
);

@Component({
	template: `
		<ngt-canvas shadows [dpr]="[1, 2]" [camera]="camera">
			<app-shockwave-scene
				*canvasContent
				[options]="shockWaveOptions()"
				[bloomIntensity]="bloomIntensity()"
				[pulseTrigger]="pulseTrigger()"
				[autoPulse]="autoPulseActive()"
				[reducedMotion]="reducedMotion()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="paneExpanded" width="268px">
			<tweakpane-folder title="ShockWave" [expanded]="true">
				<tweakpane-list
					label="Preset"
					[value]="presetId()"
					(valueChange)="onPresetChange($event)"
					[options]="presetOptions"
				/>
				@for (rev of [presetRev()]; track rev) {
					<tweakpane-number label="Speed" [(value)]="speed" [params]="speedParams" [debounce]="0" />
					<tweakpane-number
						label="Max Radius"
						[(value)]="maxRadius"
						[params]="maxRadiusParams"
						[debounce]="0"
					/>
					<tweakpane-number label="Wave Size" [(value)]="waveSize" [params]="waveSizeParams" [debounce]="0" />
					<tweakpane-number
						label="Amplitude"
						[(value)]="amplitude"
						[params]="amplitudeParams"
						[debounce]="0"
					/>
				}
				@for (rev of [autoPulseRev()]; track rev) {
					<tweakpane-checkbox
						label="Auto Pulse"
						[(value)]="autoPulse"
						[disabled]="reducedMotion()"
						[debounce]="0"
					/>
				}
				<tweakpane-number label="Bloom Intensity" [(value)]="bloomIntensity" [params]="bloomIntensityParams" />
				<tweakpane-button title="Fire Pulse" label="Pulse" (click)="firePulse()" />
			</tweakpane-folder>
		</tweakpane-pane>

		<div
			class="pointer-events-none absolute bottom-44 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 lg:bottom-5"
		>
			<div class="pointer-events-auto flex items-center gap-2">
				<button
					type="button"
					class="min-h-11 rounded-full border border-sky-400/40 bg-[#0c1018]/85 px-4 py-2 text-sm font-medium text-sky-100 backdrop-blur-md transition hover:border-sky-300 hover:bg-sky-950/70 focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c1018] focus-visible:outline-none"
					(click)="firePulse()"
				>
					Fire Pulse (Space)
				</button>
				<button
					type="button"
					class="min-h-11 rounded-full border px-4 py-2 text-sm font-medium backdrop-blur-md transition focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c1018] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
					[class]="
						autoPulseActive()
							? 'border-cyan-400/50 bg-cyan-950/75 text-cyan-100 hover:bg-cyan-900/75'
							: 'border-white/15 bg-[#0c1018]/80 text-slate-300 hover:border-white/30 hover:text-white'
					"
					[attr.aria-pressed]="autoPulseActive()"
					[disabled]="reducedMotion()"
					(click)="toggleAutoPulse()"
				>
					Auto Pulse: {{ autoPulseActive() ? 'On' : 'Off' }}
				</button>
			</div>
			<p class="text-center text-xs text-slate-400">Click any monolith or press Space to launch shockwave</p>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'postprocessing-shockwave',
		'(window:keydown)': 'onKeyDown($event)',
	},
	imports: [
		NgtCanvas,
		SceneGraph,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneList,
		TweakpaneNumber,
		TweakpaneCheckbox,
		TweakpaneButton,
	],
})
export default class PostprocessingShockwave {
	protected readonly camera = { position: [0, 7.5, 13.5] as [number, number, number], fov: 46 };
	protected readonly paneExpanded = typeof window === 'undefined' ? true : window.innerWidth >= 640;
	protected readonly presetOptions = PRESET_LIST_OPTIONS;

	protected readonly reducedMotion = injectReducedMotion();
	protected readonly presetId = signal(DEFAULT_PRESET.id);
	protected readonly speed = signal(DEFAULT_PRESET.options.speed);
	protected readonly maxRadius = signal(DEFAULT_PRESET.options.maxRadius);
	protected readonly waveSize = signal(DEFAULT_PRESET.options.waveSize);
	protected readonly amplitude = signal(DEFAULT_PRESET.options.amplitude);
	protected readonly bloomIntensity = signal(1.1);
	protected readonly autoPulse = signal(!this.reducedMotion());
	protected readonly pulseTrigger = signal<ShockWavePulseTrigger | null>(null);
	protected readonly presetRev = signal(0);
	protected readonly autoPulseRev = signal(0);

	protected readonly speedParams = { min: 0.2, max: 4, step: 0.05 };
	protected readonly maxRadiusParams = { min: 0.2, max: 3, step: 0.05 };
	protected readonly waveSizeParams = { min: 0.02, max: 0.8, step: 0.01 };
	protected readonly amplitudeParams = { min: 0.005, max: 0.25, step: 0.005 };
	protected readonly bloomIntensityParams = { min: 0, max: 3, step: 0.05 };

	protected readonly autoPulseActive = computed(() => this.autoPulse() && !this.reducedMotion());

	protected readonly shockWaveOptions = computed<Omit<ShockWaveEffectOptions, 'blendFunction'>>(() => ({
		speed: this.speed(),
		maxRadius: this.maxRadius(),
		waveSize: this.waveSize(),
		amplitude: this.amplitude(),
	}));

	constructor() {
		// keep disabled Tweakpane Auto Pulse checkbox synchronized when reduced motion activates at runtime
		effect(() => {
			if (this.reducedMotion() && untracked(this.autoPulse)) {
				this.autoPulse.set(false);
				this.autoPulseRev.update((rev) => rev + 1);
			}
		});
	}

	protected onPresetChange(id: string) {
		const preset = SHOCKWAVE_PRESETS.find((item) => item.id === id);
		if (!preset) return;

		this.presetId.set(preset.id);
		this.speed.set(preset.options.speed);
		this.maxRadius.set(preset.options.maxRadius);
		this.waveSize.set(preset.options.waveSize);
		this.amplitude.set(preset.options.amplitude);
		this.presetRev.update((rev) => rev + 1);
		this.firePulse();
	}

	protected toggleAutoPulse() {
		if (this.reducedMotion()) return;
		this.autoPulse.update((value) => !value);
		this.autoPulseRev.update((rev) => rev + 1);
	}

	protected firePulse(origin: [number, number, number] = [0, 0.4, 0]) {
		this.pulseTrigger.update((current) => ({
			seq: (current?.seq ?? 0) + 1,
			origin,
		}));
	}

	protected onKeyDown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (isEditableKeyboardTarget(event.target)) return;
		if (event.code === 'Space' || event.key === ' ') {
			event.preventDefault();
			this.firePulse();
		}
	}
}
