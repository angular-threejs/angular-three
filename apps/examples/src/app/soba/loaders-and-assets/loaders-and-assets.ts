import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { exportGLTF } from 'angular-three-soba/loaders';
import { NgtCanvas } from 'angular-three/dom';
import * as THREE from 'three';
import { SceneGraph } from './scene';

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

@Component({
	template: `
		<ngt-canvas [camera]="{ position: [0, 1.05, 7.2], fov: 45 }" [dpr]="[1, 2]">
			<app-loaders-and-assets-scene-graph
				*canvasContent
				[svgDepth]="svgDepth()"
				[skipFills]="skipFills()"
				[skipStrokes]="skipStrokes()"
				[roughness]="roughness()"
				[envIntensity]="envIntensity()"
				[videoPaused]="videoPaused()"
				(exportTargetChange)="exportTarget.set($event)"
			/>
		</ngt-canvas>

		<aside class="hud" aria-label="Soba Loaders and Assets controls">
			<header class="row head">
				<span>Soba Loaders &amp; Assets</span>
			</header>

			<div class="row">
				<span class="lbl">SVG Emblem</span>
				<div class="ctl">
					<button type="button" class="btn" [class.on]="svgDepth() === 'offset'" (click)="toggleSvgDepth()">
						{{ svgDepth() }}
					</button>
					<button
						type="button"
						class="btn"
						[class.on]="!skipFills()"
						(click)="skipFills.set(!skipFills())"
					>
						Fills
					</button>
					<button
						type="button"
						class="btn"
						[class.on]="!skipStrokes()"
						(click)="skipStrokes.set(!skipStrokes())"
					>
						Strokes
					</button>
				</div>
			</div>

			<div class="row">
				<span class="lbl">CubeTexture</span>
				<div class="ctl">
					<label class="rng">
						<span>Rough</span>
						<input
							type="range"
							min="0"
							max="0.5"
							step="0.02"
							[value]="roughness()"
							(input)="onRoughnessInput($event)"
						/>
						<code class="mono">{{ roughness().toFixed(2) }}</code>
					</label>
					<label class="rng">
						<span>Env</span>
						<input
							type="range"
							min="0.4"
							max="2.2"
							step="0.05"
							[value]="envIntensity()"
							(input)="onEnvIntensityInput($event)"
						/>
						<code class="mono">{{ envIntensity().toFixed(2) }}</code>
					</label>
				</div>
			</div>

			<div class="row">
				<span class="lbl">VideoTexture</span>
				<div class="ctl">
					<button
						type="button"
						class="btn"
						[class.on]="!videoPaused()"
						(click)="videoPaused.set(!videoPaused())"
					>
						{{ videoPaused() ? 'Stream Paused' : 'Stream Live' }}
					</button>
				</div>
			</div>

			<div class="row">
				<span class="lbl">exportGLTF</span>
				<div class="ctl">
					<button
						type="button"
						class="btn"
						[class.on]="exportBinary()"
						(click)="exportBinary.set(true)"
					>
						.glb
					</button>
					<button
						type="button"
						class="btn"
						[class.on]="!exportBinary()"
						(click)="exportBinary.set(false)"
					>
						.gltf
					</button>
					<button
						type="button"
						class="btn pri"
						[disabled]="exporting() || !exportTarget()"
						(click)="onExport()"
					>
						{{ exporting() ? 'Exporting...' : 'Export' }}
					</button>
				</div>
			</div>

			@if (exportSummary(); as info) {
				<div class="row card">
					<div class="meta">
						<span class="name mono">{{ info.name }}</span>
						<span class="sub mono">{{ info.type }} · {{ info.sizeLabel }}</span>
					</div>
					<button type="button" class="btn on" (click)="onDownload()">Download</button>
				</div>
			}

			@if (exportError(); as errorMessage) {
				<div class="err">{{ errorMessage }}</div>
			}
		</aside>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'loaders-and-assets-soba' },
	styles: `
		:host {
			position: relative;
			display: block;
			height: 100%;
			width: 100%;
			background: #050814;
		}
		.hud {
			position: absolute;
			top: 16px;
			left: 16px;
			z-index: 10;
			display: flex;
			flex-direction: column;
			gap: 8px;
			min-width: 312px;
			max-width: min(392px, calc(100vw - 32px));
			padding: 12px 14px;
			border-radius: 14px;
			border: 1px solid #94a3b838;
			background: #070b18c2;
			backdrop-filter: blur(12px);
			color: #e2e8f0;
			font: 12px/1.2 system-ui, sans-serif;
			box-shadow: 0 12px 32px #0000006b;
			user-select: none;
		}
		.row {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
		}
		.head {
			padding-bottom: 6px;
			border-bottom: 1px solid #94a3b829;
			font-weight: 600;
			color: #f8fafc;
		}
		.mono {
			font-family: ui-monospace, monospace;
		}
		.lbl {
			color: #94a3b8;
			font-size: 11px;
			white-space: nowrap;
		}
		.ctl {
			display: flex;
			align-items: center;
			justify-content: flex-end;
			flex-wrap: wrap;
			gap: 6px;
		}
		.btn {
			display: inline-flex;
			align-items: center;
			height: 24px;
			padding: 0 9px;
			border-radius: 7px;
			border: 1px solid #94a3b847;
			background: #1e293bb8;
			color: #e2e8f0;
			font-size: 11px;
			font-weight: 500;
			cursor: pointer;
		}
		.btn:hover:not(:disabled) {
			background: #334155d9;
		}
		.btn:disabled {
			opacity: 0.5;
			cursor: not-allowed;
		}
		.btn.on {
			border-color: #22d3eeb8;
			background: #0e749073;
			color: #cffafe;
		}
		.btn.pri {
			border-color: #6366f1bf;
			background: #4f46e57a;
			color: #eef2ff;
		}
		.rng {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			font-size: 11px;
			color: #cbd5e1;
		}
		.rng input {
			width: 60px;
			accent-color: #22d3ee;
		}
		.rng code {
			color: #67e8f9;
			min-width: 30px;
			text-align: right;
		}
		.card {
			padding: 8px 10px;
			border-radius: 9px;
			border: 1px solid #22d3ee47;
			background: #0f172ad9;
		}
		.meta {
			display: flex;
			flex-direction: column;
			gap: 3px;
			min-width: 0;
		}
		.name {
			color: #f8fafc;
			font-size: 11px;
			font-weight: 600;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.sub {
			color: #94a3b8;
			font-size: 10px;
		}
		.err {
			padding: 6px 8px;
			border-radius: 7px;
			background: #88133759;
			color: #fecdd3;
			font-size: 11px;
		}
	`,
	imports: [NgtCanvas, SceneGraph],
})
export default class LoadersAndAssets {
	protected svgDepth = signal<'renderOrder' | 'offset'>('renderOrder');
	protected skipFills = signal(false);
	protected skipStrokes = signal(false);
	protected roughness = signal(0.08);
	protected envIntensity = signal(1.35);
	protected videoPaused = signal(false);

	protected exportTarget = signal<THREE.Group | null>(null);
	protected exportBinary = signal(true);
	protected exporting = signal(false);
	protected exportedFile = signal<File | null>(null);
	protected exportError = signal<string | null>(null);

	protected exportSummary = computed(() => {
		const file = this.exportedFile();
		if (!file) return null;
		return {
			name: file.name,
			type: file.type,
			sizeLabel: formatBytes(file.size),
		};
	});

	private activeDownloadUrl: string | null = null;

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			if (this.activeDownloadUrl) {
				URL.revokeObjectURL(this.activeDownloadUrl);
				this.activeDownloadUrl = null;
			}
		});
	}

	protected toggleSvgDepth() {
		this.svgDepth.set(this.svgDepth() === 'renderOrder' ? 'offset' : 'renderOrder');
	}

	protected onRoughnessInput(event: Event) {
		this.roughness.set(Number((event.target as HTMLInputElement).value));
	}

	protected onEnvIntensityInput(event: Event) {
		this.envIntensity.set(Number((event.target as HTMLInputElement).value));
	}

	protected async onExport() {
		const target = this.exportTarget();
		if (!target || this.exporting()) return;

		this.exporting.set(true);
		this.exportError.set(null);

		try {
			const file = await exportGLTF(target, {
				name: 'soba-loaders-stage',
				binary: this.exportBinary(),
			});
			this.exportedFile.set(file);
		} catch (error) {
			this.exportError.set(error instanceof Error ? error.message : 'Failed to export scene.');
		} finally {
			this.exporting.set(false);
		}
	}

	protected onDownload() {
		const file = this.exportedFile();
		if (!file || typeof document === 'undefined') return;

		if (this.activeDownloadUrl) {
			URL.revokeObjectURL(this.activeDownloadUrl);
		}

		const url = URL.createObjectURL(file);
		this.activeDownloadUrl = url;

		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = file.name;
		anchor.click();
	}
}
