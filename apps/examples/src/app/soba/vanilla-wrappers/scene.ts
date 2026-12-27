import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	ElementRef,
	inject,
	input,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, extend, NgtArgs, NgtThreeEvent } from 'angular-three';
import { NgtsOutlines, NgtsSpriteAnimator, type NgtsSpriteAnimatorEvent } from 'angular-three-soba/abstractions';
import { NgtsFisheye } from 'angular-three-soba/cameras';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { NgtsMeshDiscardMaterial } from 'angular-three-soba/materials';
import {
	type NgtsShaderMaterialElement,
	type NgtsShaderMaterialInstance,
	shaderMaterial,
} from 'angular-three-soba/shaders';
import { NgtsStars, NgtsTrail } from 'angular-three-soba/staging';
import * as THREE from 'three';

const AuroraWaveUniforms = {
	uTime: 0,
	uPulse: 0,
	uColorA: new THREE.Color('#091b3a'),
	uColorB: new THREE.Color('#14b8a6'),
	uColorC: new THREE.Color('#f43f5e'),
};

const AuroraWaveMaterial = shaderMaterial(
	AuroraWaveUniforms,
	/* glsl */ `
		uniform float uTime;
		uniform float uPulse;
		varying vec2 vUv;
		varying float vWave;

		void main() {
			vUv = uv;
			vec3 pos = position;
			float dist = length(pos.xy);
			float wave = sin(dist * 1.35 - uTime * 1.75) * 0.16 + cos(pos.x * 0.9 + uTime * 1.1) * 0.08;
			float ripple = sin(dist * 3.0 - uTime * 6.0) * 0.16 * uPulse;
			pos.z += (wave + ripple) * smoothstep(7.5, 0.4, dist);
			vWave = wave + ripple;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
		}
	`,
	/* glsl */ `
		uniform float uTime;
		uniform float uPulse;
		uniform vec3 uColorA;
		uniform vec3 uColorB;
		uniform vec3 uColorC;
		varying vec2 vUv;
		varying float vWave;

		void main() {
			vec2 centered = vUv - 0.5;
			float dist = length(centered);
			if (dist > 0.5) discard;

			float angle = atan(centered.y, centered.x);
			float plasma = 0.5 + 0.5 * sin(dist * 14.0 - uTime * 2.1 + sin(angle * 3.0 + uTime * 0.7) * 0.8);
			float accent = 0.5 + 0.5 * cos(angle * 2.0 - uTime * 0.9 + vWave * 4.0);

			vec3 base = mix(uColorA, uColorB, smoothstep(0.15, 0.85, plasma));
			vec3 color = mix(base, uColorC, accent * (0.3 + 0.45 * uPulse));

			float rings = smoothstep(0.92, 0.99, abs(sin(dist * 30.0 - uTime * 1.5)));
			color += mix(uColorB, uColorC, uPulse) * rings * 0.28;

			float edgeFade = smoothstep(0.5, 0.12, dist);
			gl_FragColor = vec4(color, edgeFade * 0.82);
			#include <tonemapping_fragment>
			#include <colorspace_fragment>
		}
	`,
);

type AuroraWaveMaterialInstance = NgtsShaderMaterialInstance<typeof AuroraWaveUniforms>;

declare global {
	interface HTMLElementTagNameMap {
		'ngt-aurora-wave-material': NgtsShaderMaterialElement<typeof AuroraWaveMaterial>;
	}
}

function createEnergySpriteSheetDataUrl(): string {
	if (typeof document === 'undefined') return '';

	const frames = 8;
	const frameSize = 64;
	const canvas = document.createElement('canvas');
	canvas.width = frames * frameSize;
	canvas.height = frameSize;

	const ctx = canvas.getContext('2d');
	if (!ctx) return '';

	for (let i = 0; i < frames; i++) {
		const phase = (i / frames) * Math.PI * 2;
		const cx = i * frameSize + frameSize / 2;
		const cy = frameSize / 2;
		const pulse = 0.5 + 0.5 * Math.sin(phase);

		// Outer plasma glow
		const haloRadius = 21 + pulse * 5;
		const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, haloRadius);
		halo.addColorStop(0, 'rgba(255, 255, 255, 1)');
		halo.addColorStop(0.28, 'rgba(56, 189, 248, 0.95)');
		halo.addColorStop(0.62, 'rgba(244, 63, 94, 0.55)');
		halo.addColorStop(1, 'rgba(244, 63, 94, 0)');
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
		ctx.fill();

		// Rotating energy ring & petals
		ctx.save();
		ctx.translate(cx, cy);
		ctx.rotate(phase * 0.5);

		ctx.strokeStyle = 'rgba(125, 211, 252, 0.9)';
		ctx.lineWidth = 1.75;
		ctx.beginPath();
		ctx.arc(0, 0, 14 + pulse * 3, 0, Math.PI * 2);
		ctx.stroke();

		for (let spoke = 0; spoke < 6; spoke++) {
			const spokeAngle = (spoke / 6) * Math.PI * 2;
			ctx.save();
			ctx.rotate(spokeAngle);
			ctx.strokeStyle = spoke % 2 === 0 ? 'rgba(34, 211, 238, 0.95)' : 'rgba(251, 113, 133, 0.9)';
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.moveTo(6, 0);
			ctx.quadraticCurveTo(13, 4.5, 20 + pulse * 3, 0);
			ctx.stroke();
			ctx.restore();
		}

		// Rotating inner diamond core
		ctx.rotate(-phase);
		const coreRadius = 6.5 + (1 - pulse) * 2.5;
		ctx.fillStyle = '#ffffff';
		ctx.beginPath();
		ctx.moveTo(0, -coreRadius);
		ctx.lineTo(coreRadius, 0);
		ctx.lineTo(0, coreRadius);
		ctx.lineTo(-coreRadius, 0);
		ctx.closePath();
		ctx.fill();
		ctx.restore();

		// Orbiting energy sparks
		for (let s = 0; s < 3; s++) {
			const sparkAngle = phase + (s / 3) * Math.PI * 2;
			const sx = cx + Math.cos(sparkAngle) * 23;
			const sy = cy + Math.sin(sparkAngle) * 16;
			ctx.fillStyle = s === 0 ? '#fef08a' : '#67e8f9';
			ctx.beginPath();
			ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
			ctx.fill();
		}
	}

	return canvas.toDataURL('image/png');
}

@Component({
	selector: 'app-vanilla-wrappers-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#060914']" />

		@if (fisheyeEnabled()) {
			<ngts-fisheye [options]="fisheyeOptions()" />
		}

		<!-- Procedural lighting (zero external assets) -->
		<ngt-ambient-light [intensity]="0.65" color="#c7d2fe" />
		<ngt-directional-light [position]="[6, 8, 5]" [intensity]="2.2" color="#e0f2fe" />
		<ngt-point-light [position]="[-5, 3, 4]" [intensity]="14" [decay]="2" color="#22d3ee" />
		<ngt-point-light [position]="[5, -2, -4]" [intensity]="14" [decay]="2" color="#f43f5e" />

		<!-- 1. NgtsStars pulsing deep-space starfield -->
		<ngts-stars
			[options]="{
				count: 4000,
				radius: 70,
				depth: 45,
				fade: true,
				saturation: 0.4,
				speed: 1.2,
			}"
		/>

		<!-- 2. Custom shaderMaterial undulating aurora backdrop disc -->
		<ngt-mesh [position]="[0, -2.1, 0]" [rotation]="[-Math.PI / 2, 0, 0]">
			<ngt-plane-geometry *args="[15, 15, 72, 72]" />
			<ngt-aurora-wave-material #auroraMaterial [transparent]="true" [depthWrite]="false" [side]="DoubleSide" />
		</ngt-mesh>

		<!-- 3. Centerpiece rotating torus knot with NgtsOutlines -->
		<ngt-mesh #centerpiece [position]="[0, 0.25, 0]">
			<ngt-torus-knot-geometry *args="[1.0, 0.32, 160, 28]" />
			<ngt-mesh-standard-material
				color="#1e293b"
				[metalness]="0.72"
				[roughness]="0.22"
				emissive="#0f172a"
				[emissiveIntensity]="0.35"
			/>
			<ngts-outlines [options]="outlinesOptions()" />
		</ngt-mesh>

		<!-- 4. NgtsTrail luminous comet sweeping a Lissajous orbit -->
		<ngt-group #cometRig [position]="[0, 0.25, 0]">
			<ngts-trail [options]="trailOptions()">
				<ngt-mesh #comet>
					<ngt-sphere-geometry *args="[0.16, 20, 20]" />
					<ngt-mesh-basic-material [color]="trailColor()" />
				</ngt-mesh>
			</ngts-trail>
		</ngt-group>

		<!-- 5. NgtsSpriteAnimator floating procedural 8-frame energy sprite -->
		<ngt-group #spriteRig [position]="[-3.05, 0.85, 0.35]">
			<ngts-sprite-animator
				[textureImageURL]="spriteSheetUrl"
				[options]="spriteOptions()"
				(started)="onSpriteFrame($event)"
				(frame)="onSpriteFrame($event)"
			/>
		</ngt-group>

		<!-- 6. NgtsMeshDiscardMaterial invisible interactive hitbox inside wireframe cage -->
		<ngt-group #hitboxRig [position]="[3.05, 0.55, 0.35]">
			<ngt-mesh (pointerover)="onHitboxOver($event)" (pointerout)="onHitboxOut()" (click)="onHitboxClick($event)">
				<ngt-box-geometry *args="[1.28, 1.28, 1.28]" />
				<ngts-mesh-discard-material />
			</ngt-mesh>

			<ngt-mesh [raycast]="noRaycast">
				<ngt-box-geometry *args="[1.28, 1.28, 1.28]" />
				<ngt-mesh-basic-material
					[wireframe]="true"
					[color]="hitboxHovered() ? '#fbbf24' : '#38bdf8'"
					[transparent]="true"
					[opacity]="hitboxHovered() ? 0.95 : 0.65"
				/>
			</ngt-mesh>

			<ngt-mesh [scale]="hitboxHovered() ? 0.42 : 0.28" [raycast]="noRaycast">
				<ngt-octahedron-geometry *args="[0.7, 0]" />
				<ngt-mesh-standard-material
					[color]="hitboxHovered() ? '#f43f5e' : '#22d3ee'"
					[emissive]="hitboxHovered() ? '#f43f5e' : '#0891b2'"
					[emissiveIntensity]="hitboxHovered() ? 1.2 : 0.5"
					[roughness]="0.25"
					[metalness]="0.5"
				/>
			</ngt-mesh>
		</ngt-group>

		<ngts-orbit-controls
			[options]="{ makeDefault: true, enableDamping: true, minDistance: 3.5, maxDistance: 16 }"
		/>
	`,
	imports: [
		NgtArgs,
		NgtsFisheye,
		NgtsMeshDiscardMaterial,
		NgtsOrbitControls,
		NgtsOutlines,
		NgtsSpriteAnimator,
		NgtsStars,
		NgtsTrail,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'vanilla-wrappers-scene-graph' },
})
export class SceneGraph {
	protected readonly Math = Math;
	protected readonly DoubleSide = THREE.DoubleSide;
	protected readonly spriteSheetUrl = createEnergySpriteSheetDataUrl();
	protected readonly noRaycast = () => undefined;

	fisheyeEnabled = input(false);
	fisheyeZoom = input(0);
	outlinesScreenspace = input(false);
	outlinesColor = input<'#22d3ee' | '#ff6b81'>('#22d3ee');
	trailLocal = input(false);
	trailColor = input<'#38bdf8' | '#f472b6'>('#38bdf8');
	spritePlaying = input(true);
	spriteRestartToken = input(0);

	spriteFrameChange = output<number>();
	hitboxClick = output<void>();
	hitboxHoverChange = output<boolean>();

	protected hitboxHovered = signal(false);

	protected fisheyeOptions = computed(() => ({
		zoom: this.fisheyeZoom(),
		resolution: 512,
	}));

	protected outlinesOptions = computed(() => ({
		color: this.outlinesColor(),
		screenspace: this.outlinesScreenspace(),
		thickness: this.outlinesScreenspace() ? 4 : 0.055,
		angle: Math.PI,
	}));

	private readonly trailAttenuation = (width: number) => width * width;
	protected trailOptions = computed(() => ({
		width: 1.1,
		length: 7,
		decay: 1.1,
		local: this.trailLocal(),
		color: this.trailColor(),
		attenuation: this.trailAttenuation,
	}));

	protected spriteOptions = computed(() => ({
		numberOfFrames: 8,
		fps: 12,
		loop: true,
		autoPlay: true,
		asSprite: true,
		alphaTest: 0.01,
		play: this.spritePlaying(),
		pause: !this.spritePlaying(),
		scale: [1.65, 1.65, 1.65] as [number, number, number],
	}));

	private auroraMaterialRef = viewChild<ElementRef<AuroraWaveMaterialInstance>>('auroraMaterial');
	private centerpieceRef = viewChild<ElementRef<THREE.Mesh>>('centerpiece');
	private cometRigRef = viewChild<ElementRef<THREE.Group>>('cometRig');
	private cometRef = viewChild<ElementRef<THREE.Mesh>>('comet');
	private spriteRigRef = viewChild<ElementRef<THREE.Group>>('spriteRig');
	private hitboxRigRef = viewChild<ElementRef<THREE.Group>>('hitboxRig');
	private spriteAnimatorRef = viewChild(NgtsSpriteAnimator);

	private pulseStrength = 0;

	constructor() {
		extend({
			AuroraWaveMaterial,
			AmbientLight: THREE.AmbientLight,
			BoxGeometry: THREE.BoxGeometry,
			Color: THREE.Color,
			DirectionalLight: THREE.DirectionalLight,
			Group: THREE.Group,
			Mesh: THREE.Mesh,
			MeshBasicMaterial: THREE.MeshBasicMaterial,
			MeshStandardMaterial: THREE.MeshStandardMaterial,
			OctahedronGeometry: THREE.OctahedronGeometry,
			PlaneGeometry: THREE.PlaneGeometry,
			PointLight: THREE.PointLight,
			SphereGeometry: THREE.SphereGeometry,
			TorusKnotGeometry: THREE.TorusKnotGeometry,
		});

		effect(() => {
			const token = this.spriteRestartToken();
			if (token > 0) {
				untracked(() => {
					this.spriteAnimatorRef()?.restart();
					this.spriteFrameChange.emit(1);
				});
			}
		});

		inject(DestroyRef).onDestroy(() => {
			if (typeof document !== 'undefined' && this.hitboxHovered()) {
				document.body.style.cursor = 'auto';
			}
		});

		beforeRender(({ clock, delta }) => {
			const elapsed = clock.elapsedTime;
			this.pulseStrength = THREE.MathUtils.damp(this.pulseStrength, 0, 5, delta);

			const aurora = this.auroraMaterialRef()?.nativeElement;
			if (aurora) {
				aurora.uTime = elapsed;
				aurora.uPulse = this.pulseStrength;
			}

			const centerpiece = this.centerpieceRef()?.nativeElement;
			if (centerpiece) {
				centerpiece.rotation.x += delta * 0.35;
				centerpiece.rotation.y += delta * 0.55;
				centerpiece.scale.setScalar(1 + this.pulseStrength * 0.28);
			}

			const cometRig = this.cometRigRef()?.nativeElement;
			if (cometRig) {
				cometRig.rotation.z = Math.sin(elapsed * 0.45) * 0.28;
				cometRig.rotation.y = elapsed * 0.22;
			}

			const comet = this.cometRef()?.nativeElement;
			if (comet) {
				comet.position.set(
					Math.sin(elapsed * 1.3) * 2.45,
					Math.sin(elapsed * 2.6 + 0.5) * 0.85,
					Math.cos(elapsed * 1.3) * 2.15,
				);
			}

			const spriteRig = this.spriteRigRef()?.nativeElement;
			if (spriteRig) {
				spriteRig.position.y = 0.85 + Math.sin(elapsed * 1.8) * 0.2;
			}

			const hitboxRig = this.hitboxRigRef()?.nativeElement;
			if (hitboxRig) {
				const spin = this.hitboxHovered() ? 1.4 : 0.45;
				hitboxRig.rotation.x += delta * spin * 0.6;
				hitboxRig.rotation.y += delta * spin;
				hitboxRig.position.y = 0.55 + Math.cos(elapsed * 1.5) * 0.16;
			}
		});
	}

	protected onSpriteFrame(event: NgtsSpriteAnimatorEvent) {
		const displayedFrame = event.currentFrame > 0 ? Math.min(8, event.currentFrame) : 1;
		this.spriteFrameChange.emit(displayedFrame);
	}

	protected onHitboxOver(event: NgtThreeEvent<PointerEvent>) {
		event.stopPropagation();
		this.hitboxHovered.set(true);
		this.hitboxHoverChange.emit(true);
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'pointer';
		}
	}

	protected onHitboxOut() {
		this.hitboxHovered.set(false);
		this.hitboxHoverChange.emit(false);
		if (typeof document !== 'undefined') {
			document.body.style.cursor = 'auto';
		}
	}

	protected onHitboxClick(event: NgtThreeEvent<MouseEvent>) {
		event.stopPropagation();
		this.pulseStrength = 1;
		this.hitboxClick.emit();
	}
}
