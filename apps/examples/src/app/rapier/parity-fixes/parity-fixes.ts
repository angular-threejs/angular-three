import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	DOCUMENT,
	effect,
	inject,
	signal,
	untracked,
	viewChild,
	viewChildren,
} from '@angular/core';
import { beforeRender, injectStore, NgtArgs, NgtVector3 } from 'angular-three';
import {
	afterPhysicsStep,
	NgtrBallCollider,
	NgtrCapsuleCollider,
	NgtrConeCollider,
	NgtrCuboidCollider,
	NgtrMeshCollider,
	NgtrPhysics,
	NgtrRigidBody,
	NgtrRigidBodyAutoCollider,
	NgtrRigidBodyOptions,
	NgtrRoundConvexHullCollider,
	revoluteJoint,
} from 'angular-three-rapier';
import { NgtsHTML } from 'angular-three-soba/misc';
import {
	TweakpaneAnchor,
	TweakpaneButton,
	TweakpaneFolder,
	TweakpaneList,
	TweakpaneNumber,
	TweakpanePane,
} from 'angular-three-tweakpane';
import * as THREE from 'three';
import { ResetOrbitControls } from '../reset-orbit-controls';

type H1ModeOption = 'trimesh' | 'hull' | 'cuboid' | 'off';

const H1_MODE_OPTIONS: Record<string, H1ModeOption> = {
	trimesh: 'trimesh',
	hull: 'hull',
	cuboid: 'cuboid',
	'off (false)': 'off',
};

const H5_LIMIT_RAD = Math.PI / 4;
const H5_LIMIT_DEG = 45;
const H3_GROUP_Y = 4.0;
const H4_HULL_BORDER_RADIUS = 0.12;
const H5_ANGLE_SAMPLE_MS = 80;
const NARROW_VIEWPORT_PX = 600;

const HTML_BADGE_OPTIONS = {
	center: true,
	pointerEvents: 'none' as const,
	zIndexRange: [10, 0] as [number, number],
	containerClass: 'pointer-events-none',
};

function createIcosahedronVertices(geometry: THREE.BufferGeometry): Float32Array {
	const position = geometry.getAttribute('position');
	return new Float32Array(position.array as ArrayLike<number>);
}

@Component({
	selector: 'app-rapier-parity-fixes',
	template: `
		<ngt-group>
			<!-- ============================================================= -->
			<!-- Station 1 (H1): NgtrMeshCollider & [meshCollider]="false"     -->
			<!-- ============================================================= -->
			<ngt-group [position]="[-6.2, 4.0, 0]">
				<ngt-mesh [position]="[0, -2.2, 0]" receiveShadow>
					<ngt-box-geometry *args="[3.6, 0.35, 2.8]" />
					<ngt-mesh-standard-material color="#1e293b" />
				</ngt-mesh>

				<!-- Parent keeps default auto-colliders ON to prove it skips the [meshCollider] subtree -->
				<ngt-object3D #h1Body="rigidBody" rigidBody="fixed" [position]="[0, 0, 0]">
					<ngt-object3D [meshCollider]="h1ColliderMode()" [userData]="h1MeshUserData()">
						<ngt-mesh castShadow receiveShadow>
							<ngt-torus-geometry *args="[1.0, 0.32, 14, 28]" />
							<ngt-mesh-standard-material color="#f59e0b" [roughness]="0.35" [metalness]="0.2" />
						</ngt-mesh>
					</ngt-object3D>
				</ngt-object3D>

				<ngts-html [options]="{ position: [0, 2.4, 0] }">
					<div [htmlContent]="badgeOptions" class="pointer-events-none">
						<div
							class="w-[116px] rounded border border-white/15 bg-slate-950/85 px-2 py-1 text-center text-[11px] leading-tight text-white shadow"
						>
							<div class="font-semibold text-amber-300">H1 · MeshCollider</div>
							<div class="tabular-nums text-slate-200">{{ h1Mode() }} · {{ h1ColliderCount() }} col</div>
						</div>
					</div>
				</ngts-html>
			</ngt-group>

			<!-- ============================================================= -->
			<!-- Station 2 (H2): Parent Collider Option Inheritance & Override -->
			<!-- ============================================================= -->
			<ngt-group [position]="[0, 4.0, 0]">
				<ngt-object3D rigidBody="fixed" [position]="[0, -2.2, 0]" [options]="h2PlatformOptions()">
					<ngt-mesh receiveShadow>
						<ngt-box-geometry *args="[4.6, 0.35, 2.8]" />
						<ngt-mesh-standard-material color="#1e293b" />
					</ngt-mesh>
				</ngt-object3D>

				<!-- Inherits parent restitution & friction -->
				<ngt-object3D
					#h2InheritBody="rigidBody"
					rigidBody
					[position]="[-1.1, 0.8, 0]"
					[options]="h2ParentOptions()"
				>
					<ngt-object3D #h2InheritCollider [ballCollider]="[0.5]" />
					<ngt-mesh castShadow receiveShadow>
						<ngt-sphere-geometry *args="[0.5, 24, 24]" />
						<ngt-mesh-standard-material color="#22c55e" [roughness]="0.3" />
					</ngt-mesh>
				</ngt-object3D>

				<!-- Overrides parent restitution=0, friction=0.9 (ecctrl contract) -->
				<ngt-object3D
					#h2OverrideBody="rigidBody"
					rigidBody
					[position]="[1.1, 0.8, 0]"
					[options]="h2ParentOptions()"
				>
					<ngt-object3D
						#h2OverrideCollider
						[capsuleCollider]="[0.35, 0.3]"
						[options]="{ restitution: 0, friction: 0.9 }"
					/>
					<ngt-mesh castShadow receiveShadow>
						<ngt-capsule-geometry *args="[0.3, 0.7, 6, 16]" />
						<ngt-mesh-standard-material color="#ef4444" [roughness]="0.45" />
					</ngt-mesh>
				</ngt-object3D>

				<!-- Positioned below platform to keep clear vertical separation from H1/H3 badges -->
				<ngts-html [options]="{ position: [0, -3.1, 0] }">
					<div [htmlContent]="badgeOptions" class="pointer-events-none">
						<div
							class="w-[120px] rounded border border-white/15 bg-slate-950/85 px-2 py-1 text-center text-[11px] leading-tight text-white shadow"
						>
							<div class="font-semibold text-emerald-300">H2 · Inheritance</div>
							<div class="tabular-nums text-slate-200">
								b {{ h2InheritRestitution() }} · c {{ h2OverrideRestitution() }}
							</div>
						</div>
					</div>
				</ngts-html>
			</ngt-group>

			<!-- ============================================================= -->
			<!-- Station 3 (H3): Non-Destructive Reactivity & Sleep            -->
			<!-- ============================================================= -->
			<ngt-group [position]="[6.2, 4.0, 0]">
				<ngt-object3D rigidBody="fixed" [position]="[0, -2.2, 0]" [options]="h3PlatformOptions()">
					<ngt-mesh receiveShadow>
						<ngt-box-geometry *args="[4.6, 0.35, 2.8]" />
						<ngt-mesh-standard-material color="#1e293b" />
					</ngt-mesh>
				</ngt-object3D>

				<!-- Bouncing cube constrained to Y so it stays centered on the platform -->
				<ngt-object3D
					#h3BounceBody="rigidBody"
					rigidBody
					[position]="[-1.1, 0.9, 0]"
					[options]="h3BounceOptions()"
					[userData]="h3UserData()"
				>
					<ngt-mesh castShadow receiveShadow>
						<ngt-box-geometry *args="[0.9, 0.9, 0.9]" />
						<ngt-mesh-standard-material color="#38bdf8" [roughness]="0.3" />
					</ngt-mesh>
				</ngt-object3D>

				<!-- Sleep cube: userData preserves sleep; reactive [position] wakes -->
				<ngt-object3D
					#h3SleepBody="rigidBody"
					rigidBody
					[position]="h3SleepPosition()"
					[options]="{ restitution: 0.1, canSleep: true }"
					[userData]="h3UserData()"
				>
					<ngt-mesh castShadow receiveShadow>
						<ngt-box-geometry *args="[0.9, 0.9, 0.9]" />
						<ngt-mesh-standard-material
							[color]="h3SleepCubeSleeping() ? '#64748b' : '#38bdf8'"
							[roughness]="0.35"
						/>
					</ngt-mesh>
				</ngt-object3D>

				<ngts-html [options]="{ position: [0, 2.4, 0] }">
					<div [htmlContent]="badgeOptions" class="pointer-events-none">
						<div
							class="w-[120px] rounded border border-white/15 bg-slate-950/85 px-2 py-1 text-center text-[11px] leading-tight text-white shadow"
						>
							<div class="font-semibold text-sky-300">H3 · Reactive</div>
							<div class="tabular-nums text-slate-200">
								r{{ h3UserDataRev() }} · #{{ h3BounceHandleId() }} ({{ h3BounceRebuilds() }}rb)
							</div>
							<div
								class="font-semibold"
								[class]="h3SleepCubeSleeping() ? 'text-slate-400' : 'text-sky-300'"
							>
								{{ h3SleepCubeSleeping() ? 'SLEEPING' : 'AWAKE' }}
							</div>
						</div>
					</div>
				</ngts-html>
			</ngt-group>

			<!-- ============================================================= -->
			<!-- Station 4 (H4): 2-Arg RoundConvexHull, Y-Axis & Standalone    -->
			<!-- ============================================================= -->
			<ngt-group [position]="[-4.2, -3.8, 0]">
				<ngt-mesh [position]="[-0.2, -2.35, 0]" receiveShadow>
					<ngt-box-geometry *args="[10.6, 0.35, 3.0]" />
					<ngt-mesh-standard-material color="#1e293b" />
				</ngt-mesh>

				<!-- Scaled rigid body holding 2-arg roundConvexHull, Y-axis capsule, and cone colliders -->
				<ngt-object3D
					rigidBody="fixed"
					[position]="[-1.3, -0.35, 0]"
					[scale]="h4Scale()"
					[options]="{ colliders: false }"
				>
					<ngt-object3D
						[roundConvexHullCollider]="[h4HullVertices, h4HullBorderRadius]"
						[position]="[-1.6, 0, 0]"
					/>
					<ngt-object3D [capsuleCollider]="[0.45, 0.32]" [position]="[0, 0, 0]" />
					<ngt-object3D [coneCollider]="[0.65, 0.42]" [position]="[1.6, 0, 0]" />
				</ngt-object3D>

				<!-- Visual meshes matched to Rapier's Y-axis & hull scaling rules (no geometry regeneration) -->
				<ngt-group [position]="[-1.3, -0.35, 0]">
					<!-- Inner hull core (debug wireframe shows the scaled rounded envelope) -->
					<ngt-mesh [geometry]="h4HullGeometry" [position]="h4HullVisualPos()" [scale]="h4Scale()" castShadow>
						<ngt-mesh-standard-material color="#f97316" [roughness]="0.35" />
					</ngt-mesh>

					<!-- Y-axis capsule visual: cylinder scaled [rScale, sy, rScale] + unsquashed hemispherical caps -->
					<ngt-group [position]="[0, 0, 0]">
						<ngt-mesh [scale]="h4RadialHeightScale()" castShadow>
							<ngt-cylinder-geometry *args="[0.32, 0.32, 0.9, 20]" />
							<ngt-mesh-standard-material color="#14b8a6" [roughness]="0.35" />
						</ngt-mesh>
						<ngt-mesh [position]="[0, h4CapsuleCapOffset(), 0]" [scale]="h4RadialUniformScale()" castShadow>
							<ngt-sphere-geometry *args="[0.32, 20, 14]" />
							<ngt-mesh-standard-material color="#14b8a6" [roughness]="0.35" />
						</ngt-mesh>
						<ngt-mesh
							[position]="[0, -h4CapsuleCapOffset(), 0]"
							[scale]="h4RadialUniformScale()"
							castShadow
						>
							<ngt-sphere-geometry *args="[0.32, 20, 14]" />
							<ngt-mesh-standard-material color="#14b8a6" [roughness]="0.35" />
						</ngt-mesh>
					</ngt-group>

					<!-- Y-axis cone visual: scaled [rScale, sy, rScale] matching Rapier cone(hy*sy, r*max(sx,sz)) -->
					<ngt-mesh [position]="h4ConeVisualPos()" [scale]="h4RadialHeightScale()" castShadow>
						<ngt-cone-geometry *args="[0.42, 1.3, 20]" />
						<ngt-mesh-standard-material color="#eab308" [roughness]="0.35" />
					</ngt-mesh>
				</ngt-group>

				<!-- Fixed non-unit scaled group proving zero double-scaled standalone offset -->
				<ngt-group [position]="[2.2, -0.35, 0]" [scale]="[1.5, 1.2, 1]">
					<ngt-object3D [cuboidCollider]="[0.45, 0.45, 0.45]" [position]="[1.2, 0, 0]" />
					<ngt-mesh [position]="[1.2, 0, 0]" castShadow>
						<ngt-box-geometry *args="[0.9, 0.9, 0.9]" />
						<ngt-mesh-standard-material color="#a855f7" [transparent]="true" [opacity]="0.55" />
					</ngt-mesh>
				</ngt-group>

				<ngts-html [options]="{ position: [0.4, -3.3, 0] }">
					<div [htmlContent]="badgeOptions" class="pointer-events-none">
						<div
							class="w-[150px] rounded border border-white/15 bg-slate-950/85 px-2 py-1 text-center text-[11px] leading-tight text-white shadow"
						>
							<div class="font-semibold text-purple-300">H4 · Scale & Offset</div>
							<div class="tabular-nums text-slate-200">
								[{{ h4ScaleX().toFixed(1) }}, {{ h4ScaleY().toFixed(1) }}, {{ h4ScaleZ().toFixed(1) }}]
							</div>
							<div class="tabular-nums text-[10px] text-slate-300">
								pad {{ h4EffectivePad() }} · grp [1.5, 1.2, 1]
							</div>
						</div>
					</div>
				</ngts-html>
			</ngt-group>

			<!-- ============================================================= -->
			<!-- Station 5 (H9): RevoluteJoint Limits on Rapier 0.21.0         -->
			<!-- ============================================================= -->
			<ngt-group [position]="[6.0, -3.8, 0]">
				<ngt-mesh [position]="[0, -2.35, 0]" receiveShadow>
					<ngt-box-geometry *args="[4.4, 0.35, 2.8]" />
					<ngt-mesh-standard-material color="#1e293b" />
				</ngt-mesh>

				<!-- Visual +-45 deg stop indicators around the pivot -->
				<ngt-group [position]="[0, 1.1, -0.25]">
					<ngt-mesh [rotation]="[0, 0, h5LimitRad]" [position]="[0.75, -0.75, 0]">
						<ngt-box-geometry *args="[0.06, 2.1, 0.06]" />
						<ngt-mesh-basic-material color="#f43f5e" [transparent]="true" [opacity]="0.55" />
					</ngt-mesh>
					<ngt-mesh [rotation]="[0, 0, -h5LimitRad]" [position]="[-0.75, -0.75, 0]">
						<ngt-box-geometry *args="[0.06, 2.1, 0.06]" />
						<ngt-mesh-basic-material color="#f43f5e" [transparent]="true" [opacity]="0.55" />
					</ngt-mesh>
				</ngt-group>

				<ngt-object3D #h5Pivot="rigidBody" rigidBody="fixed" [position]="[0, 1.1, 0]">
					<ngt-mesh castShadow>
						<ngt-sphere-geometry *args="[0.24, 16, 16]" />
						<ngt-mesh-standard-material color="#e2e8f0" [metalness]="0.6" [roughness]="0.25" />
					</ngt-mesh>
				</ngt-object3D>

				<ngt-object3D
					#h5Arm="rigidBody"
					rigidBody
					[position]="[0, -0.5, 0]"
					[options]="{ canSleep: false, angularDamping: 0.15 }"
				>
					<ngt-mesh castShadow>
						<ngt-box-geometry *args="[0.28, 2.2, 0.28]" />
						<ngt-mesh-standard-material color="#ec4899" [roughness]="0.3" />
					</ngt-mesh>
					<ngt-mesh [position]="[0, -1.15, 0]" castShadow>
						<ngt-sphere-geometry *args="[0.42, 20, 20]" />
						<ngt-mesh-standard-material color="#f472b6" [roughness]="0.25" [metalness]="0.2" />
					</ngt-mesh>
				</ngt-object3D>

				<ngts-html [options]="{ position: [0, -3.3, 0] }">
					<div [htmlContent]="badgeOptions" class="pointer-events-none">
						<div
							class="w-[122px] rounded border border-white/15 bg-slate-950/85 px-2 py-1 text-center text-[11px] leading-tight text-white shadow"
						>
							<div class="font-semibold text-pink-300">H9 · Revolute</div>
							<div class="tabular-nums text-slate-200">
								{{ h5LimitsEnabled() ? 'on' : 'off' }} {{ h5LimitsRange() }}
							</div>
							<div class="tabular-nums text-slate-200">{{ h5AngleDeg() }}°</div>
						</div>
					</div>
				</ngts-html>
			</ngt-group>
		</ngt-group>

		<!-- Isolated Tweakpane pane (stacks below RapierWrapper's pane on narrow viewports) -->
		<tweakpane-pane
			title="Wave 1 Parity Fixes"
			[left]="paneLeft()"
			[right]="paneRight()"
			[top]="paneTop()"
			[width]="paneWidth()"
			[expanded]="paneExpanded()"
		>
			<tweakpane-folder title="H1 · MeshCollider" [expanded]="!narrowViewport()">
				<tweakpane-list label="Mode" [(value)]="h1Mode" [options]="h1ModeOptions" />
			</tweakpane-folder>

			<tweakpane-folder title="H2 · Option Inheritance" [expanded]="!narrowViewport()">
				<tweakpane-number
					label="Restitution"
					[(value)]="h2Restitution"
					[params]="{ min: 0, max: 1.2, step: 0.05 }"
				/>
				<tweakpane-button title="Drop both" (click)="dropStation2()" />
			</tweakpane-folder>

			<tweakpane-folder title="H3 · Reactive & Sleep" [expanded]="!narrowViewport()">
				<tweakpane-number
					label="Gravity"
					[(value)]="h3GravityScale"
					[params]="{ min: 0.2, max: 2.5, step: 0.1 }"
				/>
				<tweakpane-button title="Bump userData" (click)="bumpStation3UserData()" />
				<tweakpane-button title="Put to sleep" (click)="sleepStation3Cube()" />
				<tweakpane-button title="Cycle Y (wake)" (click)="cycleStation3SleepHeight()" />
			</tweakpane-folder>

			<tweakpane-folder title="H4 · Scale & Offset" [expanded]="!narrowViewport()">
				<tweakpane-number label="Scale X" [(value)]="h4ScaleX" [params]="{ min: 0.5, max: 2.0, step: 0.1 }" />
				<tweakpane-number label="Scale Y" [(value)]="h4ScaleY" [params]="{ min: 0.5, max: 2.0, step: 0.1 }" />
				<tweakpane-number label="Scale Z" [(value)]="h4ScaleZ" [params]="{ min: 0.5, max: 2.0, step: 0.1 }" />
			</tweakpane-folder>

			<tweakpane-folder title="H9 · Revolute Limits" [expanded]="!narrowViewport()">
				<tweakpane-button title="Push pendulum" (click)="pushPendulum()" />
			</tweakpane-folder>
		</tweakpane-pane>
	`,
	hostDirectives: [ResetOrbitControls],
	providers: [{ provide: TweakpaneAnchor, useValue: null }],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		NgtArgs,
		NgtsHTML,
		NgtrRigidBody,
		NgtrMeshCollider,
		NgtrBallCollider,
		NgtrCapsuleCollider,
		NgtrConeCollider,
		NgtrCuboidCollider,
		NgtrRoundConvexHullCollider,
		TweakpanePane,
		TweakpaneFolder,
		TweakpaneList,
		TweakpaneNumber,
		TweakpaneButton,
	],
})
export default class RapierParityFixes {
	private document = inject(DOCUMENT);
	private store = injectStore();
	private physics = inject(NgtrPhysics);
	private tweakpaneFolders = viewChildren(TweakpaneFolder);
	private h1BodyRef = viewChild<NgtrRigidBody>('h1Body');
	private h2InheritBodyRef = viewChild<NgtrRigidBody>('h2InheritBody');
	private h2OverrideBodyRef = viewChild<NgtrRigidBody>('h2OverrideBody');
	private h2InheritColliderRef = viewChild('h2InheritCollider', { read: NgtrBallCollider });
	private h2OverrideColliderRef = viewChild('h2OverrideCollider', { read: NgtrCapsuleCollider });
	private h3BounceBodyRef = viewChild<NgtrRigidBody>('h3BounceBody');
	private h3SleepBodyRef = viewChild<NgtrRigidBody>('h3SleepBody');
	private h5PivotRef = viewChild<NgtrRigidBody>('h5Pivot');
	private h5ArmRef = viewChild<NgtrRigidBody>('h5Arm');

	protected readonly badgeOptions = HTML_BADGE_OPTIONS;
	protected readonly h1ModeOptions = H1_MODE_OPTIONS;
	protected readonly h4HullBorderRadius = H4_HULL_BORDER_RADIUS;
	protected readonly h5LimitRad = H5_LIMIT_RAD;

	// Responsive Tweakpane placement so panes never overlap on narrow/mobile screens
	protected narrowViewport = signal(
		(this.document.defaultView?.innerWidth ?? NARROW_VIEWPORT_PX) < NARROW_VIEWPORT_PX,
	);
	protected paneLeft = computed(() => (this.narrowViewport() ? 'auto' : '8px'));
	protected paneRight = computed(() => (this.narrowViewport() ? '8px' : 'auto'));
	protected paneTop = computed(() => (this.narrowViewport() ? 136 : 44));
	protected paneWidth = computed(() => (this.narrowViewport() ? '256px' : '260px'));
	protected paneExpanded = computed(() => !this.narrowViewport());

	// Station 1 (H1)
	protected h1Mode = signal<H1ModeOption>('trimesh');
	protected h1ColliderMode = computed<NgtrRigidBodyAutoCollider>(() => {
		const mode = this.h1Mode();
		return mode === 'off' ? false : mode;
	});
	protected h1MeshUserData = computed(() => ({ label: 'mesh-host', mode: this.h1Mode() }));
	protected h1ColliderCount = signal(0);

	// Station 2 (H2)
	protected h2Restitution = signal(0.85);
	protected h2PlatformOptions = computed<Partial<NgtrRigidBodyOptions>>(() => {
		const rapier = this.physics.rapier();
		return {
			restitution: 1,
			...(rapier ? { restitutionCombineRule: rapier.CoefficientCombineRule.Multiply } : {}),
		};
	});
	protected h2ParentOptions = computed<Partial<NgtrRigidBodyOptions>>(() => ({
		colliders: false,
		restitution: this.h2Restitution(),
		friction: 0.3,
	}));
	protected h2InheritRestitution = signal('0.85');
	protected h2OverrideRestitution = signal('0.00');

	// Station 3 (H3)
	protected h3GravityScale = signal(1);
	protected h3UserDataRev = signal(1);
	protected h3UserData = computed(() => ({ station: 'h3', rev: this.h3UserDataRev() }));
	protected h3PlatformOptions = computed<Partial<NgtrRigidBodyOptions>>(() => {
		const rapier = this.physics.rapier();
		return {
			restitution: 1,
			...(rapier ? { restitutionCombineRule: rapier.CoefficientCombineRule.Multiply } : {}),
		};
	});
	protected h3BounceOptions = computed<Partial<NgtrRigidBodyOptions>>(() => ({
		gravityScale: this.h3GravityScale(),
		restitution: 0.98,
		canSleep: false,
		enabledTranslations: [false, true, false],
		lockRotations: true,
	}));
	private h3SleepLocalY = signal(-1.45);
	protected h3SleepPosition = computed<NgtVector3>(() => [1.1, this.h3SleepLocalY(), 0]);
	private h3BounceHandleIds = new Map<number, number>();
	private h3LastBounceHandle: number | null = null;
	protected h3BounceHandleId = signal(0);
	protected h3BounceRebuilds = signal(0);
	protected h3SleepCubeSleeping = signal(false);

	// Station 4 (H4)
	protected h4ScaleX = signal(1.2);
	protected h4ScaleY = signal(1.0);
	protected h4ScaleZ = signal(0.8);
	protected h4Scale = computed<NgtVector3>(() => [this.h4ScaleX(), this.h4ScaleY(), this.h4ScaleZ()]);
	private h4RadialScale = computed(() => Math.max(Math.abs(this.h4ScaleX()), Math.abs(this.h4ScaleZ())));
	protected h4EffectivePad = computed(() =>
		(
			H4_HULL_BORDER_RADIUS *
			Math.min(Math.abs(this.h4ScaleX()), Math.abs(this.h4ScaleY()), Math.abs(this.h4ScaleZ()))
		).toFixed(3),
	);
	protected h4HullVisualPos = computed<NgtVector3>(() => [-1.6 * this.h4ScaleX(), 0, 0]);
	protected h4ConeVisualPos = computed<NgtVector3>(() => [1.6 * this.h4ScaleX(), 0, 0]);
	protected h4RadialHeightScale = computed<NgtVector3>(() => [
		this.h4RadialScale(),
		Math.abs(this.h4ScaleY()),
		this.h4RadialScale(),
	]);
	protected h4RadialUniformScale = computed<NgtVector3>(() => [
		this.h4RadialScale(),
		this.h4RadialScale(),
		this.h4RadialScale(),
	]);
	protected h4CapsuleCapOffset = computed(() => 0.45 * Math.abs(this.h4ScaleY()));
	protected readonly h4HullGeometry = new THREE.IcosahedronGeometry(0.6, 0);
	protected readonly h4HullVertices = createIcosahedronVertices(this.h4HullGeometry);

	// Station 5 (H9)
	private h5PushDirection = 1;
	private h5LastAngleSampleAt = -Infinity;
	protected h5LimitsEnabled = signal(false);
	protected h5LimitsRange = signal(`-${H5_LIMIT_DEG}°..+${H5_LIMIT_DEG}°`);
	protected h5AngleDeg = signal('0.0');

	private h5Joint = revoluteJoint(
		() => this.h5PivotRef()?.rigidBody(),
		() => this.h5ArmRef()?.rigidBody(),
		{
			data: {
				body1Anchor: [0, 0, 0],
				body2Anchor: [0, 1.6, 0],
				axis: [0, 0, 1],
				limits: [-H5_LIMIT_RAD, H5_LIMIT_RAD],
			},
		},
	);

	constructor() {
		const destroyRef = inject(DestroyRef);

		// Isolate the exact NgtsHTMLContent mount host (events.connected() / ngt-canvas host)
		// so Tweakpane panes always paint above 3D HUD badges.
		effect((onCleanup) => {
			const connected = this.store.events.connected?.();
			const fallback = this.store.gl().domElement.parentElement;
			const stackingHost = connected instanceof HTMLElement ? connected : fallback;
			if (!stackingHost) return;

			const prevIsolation = stackingHost.style.isolation;
			const prevZIndex = stackingHost.style.zIndex;
			stackingHost.style.isolation = 'isolate';
			stackingHost.style.zIndex = '0';

			onCleanup(() => {
				stackingHost.style.isolation = prevIsolation;
				stackingHost.style.zIndex = prevZIndex;
			});
		});

		// Sync mounted Tweakpane pane + folder expansion when crossing the responsive breakpoint
		let previousNarrow = untracked(this.narrowViewport);
		effect(() => {
			const narrow = this.narrowViewport();
			if (narrow === previousNarrow) return;
			previousNarrow = narrow;
			const expanded = !narrow;
			for (const folder of untracked(this.tweakpaneFolders)) {
				const api = untracked(folder.folder);
				if (api && api.expanded !== expanded) {
					api.expanded = expanded;
				}
			}
		});

		const win = this.document.defaultView;
		if (win) {
			const onResize = () => {
				const narrow = win.innerWidth < NARROW_VIEWPORT_PX;
				if (this.narrowViewport() !== narrow) {
					this.narrowViewport.set(narrow);
				}
			};
			win.addEventListener('resize', onResize);
			destroyRef.onDestroy(() => win.removeEventListener('resize', onResize));
		}

		destroyRef.onDestroy(() => {
			this.h4HullGeometry.dispose();
		});

		let hasSampledFromStep = false;

		const syncBadges = (forceAngleSample: boolean) => {
			const h1Body = this.h1BodyRef()?.rigidBody();
			if (h1Body) {
				const count = h1Body.numColliders();
				if (this.h1ColliderCount() !== count) {
					this.h1ColliderCount.set(count);
				}
			}

			const inheritCollider = this.h2InheritColliderRef()?.collider();
			if (inheritCollider) {
				const value = inheritCollider.restitution().toFixed(2);
				if (this.h2InheritRestitution() !== value) {
					this.h2InheritRestitution.set(value);
				}
			}

			const overrideCollider = this.h2OverrideColliderRef()?.collider();
			if (overrideCollider) {
				const value = overrideCollider.restitution().toFixed(2);
				if (this.h2OverrideRestitution() !== value) {
					this.h2OverrideRestitution.set(value);
				}
			}

			const bounceBody = this.h3BounceBodyRef()?.rigidBody();
			if (bounceBody) {
				const rawHandle = bounceBody.handle;
				let id = this.h3BounceHandleIds.get(rawHandle);
				if (id === undefined) {
					id = this.h3BounceHandleIds.size + 1;
					this.h3BounceHandleIds.set(rawHandle, id);
				}
				if (this.h3LastBounceHandle !== null && this.h3LastBounceHandle !== rawHandle) {
					this.h3BounceRebuilds.update((count) => count + 1);
				}
				this.h3LastBounceHandle = rawHandle;
				if (this.h3BounceHandleId() !== id) {
					this.h3BounceHandleId.set(id);
				}
			}

			const sleepBody = this.h3SleepBodyRef()?.rigidBody();
			if (sleepBody) {
				const sleeping = sleepBody.isSleeping();
				if (this.h3SleepCubeSleeping() !== sleeping) {
					this.h3SleepCubeSleeping.set(sleeping);
				}
			}

			const joint = this.h5Joint();
			if (joint) {
				const enabled = joint.limitsEnabled();
				if (this.h5LimitsEnabled() !== enabled) {
					this.h5LimitsEnabled.set(enabled);
				}
				const minDeg = Math.round((joint.limitsMin() * 180) / Math.PI);
				const maxDeg = Math.round((joint.limitsMax() * 180) / Math.PI);
				const range = `${minDeg}°..+${maxDeg}°`;
				if (this.h5LimitsRange() !== range) {
					this.h5LimitsRange.set(range);
				}
			}

			const armBody = this.h5ArmRef()?.rigidBody();
			if (armBody) {
				const now = performance.now();
				if (forceAngleSample || now - this.h5LastAngleSampleAt >= H5_ANGLE_SAMPLE_MS) {
					this.h5LastAngleSampleAt = now;
					const q = armBody.rotation();
					const rad = Math.atan2(2 * (q.w * q.z + q.x * q.y), 1 - 2 * (q.y * q.y + q.z * q.z));
					const deg = ((rad * 180) / Math.PI).toFixed(1);
					if (this.h5AngleDeg() !== deg) {
						this.h5AngleDeg.set(deg);
					}
				}
			}
		};

		afterPhysicsStep(() => {
			hasSampledFromStep = true;
			syncBadges(false);
		});

		beforeRender(() => {
			// Only poll in beforeRender when physics is paused or before the first step completes
			if (!hasSampledFromStep || this.physics.paused()) {
				syncBadges(true);
			}
		});
	}

	protected dropStation2() {
		const inheritBody = this.h2InheritBodyRef()?.rigidBody();
		if (inheritBody) {
			inheritBody.setTranslation({ x: -1.1, y: 5.2, z: 0 }, true);
			inheritBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
			inheritBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
			inheritBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
		}

		const overrideBody = this.h2OverrideBodyRef()?.rigidBody();
		if (overrideBody) {
			overrideBody.setTranslation({ x: 1.1, y: 5.2, z: 0 }, true);
			overrideBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
			overrideBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
			overrideBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
		}
	}

	protected bumpStation3UserData() {
		this.h3UserDataRev.update((rev) => rev + 1);
	}

	protected sleepStation3Cube() {
		const sleepBody = this.h3SleepBodyRef()?.rigidBody();
		if (!sleepBody) return;
		sleepBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
		sleepBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
		sleepBody.sleep();
		this.h3SleepCubeSleeping.set(sleepBody.isSleeping());
	}

	protected cycleStation3SleepHeight() {
		const sleepBody = this.h3SleepBodyRef()?.rigidBody();
		const currentLocalY = sleepBody ? sleepBody.translation().y - H3_GROUP_Y : this.h3SleepLocalY();
		const prevTarget = this.h3SleepLocalY();
		let nextLocalY = currentLocalY < 1.2 ? currentLocalY + 0.9 : -0.6;
		if (Math.abs(nextLocalY - prevTarget) < 1e-3) {
			nextLocalY = nextLocalY < 1.2 ? nextLocalY + 0.25 : -0.85;
		}
		this.h3SleepLocalY.set(Number(nextLocalY.toFixed(3)));
	}

	protected pushPendulum() {
		const armBody = this.h5ArmRef()?.rigidBody();
		if (!armBody) return;
		armBody.applyImpulse({ x: 12 * this.h5PushDirection, y: 0, z: 0 }, true);
		this.h5PushDirection *= -1;
	}
}
