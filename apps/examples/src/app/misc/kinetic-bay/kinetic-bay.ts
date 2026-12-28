import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NgtCanvas } from 'angular-three/dom';
import { BladeCount, KineticBayScene, KineticBayState, LatticePreset, PortalTargetMode, RigTarget } from './scene';

function detectWebGLSupport(): boolean {
	if (typeof document === 'undefined') return true;
	try {
		const canvas = document.createElement('canvas');
		return Boolean(canvas.getContext('webgl2'));
	} catch {
		return false;
	}
}

@Component({
	template: `
		@if (webglSupported) {
			<ngt-canvas [camera]="{ position: [0, 4.8, 11.2], fov: 42, near: 0.1, far: 80 }" [dpr]="[1, 2]" shadows>
				<app-kinetic-bay-scene *canvasContent />
			</ngt-canvas>
		} @else {
			<div class="flex h-full w-full items-center justify-center bg-slate-950 p-6 text-slate-100" role="alert">
				<div class="max-w-md rounded-2xl border border-amber-500/40 bg-slate-900/90 p-6 shadow-2xl">
					<p class="font-mono text-xs font-semibold uppercase tracking-wider text-amber-300">
						WebGL 2 Unavailable
					</p>
					<h1 class="mt-2 text-lg font-semibold text-white">Orbital Calibration &amp; Portal Bay</h1>
					<p class="mt-2 text-sm leading-relaxed text-slate-300">
						This interactive 3D showcase requires WebGL 2 to render the calibration rigs, procedural
						assemblies, and holographic portal monitor. Enable hardware acceleration or open in a WebGL
						2-capable browser.
					</p>
				</div>
			</div>
		}

		<aside
			class="absolute top-4 left-4 z-10 w-[min(26rem,calc(100vw-2rem))] max-h-[calc(100svh-7.5rem)] overflow-y-auto rounded-2xl border border-slate-700/70 bg-slate-950/82 p-4 text-slate-100 shadow-2xl backdrop-blur-md"
			aria-label="Orbital Calibration and Portal Bay Telemetry"
		>
			<!-- header and primary view toggles -->
			<div class="flex items-start justify-between gap-2">
				<div class="min-w-0">
					<h1 class="text-sm font-semibold tracking-tight text-white">
						Orbital Calibration &amp; Portal Bay
					</h1>
					<p class="mt-0.5 font-mono text-[11px] text-slate-400">
						*parent &lt;-&gt; *args &amp; NgtPortal ownership
					</p>
				</div>

				<div class="flex shrink-0 items-center gap-1.5">
					<button
						type="button"
						class="min-h-11 cursor-pointer rounded-xl border border-slate-700 bg-slate-900/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
						[attr.aria-pressed]="state.motionPaused()"
						(click)="state.toggleMotion()"
					>
						{{ state.motionPaused() ? 'Resume' : 'Pause' }}
					</button>
					<button
						type="button"
						class="min-h-11 cursor-pointer rounded-xl border border-slate-700 bg-slate-900/90 px-3 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
						[attr.aria-expanded]="!hudCollapsed()"
						[attr.aria-pressed]="hudCollapsed()"
						(click)="toggleHud()"
					>
						{{ hudCollapsed() ? 'Expand' : 'Hide' }}
					</button>
				</div>
			</div>

			@if (hudCollapsed()) {
				<div
					class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5 font-mono text-[11px] tabular-nums"
				>
					<span class="text-slate-300">Orphans: {{ telemetry().orphanCount }}</span>
					<span
						class="rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-wide"
						[class]="
							telemetry().orphanStatus === 'PASS'
								? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
								: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
						"
					>
						{{ telemetry().orphanStatus }}
					</span>
					<span class="text-slate-400">
						Hits R:{{ telemetry().rootHits }} · P:{{ telemetry().portalHits }}
					</span>
				</div>
			} @else {
				<div class="mt-3 space-y-3">
					<!-- section 1: module a (*parent > *args + inner @if) -->
					<section class="rounded-xl border border-slate-800/90 bg-slate-900/55 p-3">
						<div class="flex items-center justify-between gap-2">
							<h2 class="text-xs font-semibold text-cyan-200">Module A · *parent &gt; *args</h2>
							<span
								class="rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide"
								[class]="
									telemetry().moduleAStatus === 'PASS'
										? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
										: 'border-amber-500/40 bg-amber-500/15 text-amber-300'
								"
							>
								{{ telemetry().moduleAStatus }}
							</span>
						</div>

						<div class="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Module A docking station">
							@for (rig of rigTargets; track rig.value) {
								<button
									type="button"
									class="min-h-11 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
									[class]="
										state.moduleATarget() === rig.value
											? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
											: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
									"
									[attr.aria-pressed]="state.moduleATarget() === rig.value"
									(click)="state.moduleATarget.set(rig.value)"
								>
									{{ rig.label }}
								</button>
							}
						</div>

						<div class="mt-1.5 grid grid-cols-4 gap-1.5">
							<button
								type="button"
								class="min-h-11 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
								[class]="
									state.moduleAVisible()
										? 'border-emerald-400/70 bg-emerald-500/15 text-emerald-200'
										: 'border-amber-400/70 bg-amber-500/15 text-amber-200'
								"
								[attr.aria-pressed]="state.moduleAVisible()"
								(click)="state.toggleModuleAVisible()"
							>
								{{ state.moduleAVisible() ? '@if On' : '@if Off' }}
							</button>

							@for (count of bladeCounts; track count) {
								<button
									type="button"
									class="min-h-11 cursor-pointer rounded-lg border px-1.5 font-mono text-[11px] tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
									[class]="
										state.turbineBlades() === count
											? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
											: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
									"
									[attr.aria-pressed]="state.turbineBlades() === count"
									(click)="state.turbineBlades.set(count)"
								>
									{{ count }}B
								</button>
							}
						</div>

						<dl class="mt-2 space-y-1 font-mono text-[11px] tabular-nums text-slate-300">
							<div class="flex items-baseline justify-between gap-2">
								<dt class="shrink-0 text-slate-500">chain</dt>
								<dd class="truncate text-right text-cyan-100" [title]="telemetry().moduleAChain">
									{{ telemetry().moduleAChain }}
								</dd>
							</div>
							<div class="flex items-baseline justify-between gap-2">
								<dt class="shrink-0 text-slate-500">state</dt>
								<dd class="text-right">
									&#64;if: {{ telemetry().moduleAMounted ? 'mounted' : 'off' }} ·
									{{ telemetry().moduleABlades }} blades · #{{ telemetry().moduleAUuid }}
								</dd>
							</div>
						</dl>
					</section>

					<!-- section 2: module b (*args > *parent) + grandchild *args -->
					<section class="rounded-xl border border-slate-800/90 bg-slate-900/55 p-3">
						<div class="flex items-center justify-between gap-2">
							<h2 class="text-xs font-semibold text-amber-200">Module B · *args &gt; *parent</h2>
							<span
								class="rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide"
								[class]="
									telemetry().moduleBStatus === 'PASS'
										? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
										: 'border-amber-500/40 bg-amber-500/15 text-amber-300'
								"
							>
								{{ telemetry().moduleBStatus }}
							</span>
						</div>

						<div class="mt-2 grid grid-cols-4 gap-1.5" role="group" aria-label="Module B docking station">
							@for (rig of rigTargets; track rig.value) {
								<button
									type="button"
									class="min-h-11 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
									[class]="
										state.moduleBTarget() === rig.value
											? 'border-amber-400 bg-amber-500/20 text-amber-100'
											: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
									"
									[attr.aria-pressed]="state.moduleBTarget() === rig.value"
									(click)="state.moduleBTarget.set(rig.value)"
								>
									{{ rig.label }}
								</button>
							}
						</div>

						<div
							class="mt-1.5 grid grid-cols-3 gap-1.5"
							role="group"
							aria-label="Module B geometry constructor args"
						>
							@for (preset of latticePresets; track preset.value) {
								<button
									type="button"
									class="min-h-11 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
									[class]="
										state.latticePreset() === preset.value
											? 'border-amber-400 bg-amber-500/20 text-amber-100'
											: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
									"
									[attr.aria-pressed]="state.latticePreset() === preset.value"
									(click)="state.latticePreset.set(preset.value)"
								>
									{{ preset.label }}
								</button>
							}
						</div>

						<div class="mt-1.5 flex items-center justify-between gap-2">
							<button
								type="button"
								class="min-h-11 flex-1 cursor-pointer rounded-lg border border-slate-700/80 bg-slate-900/80 px-2.5 text-left text-[11px] font-medium text-slate-200 transition-colors hover:border-emerald-400/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
								[attr.aria-pressed]="state.pedestalExtended()"
								(click)="state.togglePedestalProfile()"
							>
								Gamma Pedestal *args: {{ state.pedestalExtended() ? 'Extended' : 'Compact' }}
							</button>
							<span
								class="rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide"
								[class]="
									telemetry().pedestalParentOk
										? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
										: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
								"
							>
								{{ telemetry().pedestalParentOk ? 'PASS' : 'DETACHED' }}
							</span>
						</div>

						<dl class="mt-2 space-y-1 font-mono text-[11px] tabular-nums text-slate-300">
							<div class="flex items-baseline justify-between gap-2">
								<dt class="shrink-0 text-slate-500">chain</dt>
								<dd class="truncate text-right text-amber-100" [title]="telemetry().moduleBChain">
									{{ telemetry().moduleBChain }}
								</dd>
							</div>
							<div class="flex items-baseline justify-between gap-2">
								<dt class="shrink-0 text-slate-500">args</dt>
								<dd class="text-right">
									{{ telemetry().moduleBPresetLabel }} · #{{ telemetry().moduleBUuid }}
								</dd>
							</div>
						</dl>
					</section>

					<!-- section 3: portal container ownership -->
					<section class="rounded-xl border border-slate-800/90 bg-slate-900/55 p-3">
						<div class="flex items-center justify-between gap-2">
							<h2 class="text-xs font-semibold text-violet-200">Portal Container Ownership</h2>
							<span
								class="rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide"
								[class]="
									telemetry().monitorSceneOwnership === 'PORTAL'
										? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
										: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
								"
							>
								{{ telemetry().monitorSceneOwnership }}
							</span>
						</div>

						<div class="mt-2 grid grid-cols-3 gap-1.5" role="group" aria-label="Portal container target">
							@for (target of portalTargets; track target.value) {
								<button
									type="button"
									class="min-h-11 cursor-pointer rounded-lg border px-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
									[class]="
										state.portalTargetMode() === target.value
											? 'border-violet-400 bg-violet-500/20 text-violet-100'
											: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
									"
									[attr.aria-pressed]="state.portalTargetMode() === target.value"
									(click)="state.portalTargetMode.set(target.value)"
								>
									{{ target.label }}
								</button>
							}
						</div>

						<div class="mt-1.5 grid grid-cols-2 gap-1.5">
							<button
								type="button"
								class="min-h-11 cursor-pointer rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-2 text-[11px] font-medium text-cyan-100 transition-colors hover:bg-cyan-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
								(click)="state.prependSatellite()"
							>
								+ Prepend Satellite
							</button>
							<button
								type="button"
								class="min-h-11 cursor-pointer rounded-lg border px-2 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
								[class]="
									state.showLateBeacon()
										? 'border-sky-400 bg-sky-500/20 text-sky-100'
										: 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
								"
								[attr.aria-pressed]="state.showLateBeacon()"
								(click)="state.toggleLateBeacon()"
							>
								{{ state.showLateBeacon() ? 'Hide Late Beacon' : 'Spawn Late Beacon' }}
							</button>
						</div>

						<ul class="mt-2.5 space-y-1.5 font-mono text-[11px] tabular-nums">
							<li class="flex items-center justify-between gap-2">
								<span class="truncate text-slate-300">scene.__ngt__.store === rootStore</span>
								<span
									class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().rootSceneStoreOk
											? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
											: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
									"
								>
									{{ telemetry().rootSceneStoreOk ? 'PASS' : 'FAIL' }}
								</span>
							</li>

							<li class="flex items-center justify-between gap-2">
								<span class="truncate text-slate-300">alphaRig.__ngt__.store === rootStore</span>
								<span
									class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().alphaRigStoreOk
											? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
											: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
									"
								>
									{{ telemetry().alphaRigStoreOk ? 'PASS' : 'FAIL' }}
								</span>
							</li>

							<li class="flex items-center justify-between gap-2">
								<span class="truncate text-slate-300">
									monitorScene.store ===
									{{ telemetry().monitorSceneOwnership === 'PORTAL' ? 'portalStore' : 'rootStore' }}
								</span>
								<span
									class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().monitorSceneOwnership === 'PORTAL'
											? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
											: telemetry().monitorSceneOwnership === 'RESTORED'
												? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
												: 'border-amber-500/40 bg-amber-500/15 text-amber-300'
									"
								>
									{{ telemetry().monitorSceneOwnership }}
								</span>
							</li>

							<li class="flex items-center justify-between gap-2">
								<span class="truncate text-slate-300">
									probe &amp; {{ telemetry().satelliteCount }} sats === portalStore
								</span>
								<span
									class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().probeStoreOk && telemetry().satellitesAllOnPortalStore
											? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
											: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
									"
								>
									{{
										telemetry().probeStoreOk && telemetry().satellitesAllOnPortalStore
											? 'PASS'
											: 'FAIL'
									}}
								</span>
							</li>

							<li class="flex items-center justify-between gap-2">
								<span class="truncate text-slate-300">
									lateBeacon &#64; {{ telemetry().lateBeaconParent }}
								</span>
								<span
									class="shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().lateBeaconStatus === 'PASS'
											? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
											: telemetry().lateBeaconStatus === 'OFF'
												? 'border-slate-600/60 bg-slate-800/80 text-slate-400'
												: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
									"
								>
									{{ telemetry().lateBeaconStatus }}
								</span>
							</li>
						</ul>
					</section>

					<!-- section 4: orphan audit & raycast hits -->
					<section
						class="rounded-xl border border-slate-800/90 bg-slate-900/55 p-3 font-mono text-[11px] tabular-nums"
					>
						<div class="flex items-center justify-between gap-2">
							<span class="text-slate-300">Orphaned / leaked nodes</span>
							<div class="flex items-center gap-2">
								<span class="text-white">{{ telemetry().orphanCount }}</span>
								<span
									class="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
									[class]="
										telemetry().orphanStatus === 'PASS'
											? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
											: 'border-rose-500/40 bg-rose-500/15 text-rose-300'
									"
								>
									{{ telemetry().orphanStatus }}
								</span>
							</div>
						</div>

						<div class="mt-2 border-t border-slate-800/80 pt-2 text-slate-300">
							<div class="flex items-center justify-between gap-2">
								<span>Root layer hits: {{ telemetry().rootHits }}</span>
								<span>Portal layer hits: {{ telemetry().portalHits }}</span>
							</div>
							<div class="mt-1 flex items-baseline justify-between gap-2">
								<span class="shrink-0 text-slate-500">Last picked</span>
								<span class="truncate text-right text-cyan-200">{{ telemetry().lastPicked }}</span>
							</div>
							<p class="mt-1.5 font-sans text-[11px] text-slate-400">
								Click modules, beacon, or the portaled probe &amp; satellites (including directly
								through the 3D monitor).
							</p>
						</div>
					</section>
				</div>
			}
		</aside>
	`,
	imports: [NgtCanvas, KineticBayScene],
	providers: [KineticBayState],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'kinetic-bay relative block h-full w-full overflow-hidden bg-slate-950' },
})
export default class KineticBay {
	protected readonly state = inject(KineticBayState);
	protected readonly telemetry = this.state.telemetry;
	protected readonly webglSupported = detectWebGLSupport();
	protected readonly hudCollapsed = signal(false);

	protected readonly rigTargets: ReadonlyArray<{ value: RigTarget; label: string }> = [
		{ value: 'alpha', label: 'Alpha' },
		{ value: 'beta', label: 'Beta' },
		{ value: 'gamma', label: 'Gamma' },
		{ value: 'detached', label: 'Detached' },
	];

	protected readonly bladeCounts: ReadonlyArray<BladeCount> = [3, 5, 8];

	protected readonly latticePresets: ReadonlyArray<{ value: LatticePreset; label: string }> = [
		{ value: 'torus-knot', label: 'TorusKnot' },
		{ value: 'icosahedron', label: 'Icosahedron' },
		{ value: 'octahedron', label: 'Octahedron' },
	];

	protected readonly portalTargets: ReadonlyArray<{ value: PortalTargetMode; label: string }> = [
		{ value: 'monitor', label: 'Monitor FBO' },
		{ value: 'scene', label: 'Root Scene' },
		{ value: 'alpha', label: 'Alpha Gimbal' },
	];

	protected toggleHud(): void {
		this.hudCollapsed.update((collapsed) => !collapsed);
	}
}
