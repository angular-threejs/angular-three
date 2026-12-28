import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { NgtCanvas } from 'angular-three/dom';
import { SceneGraph } from './scene';

@Component({
	template: `
		<ngt-canvas [camera]="{ position: [0, 1.8, 7.2], fov: 48 }" [dpr]="[1, 2]">
			<app-vanilla-wrappers-scene-graph
				*canvasContent
				[fisheyeEnabled]="fisheyeEnabled()"
				[fisheyeZoom]="fisheyeZoom()"
				[outlinesScreenspace]="outlinesScreenspace()"
				[outlinesColor]="outlinesColor()"
				[trailLocal]="trailLocal()"
				[trailColor]="trailColor()"
				[spritePlaying]="spritePlaying()"
				[spriteRestartToken]="spriteRestartToken()"
				(spriteFrameChange)="spriteFrame.set($event)"
				(hitboxClick)="onHitboxClick()"
				(hitboxHoverChange)="hitboxHovered.set($event)"
			/>
		</ngt-canvas>

		<aside class="hud" aria-label="Soba Vanilla Wrappers controls">
			<header class="hud-header">
				<span class="hud-title">Soba Vanilla Wrappers</span>
				<span class="hud-pill">6 + shaderMaterial</span>
			</header>

			<div class="hud-section">
				<span class="hud-label">Fisheye</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="fisheyeEnabled()"
						(click)="fisheyeEnabled.set(!fisheyeEnabled())"
					>
						{{ fisheyeEnabled() ? 'Active' : 'Off' }}
					</button>
					@if (fisheyeEnabled()) {
						<label class="hud-slider">
							<span>Zoom</span>
							<input
								type="range"
								min="-0.4"
								max="0.5"
								step="0.05"
								[value]="fisheyeZoom()"
								(input)="onZoomInput($event)"
							/>
							<code>{{ fisheyeZoom().toFixed(2) }}</code>
						</label>
					}
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Outlines</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="outlinesScreenspace()"
						(click)="outlinesScreenspace.set(!outlinesScreenspace())"
					>
						{{ outlinesScreenspace() ? 'Screenspace' : 'World' }}
					</button>
					<button type="button" class="hud-btn" (click)="toggleOutlinesColor()">
						<span class="swatch" [style.background]="outlinesColor()"></span>
						{{ outlinesColor() === '#22d3ee' ? 'Cyan' : 'Coral' }}
					</button>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Trail</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="trailLocal()"
						(click)="trailLocal.set(!trailLocal())"
					>
						{{ trailLocal() ? 'Local' : 'World' }}
					</button>
					<button type="button" class="hud-btn" (click)="toggleTrailColor()">
						<span class="swatch" [style.background]="trailColor()"></span>
						{{ trailColor() === '#38bdf8' ? 'Sky' : 'Pink' }}
					</button>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Sprite</span>
				<div class="hud-controls">
					<button
						type="button"
						class="hud-btn"
						[class.active]="spritePlaying()"
						(click)="spritePlaying.set(!spritePlaying())"
					>
						{{ spritePlaying() ? 'Pause' : 'Play' }}
					</button>
					<button type="button" class="hud-btn" (click)="restartSprite()">Restart</button>
					<span class="hud-badge">F{{ spriteFrame() }}/8</span>
				</div>
			</div>

			<div class="hud-section">
				<span class="hud-label">Discard Hitbox</span>
				<div class="hud-controls">
					<span class="hud-badge" [class.hot]="hitboxHovered()">Hits: {{ hitboxCount() }}</span>
					<span class="hud-hint">{{ hitboxHovered() ? 'Click to pulse!' : 'Click wireframe cube' }}</span>
				</div>
			</div>
		</aside>
	`,
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'vanilla-wrappers-soba' },
	styles: `
		:host {
			position: relative;
			display: block;
			height: 100%;
			width: 100%;
			background: #060914;
		}
		.hud {
			position: absolute;
			top: 16px;
			left: 16px;
			z-index: 10;
			display: flex;
			flex-direction: column;
			gap: 8px;
			min-width: 288px;
			max-width: min(360px, calc(100vw - 32px));
			padding: 12px 14px;
			border-radius: 14px;
			border: 1px solid rgba(148, 163, 184, 0.22);
			background: rgba(8, 12, 24, 0.72);
			backdrop-filter: blur(12px);
			color: #e2e8f0;
			font:
				12px/1.2 system-ui,
				sans-serif;
			box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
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
		.swatch {
			width: 8px;
			height: 8px;
			border-radius: 999px;
		}
		.hud-slider {
			display: inline-flex;
			align-items: center;
			gap: 5px;
			font-size: 11px;
			color: #cbd5e1;
		}
		.hud-slider input {
			width: 72px;
			accent-color: #22d3ee;
			cursor: pointer;
		}
		.hud-slider code {
			color: #67e8f9;
			min-width: 34px;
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
		.hud-hint {
			font-size: 10px;
			color: #94a3b8;
		}
	`,
	imports: [NgtCanvas, SceneGraph],
})
export default class VanillaWrappers {
	protected fisheyeEnabled = signal(false);
	protected fisheyeZoom = signal(0);
	protected outlinesScreenspace = signal(false);
	protected outlinesColor = signal<'#22d3ee' | '#ff6b81'>('#22d3ee');
	protected trailLocal = signal(false);
	protected trailColor = signal<'#38bdf8' | '#f472b6'>('#38bdf8');
	protected spritePlaying = signal(true);
	protected spriteFrame = signal(1);
	protected spriteRestartToken = signal(0);
	protected hitboxCount = signal(0);
	protected hitboxHovered = signal(false);

	protected onZoomInput(event: Event) {
		const target = event.target as HTMLInputElement;
		this.fisheyeZoom.set(Number(target.value));
	}

	protected toggleOutlinesColor() {
		this.outlinesColor.update((current) => (current === '#22d3ee' ? '#ff6b81' : '#22d3ee'));
	}

	protected toggleTrailColor() {
		this.trailColor.update((current) => (current === '#38bdf8' ? '#f472b6' : '#38bdf8'));
	}

	protected restartSprite() {
		this.spritePlaying.set(true);
		this.spriteRestartToken.update((token) => token + 1);
	}

	protected onHitboxClick() {
		this.hitboxCount.update((count) => count + 1);
	}
}
