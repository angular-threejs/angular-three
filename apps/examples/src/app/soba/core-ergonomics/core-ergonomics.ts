import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { NgtCanvas } from 'angular-three/dom';
import { CoreErgonomicsPerfSnapshot, SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas [camera]="{ position: [0, 0.85, 7.6], fov: 46 }" [dpr]="[1, 2]">
			<app-core-ergonomics-scene-graph
				*canvasContent
				[snap]="snap()"
				[global]="global()"
				[resizeInto]="resizeInto()"
				[resizeCenter]="resizeCenter()"
				[imageRadius]="imageRadius()"
				[imageGrayscale]="imageGrayscale()"
				[imageZoom]="imageZoom()"
				[hudEnabled]="hudEnabled()"
				(perfChange)="onPerfChange($event)"
			/>
		</ngt-canvas>

		<aside class="hud" aria-label="Soba Core Ergonomics controls">
			<header class="hud-header">
				<span class="hud-title">Soba Core Ergonomics</span>
				<span class="hud-pill">Wave 2</span>
			</header>

			<div class="hud-section">
				<span class="hud-label">Presentation</span>
				<div class="hud-controls">
					<button type="button" class="hud-btn" [class.active]="snap()" (click)="snap.set(!snap())">
						Snap: {{ snap() ? 'On' : 'Off' }}
					</button>
					<button type="button" class="hud-btn" [class.active]="global()" (click)="global.set(!global())">
						{{ global() ? 'Global' : 'Local' }}
					</button>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Resize</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="resizeCenter()"
						(click)="resizeCenter.set(!resizeCenter())"
					>
						{{ resizeCenter() ? 'Centered' : 'Raw' }}
					</button>
					<label class="hud-slider">
						<span>Into</span>
						<input
							type="range"
							min="1.2"
							max="2.6"
							step="0.1"
							[value]="resizeInto()"
							(input)="onResizeIntoInput($event)"
						/>
						<code>{{ resizeInto().toFixed(1) }}</code>
					</label>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Image</span>
				<div class="hud-controls">
					<label class="hud-slider">
						<span>Rad</span>
						<input
							type="range"
							min="0"
							max="0.45"
							step="0.02"
							[value]="imageRadius()"
							(input)="onImageRadiusInput($event)"
						/>
						<code>{{ imageRadius().toFixed(2) }}</code>
					</label>
					<label class="hud-slider">
						<span>Gray</span>
						<input
							type="range"
							min="0"
							max="1"
							step="0.05"
							[value]="imageGrayscale()"
							(input)="onImageGrayscaleInput($event)"
						/>
						<code>{{ imageGrayscale().toFixed(2) }}</code>
					</label>
					<label class="hud-slider">
						<span>Zoom</span>
						<input
							type="range"
							min="1"
							max="2.2"
							step="0.05"
							[value]="imageZoom()"
							(input)="onImageZoomInput($event)"
						/>
						<code>{{ imageZoom().toFixed(2) }}</code>
					</label>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">HUD Overlay</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="hudEnabled()"
						(click)="hudEnabled.set(!hudEnabled())"
					>
						{{ hudEnabled() ? 'Compass On' : 'Hidden' }}
					</button>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Perf Monitor</span>
				<div class="hud-controls">
					<span class="hud-badge">{{ perfFps() || '--' }} FPS</span>
					<span class="hud-badge" [class.hot]="perfFactor() < 0.7">
						F {{ perfFactor().toFixed(2) }} · D{{ perfDetail() }}
					</span>
				</div>
			</div>
		</aside>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'core-ergonomics-soba' },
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
			min-width: 296px;
			max-width: min(370px, calc(100vw - 32px));
			padding: 12px 14px;
			border-radius: 14px;
			border: 1px solid rgba(148, 163, 184, 0.22);
			background: rgba(7, 11, 24, 0.74);
			backdrop-filter: blur(12px);
			color: #e2e8f0;
			font:
				12px/1.2 system-ui,
				sans-serif;
			box-shadow: 0 12px 32px rgba(0, 0, 0, 0.42);
			user-select: none;
		}
		.hud-header,
		.hud-section {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 10px;
		}
		.hud-header {
			padding-bottom: 6px;
			border-bottom: 1px solid rgba(148, 163, 184, 0.16);
		}
		.hud-title {
			font-weight: 600;
			color: #f8fafc;
		}
		.hud-pill,
		.hud-badge,
		.hud-slider code {
			font-family: ui-monospace, monospace;
		}
		.hud-pill {
			padding: 2px 7px;
			border-radius: 999px;
			background: rgba(34, 211, 238, 0.14);
			border: 1px solid rgba(34, 211, 238, 0.32);
			color: #67e8f9;
			font-size: 10px;
		}
		.hud-section {
			min-height: 26px;
		}
		.hud-label {
			color: #94a3b8;
			font-size: 11px;
			white-space: nowrap;
		}
		.hud-controls {
			display: flex;
			align-items: center;
			justify-content: flex-end;
			flex-wrap: wrap;
			gap: 6px;
		}
		.hud-btn,
		.hud-badge {
			display: inline-flex;
			align-items: center;
			height: 24px;
			border-radius: 7px;
			font-size: 11px;
			transition: 140ms ease;
		}
		.hud-btn {
			gap: 5px;
			padding: 0 9px;
			border: 1px solid rgba(148, 163, 184, 0.28);
			background: rgba(30, 41, 59, 0.72);
			color: #e2e8f0;
			font-weight: 500;
			cursor: pointer;
		}
		.hud-btn:hover {
			border-color: rgba(125, 211, 252, 0.6);
			background: rgba(51, 65, 85, 0.85);
		}
		.hud-btn.active {
			border-color: rgba(34, 211, 238, 0.72);
			background: rgba(14, 116, 144, 0.45);
			color: #cffafe;
		}
		.hud-slider {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			font-size: 11px;
			color: #cbd5e1;
		}
		.hud-slider input {
			width: 64px;
			accent-color: #22d3ee;
			cursor: pointer;
		}
		.hud-slider code {
			color: #67e8f9;
			min-width: 30px;
			text-align: right;
		}
		.hud-badge {
			padding: 0 8px;
			border: 1px solid rgba(148, 163, 184, 0.24);
			background: rgba(15, 23, 42, 0.85);
			color: #f8fafc;
		}
		.hud-badge.hot {
			border-color: rgba(251, 191, 36, 0.8);
			background: rgba(180, 83, 9, 0.32);
			color: #fde68a;
		}
	`,
	imports: [NgtCanvas, SceneGraph],
})
export default class CoreErgonomics {
	protected snap = signal(true);
	protected global = signal(true);
	protected resizeInto = signal(2);
	protected resizeCenter = signal(true);
	protected imageRadius = signal(0.16);
	protected imageGrayscale = signal(0);
	protected imageZoom = signal(1.05);
	protected hudEnabled = signal(true);

	protected perfFps = signal(0);
	protected perfFactor = signal(0.8);
	protected perfDetail = computed(() => Math.max(0, Math.min(3, Math.round(this.perfFactor() * 3))));

	protected onResizeIntoInput(event: Event) {
		this.resizeInto.set(Number((event.target as HTMLInputElement).value));
	}

	protected onImageRadiusInput(event: Event) {
		this.imageRadius.set(Number((event.target as HTMLInputElement).value));
	}

	protected onImageGrayscaleInput(event: Event) {
		this.imageGrayscale.set(Number((event.target as HTMLInputElement).value));
	}

	protected onImageZoomInput(event: Event) {
		this.imageZoom.set(Number((event.target as HTMLInputElement).value));
	}

	protected onPerfChange(snapshot: CoreErgonomicsPerfSnapshot) {
		this.perfFps.set(snapshot.fps);
		this.perfFactor.set(snapshot.factor);
	}
}
