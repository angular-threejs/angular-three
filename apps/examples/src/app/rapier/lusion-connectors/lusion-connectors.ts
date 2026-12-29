import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import {
	TweakpaneButton,
	TweakpaneCheckbox,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import { NgtCanvas } from 'angular-three/dom';
import { ACCENT_PALETTE } from './connector-geometry';
import { LusionConnectorsScene } from './scene';

const IGNORED_KEYBOARD_SELECTOR = 'button, input, select, textarea, a[href], [contenteditable], .tp-dfwv';

function isIgnoredKeyboardTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	return target.closest(IGNORED_KEYBOARD_SELECTOR) !== null;
}

@Component({
	template: `
		<ngt-canvas shadows [dpr]="[1, 1.5]" [gl]="gl" [camera]="camera">
			<app-lusion-connectors-scene
				*canvasContent
				[accentColor]="accentColor()"
				[attraction]="attraction()"
				[paused]="paused()"
				[n8aoEnabled]="n8aoEnabled()"
				[aoIntensity]="aoIntensity()"
				[aoRadius]="aoRadius()"
				[glassThickness]="glassThickness()"
				[glassRoughness]="glassRoughness()"
				[chromaticAberration]="chromaticAberration()"
				[pointerOffset]="pointerOffset()"
				[joltSeq]="joltSeq()"
				[resetSeq]="resetSeq()"
				(accentCycle)="onCycleAccent()"
			/>
		</ngt-canvas>

		<tweakpane-pane left="8px" right="auto" [expanded]="paneExpanded" width="268px">
			<tweakpane-folder title="Lusion Connectors" [expanded]="true">
				@for (rev of [accentRev()]; track rev) {
					<tweakpane-list [(value)]="accentColor" label="Accent" [options]="accentOptions" [debounce]="0" />
				}
				@for (rev of [pausedRev()]; track rev) {
					<tweakpane-checkbox [(value)]="paused" label="Paused" [debounce]="0" />
				}
				<tweakpane-number [(value)]="attraction" label="Attraction" [params]="attractionParams" />

				<tweakpane-folder title="Ambient Occlusion" [expanded]="true">
					<tweakpane-checkbox [(value)]="n8aoEnabled" label="N8AO Enabled" />
					<tweakpane-number [(value)]="aoIntensity" label="AO Intensity" [params]="aoIntensityParams" />
					<tweakpane-number [(value)]="aoRadius" label="AO Radius" [params]="aoRadiusParams" />
				</tweakpane-folder>

				<tweakpane-folder title="Glass Connectors" [expanded]="true">
					<tweakpane-number
						[(value)]="glassThickness"
						label="Glass Thickness"
						[params]="glassThicknessParams"
					/>
					<tweakpane-number
						[(value)]="glassRoughness"
						label="Glass Roughness"
						[params]="glassRoughnessParams"
					/>
					<tweakpane-number
						[(value)]="chromaticAberration"
						label="Chromatic Aberration"
						[params]="chromaticAberrationParams"
					/>
				</tweakpane-folder>

				<tweakpane-button title="Cycle Accent" label="Palette" (click)="onCycleAccent()" />
				<tweakpane-button title="Reset" label="Simulation" (click)="onReset()" />
			</tweakpane-folder>
		</tweakpane-pane>

		<div
			class="pointer-events-none fixed inset-x-0 bottom-52 z-20 flex flex-col items-center gap-2 px-4 lg:bottom-6"
			aria-label="Lusion Connectors controls"
		>
			<div
				class="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-slate-950/75 px-3 py-1.5 text-sm text-white shadow-lg backdrop-blur-md"
			>
				<button
					type="button"
					class="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-4 py-2 font-medium text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
					(click)="onCycleAccent()"
				>
					<span
						class="inline-block h-3 w-3 rounded-full border border-white/40"
						[style.background-color]="accentColor()"
						aria-hidden="true"
					></span>
					Cycle Accent (Space)
				</button>

				<button
					type="button"
					class="inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2 font-medium text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
					[attr.aria-pressed]="paused()"
					(click)="onTogglePaused()"
				>
					{{ paused() ? 'Resume' : 'Pause' }}
				</button>

				<button
					type="button"
					class="inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 py-2 font-medium text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
					(click)="onReset()"
				>
					Reset (R)
				</button>
			</div>

			<p class="rounded-full bg-slate-950/60 px-3 py-1 text-xs text-slate-200 backdrop-blur-sm">
				Click or Space: accent · Arrows: nudge · R: reset
			</p>
		</div>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: {
		class: 'rapier-lusion-connectors',
		'(window:keydown)': 'onKeyDown($event)',
	},
	imports: [
		NgtCanvas,
		LusionConnectorsScene,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneButton,
		TweakpaneCheckbox,
		TweakpaneList,
		TweakpaneNumber,
	],
})
export default class LusionConnectors {
	protected readonly gl = { antialias: false };
	protected readonly paneExpanded = typeof window === 'undefined' ? true : window.innerWidth >= 640;
	protected readonly camera = {
		position: [0, 0, 24] as [number, number, number],
		fov: 26,
		near: 1,
		far: 70,
	};

	protected readonly accentColor = signal<string>(ACCENT_PALETTE[0]);
	protected readonly attraction = signal(0.2);
	protected readonly paused = signal(false);
	protected readonly n8aoEnabled = signal(true);
	protected readonly aoIntensity = signal(4);
	protected readonly aoRadius = signal(1.6);
	protected readonly glassThickness = signal(0.2);
	protected readonly glassRoughness = signal(0.08);
	protected readonly chromaticAberration = signal(0.1);
	protected readonly pointerOffset = signal<[number, number]>([0, 0]);
	protected readonly joltSeq = signal(0);
	protected readonly resetSeq = signal(0);
	protected readonly accentRev = signal(0);
	protected readonly pausedRev = signal(0);

	protected readonly accentOptions: Record<string, string> = {
		Cobalt: ACCENT_PALETTE[0],
		Mint: ACCENT_PALETTE[1],
		Crimson: ACCENT_PALETTE[2],
		Amber: ACCENT_PALETTE[3],
	};

	protected readonly attractionParams = { min: 0.05, max: 0.8, step: 0.05 };
	protected readonly aoIntensityParams = { min: 0, max: 10, step: 0.2 };
	protected readonly aoRadiusParams = { min: 0.2, max: 5, step: 0.1 };
	protected readonly glassThicknessParams = { min: 0, max: 1.5, step: 0.05 };
	protected readonly glassRoughnessParams = { min: 0, max: 0.6, step: 0.01 };
	protected readonly chromaticAberrationParams = { min: 0, max: 0.5, step: 0.01 };

	constructor() {
		const destroyRef = inject(DestroyRef);
		if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
			const query = window.matchMedia('(prefers-reduced-motion: reduce)');
			if (query.matches) {
				this.paused.set(true);
			}
			const onChange = (event: MediaQueryListEvent) => {
				if (event.matches) {
					this.paused.set(true);
					this.pausedRev.update((rev) => rev + 1);
				}
			};
			query.addEventListener('change', onChange);
			destroyRef.onDestroy(() => query.removeEventListener('change', onChange));
		}
	}

	protected onCycleAccent() {
		const currentIndex = ACCENT_PALETTE.indexOf(this.accentColor() as (typeof ACCENT_PALETTE)[number]);
		const nextIndex = (currentIndex + 1) % ACCENT_PALETTE.length;
		this.accentColor.set(ACCENT_PALETTE[nextIndex]);
		this.joltSeq.update((seq) => seq + 1);
		this.accentRev.update((rev) => rev + 1);
	}

	protected onTogglePaused() {
		this.paused.update((value) => !value);
		this.pausedRev.update((rev) => rev + 1);
	}

	protected onReset() {
		this.pointerOffset.set([0, 0]);
		this.resetSeq.update((seq) => seq + 1);
	}

	protected onKeyDown(event: KeyboardEvent) {
		if (event.metaKey || event.ctrlKey || event.altKey) return;
		if (isIgnoredKeyboardTarget(event.target)) return;

		if (event.code === 'Space') {
			event.preventDefault();
			this.onCycleAccent();
			return;
		}

		if (event.key === 'r' || event.key === 'R') {
			event.preventDefault();
			this.onReset();
			return;
		}

		const step = 0.45;
		switch (event.key) {
			case 'ArrowLeft':
				event.preventDefault();
				this.pointerOffset.update(([x, y]) => [Math.max(-4, Number((x - step).toFixed(2))), y]);
				break;
			case 'ArrowRight':
				event.preventDefault();
				this.pointerOffset.update(([x, y]) => [Math.min(4, Number((x + step).toFixed(2))), y]);
				break;
			case 'ArrowUp':
				event.preventDefault();
				this.pointerOffset.update(([x, y]) => [x, Math.min(3, Number((y + step).toFixed(2)))]);
				break;
			case 'ArrowDown':
				event.preventDefault();
				this.pointerOffset.update(([x, y]) => [x, Math.max(-3, Number((y - step).toFixed(2)))]);
				break;
		}
	}
}
