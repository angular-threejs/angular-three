import { ChangeDetectionStrategy, Component, computed, effect, signal, untracked } from '@angular/core';
import { type NgtpLinocutOptions } from 'angular-three-postprocessing';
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
import { type LinocutFocusRequest, LinocutScene } from './scene';

interface LinocutPresetConfig {
	readonly scale: number;
	readonly noiseScale: number;
	readonly rotation: number;
	readonly center: readonly [number, number];
}

const DEFAULT_SUN_ANGLE = 0.65;

const LINOCUT_PRESETS: readonly ShowcasePreset<LinocutPresetConfig>[] = [
	{
		id: 'fine-engraving',
		label: 'Fine Engraving',
		options: { scale: 0.86, noiseScale: 0.04, rotation: 0.18, center: [0.5, 0.52] },
	},
	{
		id: 'bold-woodcut',
		label: 'Bold Woodcut',
		options: { scale: 0.42, noiseScale: 0.14, rotation: -0.35, center: [0.5, 0.5] },
	},
	{
		id: 'turbulent-swirl',
		label: 'Turbulent Swirl',
		options: { scale: 0.68, noiseScale: 0.24, rotation: 0.92, center: [0.46, 0.48] },
	},
	{
		id: 'radial-sunburst',
		label: 'Radial Sunburst',
		options: { scale: 0.56, noiseScale: 0.02, rotation: 1.57, center: [0.7, 0.8] },
	},
];

const DEFAULT_PRESET = LINOCUT_PRESETS[0];

@Component({
	template: `
		<ngt-canvas shadows [dpr]="[1, 2]" [frameloop]="frameloop()" [camera]="camera">
			<app-linocut-scene
				*canvasContent
				[enabled]="enabled()"
				[options]="linocutOptions()"
				[sunAngle]="sunAngle()"
				[autoRotate]="autoRotate()"
				[focusRequest]="focusRequest()"
				(centerPicked)="onCenterPicked($event)"
				(focusMissed)="onFocusMissed($event)"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="paneExpanded" width="268px">
			<tweakpane-folder title="Linocut Relief" [expanded]="true">
				@for (rev of [enabledRev()]; track rev) {
					<tweakpane-checkbox label="Enabled" [(value)]="enabled" [debounce]="0" />
				}
				@for (rev of [presetRev()]; track rev) {
					<tweakpane-list
						label="Preset"
						[value]="presetId()"
						(valueChange)="onPresetChange($event)"
						[options]="presetOptions"
						[debounce]="0"
					/>
					<tweakpane-number label="Scale" [(value)]="scale" [params]="scaleParams" [debounce]="0" />
					<tweakpane-number
						label="Noise Scale"
						[(value)]="noiseScale"
						[params]="noiseScaleParams"
						[debounce]="0"
					/>
					<tweakpane-number label="Rotation" [(value)]="rotation" [params]="rotationParams" [debounce]="0" />
				}
				@for (rev of [centerRev()]; track rev) {
					<tweakpane-number label="Center X" [(value)]="centerX" [params]="unitParams" [debounce]="0" />
					<tweakpane-number label="Center Y" [(value)]="centerY" [params]="unitParams" [debounce]="0" />
				}
				@for (rev of [sunRev()]; track rev) {
					<tweakpane-number label="Sun Angle" [(value)]="sunAngle" [params]="sunAngleParams" [debounce]="0" />
				}
				@for (rev of [turntableRev()]; track rev) {
					<tweakpane-checkbox label="Turntable" [(value)]="autoRotate" [debounce]="0" />
				}
				<tweakpane-button title="Focus Sun" label="Vortex" (click)="focusOn('sun')" />
				<tweakpane-button title="Focus Lantern" label="Vortex" (click)="focusOn('lantern')" />
			</tweakpane-folder>
		</tweakpane-pane>

		<div
			class="pointer-events-none absolute bottom-44 left-1/2 z-10 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2 lg:bottom-4"
		>
			<div
				role="toolbar"
				aria-label="Linocut quick actions"
				class="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-white/15 bg-neutral-950/85 p-1.5 shadow-lg backdrop-blur-md"
			>
				<button
					type="button"
					[attr.aria-pressed]="!enabled()"
					(click)="toggleEnabled()"
					class="min-h-11 cursor-pointer rounded-xl px-3.5 text-xs font-medium tracking-wide text-neutral-100 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 focus-visible:outline-none"
					[class.bg-white/15]="!enabled()"
				>
					{{ enabled() ? 'Show Original (O)' : 'Show Linocut (O)' }}
				</button>
				<button
					type="button"
					(click)="focusOn('sun')"
					class="min-h-11 cursor-pointer rounded-xl px-3.5 text-xs font-medium tracking-wide text-neutral-100 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 focus-visible:outline-none"
				>
					Focus Sun
				</button>
				<button
					type="button"
					(click)="focusOn('lantern')"
					class="min-h-11 cursor-pointer rounded-xl px-3.5 text-xs font-medium tracking-wide text-neutral-100 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 focus-visible:outline-none"
				>
					Focus Lantern
				</button>
				<button
					type="button"
					(click)="resetAll()"
					class="min-h-11 cursor-pointer rounded-xl px-3.5 text-xs font-medium tracking-wide text-neutral-100 transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white/85 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 focus-visible:outline-none"
				>
					Reset (R)
				</button>
			</div>

			<p
				class="rounded-full border border-white/10 bg-neutral-950/75 px-3.5 py-1 text-center text-xs text-neutral-200 backdrop-blur-md"
			>
				{{ statusNote() ?? 'Click anywhere to move carving vortex · Drag Sun Angle for raking shadows' }}
			</p>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'postprocessing-linocut relative block h-full w-full',
		'(window:keydown)': 'onKeydown($event)',
	},
	imports: [
		NgtCanvas,
		LinocutScene,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneList,
		TweakpaneCheckbox,
		TweakpaneNumber,
		TweakpaneButton,
	],
})
export default class PostprocessingLinocut {
	protected readonly camera = { position: [1.8, 4.9, 14.4] as [number, number, number], fov: 40 };
	protected readonly paneExpanded = typeof window === 'undefined' ? true : window.innerWidth >= 640;

	private readonly reducedMotion = injectReducedMotion();
	private focusSeq = 0;

	protected readonly enabled = signal(true);
	protected readonly presetId = signal(DEFAULT_PRESET.id);
	protected readonly scale = signal(DEFAULT_PRESET.options.scale);
	protected readonly noiseScale = signal(DEFAULT_PRESET.options.noiseScale);
	protected readonly rotation = signal(DEFAULT_PRESET.options.rotation);
	protected readonly centerX = signal(DEFAULT_PRESET.options.center[0]);
	protected readonly centerY = signal(DEFAULT_PRESET.options.center[1]);
	protected readonly sunAngle = signal(DEFAULT_SUN_ANGLE);
	protected readonly autoRotate = signal(!this.reducedMotion());
	protected readonly focusRequest = signal<LinocutFocusRequest | null>(null);
	protected readonly enabledRev = signal(0);
	protected readonly presetRev = signal(0);
	protected readonly centerRev = signal(0);
	protected readonly sunRev = signal(0);
	protected readonly turntableRev = signal(0);
	protected readonly statusNote = signal<string | null>(null);

	protected readonly frameloop = computed<'always' | 'demand'>(() => (this.autoRotate() ? 'always' : 'demand'));

	protected readonly linocutOptions = computed<NgtpLinocutOptions>(() => ({
		scale: this.scale(),
		noiseScale: this.noiseScale(),
		rotation: this.rotation(),
		center: [this.centerX(), this.centerY()],
	}));

	protected readonly presetOptions: Record<string, string> = Object.fromEntries(
		LINOCUT_PRESETS.map((preset) => [preset.label, preset.id]),
	);

	protected readonly scaleParams = { min: 0.1, max: 1, step: 0.01 };
	protected readonly noiseScaleParams = { min: 0, max: 1, step: 0.01 };
	protected readonly rotationParams = { min: -Math.PI, max: Math.PI, step: 0.02 };
	protected readonly unitParams = { min: 0, max: 1, step: 0.01 };
	protected readonly sunAngleParams = { min: -1.3, max: 1.3, step: 0.02 };

	constructor() {
		// honor runtime reduced-motion preference changes
		effect(() => {
			if (this.reducedMotion() && untracked(this.autoRotate)) {
				this.autoRotate.set(false);
				this.turntableRev.update((rev) => rev + 1);
			}
		});
	}

	protected onPresetChange(id: string) {
		const preset = LINOCUT_PRESETS.find((item) => item.id === id);
		if (!preset) return;
		this.presetId.set(preset.id);
		this.scale.set(preset.options.scale);
		this.noiseScale.set(preset.options.noiseScale);
		this.rotation.set(preset.options.rotation);
		this.centerX.set(preset.options.center[0]);
		this.centerY.set(preset.options.center[1]);
		this.presetRev.update((rev) => rev + 1);
		this.centerRev.update((rev) => rev + 1);
	}

	protected onCenterPicked([x, y]: [number, number]) {
		this.statusNote.set(null);
		this.centerX.set(x);
		this.centerY.set(y);
		this.centerRev.update((rev) => rev + 1);
	}

	protected onFocusMissed(target: 'sun' | 'lantern') {
		this.statusNote.set(
			`${target === 'sun' ? 'Sun' : 'Lantern'} is outside the current camera frame — orbit back to focus`,
		);
	}

	protected focusOn(target: 'sun' | 'lantern') {
		this.statusNote.set(null);
		this.focusRequest.set({ target, seq: ++this.focusSeq });
	}

	protected toggleEnabled() {
		this.enabled.update((value) => !value);
		this.enabledRev.update((rev) => rev + 1);
	}

	protected resetAll() {
		this.enabled.set(true);
		this.presetId.set(DEFAULT_PRESET.id);
		this.scale.set(DEFAULT_PRESET.options.scale);
		this.noiseScale.set(DEFAULT_PRESET.options.noiseScale);
		this.rotation.set(DEFAULT_PRESET.options.rotation);
		this.centerX.set(DEFAULT_PRESET.options.center[0]);
		this.centerY.set(DEFAULT_PRESET.options.center[1]);
		this.sunAngle.set(DEFAULT_SUN_ANGLE);
		this.statusNote.set(null);
		this.enabledRev.update((rev) => rev + 1);
		this.presetRev.update((rev) => rev + 1);
		this.centerRev.update((rev) => rev + 1);
		this.sunRev.update((rev) => rev + 1);
	}

	protected onKeydown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
		if (isEditableKeyboardTarget(event.target)) return;

		const key = event.key.toLowerCase();
		if (key === 'o') {
			event.preventDefault();
			this.toggleEnabled();
		} else if (key === 'r') {
			event.preventDefault();
			this.resetAll();
		}
	}
}
