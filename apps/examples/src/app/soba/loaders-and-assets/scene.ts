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
	viewChild,
} from '@angular/core';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { NgtsScreenQuad, NgtsSVG, NgtsSVGOptions } from 'angular-three-soba/abstractions';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { cubeTextureResource, NgtsCubeTextureFiles, videoTextureResource } from 'angular-three-soba/loaders';
import * as THREE from 'three';

type CapturableCanvas = HTMLCanvasElement & {
	captureStream?: (frameRequestRate?: number) => MediaStream;
};

const backdropVertexShader = /* glsl */ `
	varying vec2 vUv;

	void main() {
		vUv = uv;
		gl_Position = vec4(position.xy, 0.0, 1.0);
	}
`;

const backdropFragmentShader = /* glsl */ `
	uniform float uTime;
	varying vec2 vUv;

	void main() {
		vec2 p = vUv * 2.0 - 1.0;
		float radial = length(p * vec2(1.0, 0.85));
		float pulse = 0.5 + 0.5 * sin(p.x * 1.6 - p.y * 1.3 + uTime * 0.25);

		vec3 obsidian = vec3(0.02, 0.032, 0.075);
		vec3 slate = vec3(0.055, 0.095, 0.185);
		vec3 cyanGlow = vec3(0.04, 0.24, 0.34);
		vec3 roseGlow = vec3(0.22, 0.07, 0.18);

		vec3 color = mix(slate, obsidian, smoothstep(0.0, 1.25, radial));
		color += cyanGlow * (0.34 * (1.0 - smoothstep(0.0, 1.15, length(p - vec2(-0.55, 0.3)))));
		color += roseGlow * (0.32 * (1.0 - smoothstep(0.0, 1.15, length(p - vec2(0.55, -0.2)))));
		color += vec3(0.02, 0.04, 0.07) * pulse * (1.0 - smoothstep(0.2, 1.35, radial));

		gl_FragColor = vec4(color, 1.0);
	}
`;

const EMBLEM_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
	<circle cx="100" cy="100" r="88" fill="#0f172a" stroke="#38bdf8" stroke-width="5" />
	<polygon points="100,20 170,60 170,140 100,180 30,140 30,60" fill="#1e293b" stroke="#6366f1" stroke-width="4" />
	<path d="M 100 36 C 140 36 164 64 164 100 C 164 136 140 164 100 164 C 60 164 36 136 36 100 C 36 64 60 36 100 36 Z" fill="#312e81" stroke="#818cf8" stroke-width="3.5" />
	<polygon points="100,42 150,130 50,130" fill="#f43f5e" stroke="#fda4af" stroke-width="4" />
	<polygon points="100,156 142,80 58,80" fill="#06b6d4" stroke="#cffafe" stroke-width="3.5" />
	<circle cx="100" cy="102" r="22" fill="#0f172a" stroke="#f59e0b" stroke-width="4" />
	<circle cx="100" cy="102" r="9" fill="#f8fafc" stroke="#38bdf8" stroke-width="2.5" />
</svg>
`;

interface StudioCubeFaceSpec {
	top: string;
	bottom: string;
	strip: string;
	stripY: number;
	stripHeight: number;
}

const STUDIO_CUBE_FACES: readonly [
	StudioCubeFaceSpec,
	StudioCubeFaceSpec,
	StudioCubeFaceSpec,
	StudioCubeFaceSpec,
	StudioCubeFaceSpec,
	StudioCubeFaceSpec,
] = [
	{ top: '#0c4a6e', bottom: '#082f49', strip: '#38bdf8', stripY: 72, stripHeight: 46 },
	{ top: '#581c87', bottom: '#3b0764', strip: '#f43f5e', stripY: 96, stripHeight: 44 },
	{ top: '#e2e8f0', bottom: '#64748b', strip: '#ffffff', stripY: 64, stripHeight: 128 },
	{ top: '#1e293b', bottom: '#020617', strip: '#334155', stripY: 112, stripHeight: 24 },
	{ top: '#312e81', bottom: '#1e1b4b', strip: '#a5b4fc', stripY: 60, stripHeight: 54 },
	{ top: '#78350f', bottom: '#451a03', strip: '#fbbf24', stripY: 88, stripHeight: 38 },
];

let cachedStudioCubeFaces: NgtsCubeTextureFiles | null = null;

function getStudioCubeFaces(): NgtsCubeTextureFiles | null {
	if (cachedStudioCubeFaces) return cachedStudioCubeFaces;
	if (typeof document === 'undefined') return null;

	const size = 256;
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	const urls = STUDIO_CUBE_FACES.map((face) => {
		const gradient = ctx.createLinearGradient(0, 0, 0, size);
		gradient.addColorStop(0, face.top);
		gradient.addColorStop(1, face.bottom);
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, size, size);

		// studio softbox light strips for crisp metallic specular bands
		ctx.fillStyle = face.strip;
		ctx.fillRect(28, face.stripY, size - 56, face.stripHeight);

		ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
		ctx.fillRect(48, face.stripY + 8, size - 96, Math.max(8, face.stripHeight * 0.35));

		// subtle architectural ribs
		ctx.strokeStyle = 'rgba(248, 250, 252, 0.14)';
		ctx.lineWidth = 2;
		for (let i = 32; i < size; i += 64) {
			ctx.beginPath();
			ctx.moveTo(i, 0);
			ctx.lineTo(i, size);
			ctx.stroke();
		}

		return canvas.toDataURL('image/png');
	});

	cachedStudioCubeFaces = urls as unknown as NgtsCubeTextureFiles;
	return cachedStudioCubeFaces;
}

function drawTelemetryFrame(ctx: CanvasRenderingContext2D, width: number, height: number, timeSec: number) {
	ctx.fillStyle = '#040814';
	ctx.fillRect(0, 0, width, height);

	// telemetry grid
	ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
	ctx.lineWidth = 1;
	for (let x = 32; x < width; x += 32) {
		ctx.beginPath();
		ctx.moveTo(x, 0);
		ctx.lineTo(x, height);
		ctx.stroke();
	}
	for (let y = 32; y < height; y += 32) {
		ctx.beginPath();
		ctx.moveTo(0, y);
		ctx.lineTo(width, y);
		ctx.stroke();
	}

	// live oscillating waveforms on the left
	const waveLeft = 24;
	const waveWidth = width * 0.56;
	const midY = height * 0.56;
	const channels = [
		{ color: '#22d3ee', amp: 44, freq: 0.032, speed: 2.8, phase: 0 },
		{ color: '#f43f5e', amp: 28, freq: 0.048, speed: -3.5, phase: 1.3 },
	];

	for (const ch of channels) {
		ctx.strokeStyle = ch.color;
		ctx.lineWidth = 3;
		ctx.beginPath();
		for (let dx = 0; dx <= waveWidth; dx += 4) {
			const norm = dx / waveWidth;
			const envelope = Math.sin(norm * Math.PI);
			const y = midY + Math.sin(dx * ch.freq + timeSec * ch.speed + ch.phase) * ch.amp * envelope;
			if (dx === 0) ctx.moveTo(waveLeft + dx, y);
			else ctx.lineTo(waveLeft + dx, y);
		}
		ctx.stroke();
	}

	// animated radar scope on the right
	const cx = width * 0.8;
	const cy = height * 0.54;
	const radius = 64;
	ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
	ctx.lineWidth = 2;
	for (const factor of [1, 0.66, 0.33]) {
		ctx.beginPath();
		ctx.arc(cx, cy, radius * factor, 0, Math.PI * 2);
		ctx.stroke();
	}

	const sweep = timeSec * 2.1;
	ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
	ctx.beginPath();
	ctx.moveTo(cx, cy);
	ctx.arc(cx, cy, radius, sweep - 0.55, sweep);
	ctx.closePath();
	ctx.fill();

	ctx.strokeStyle = '#34d399';
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.moveTo(cx, cy);
	ctx.lineTo(cx + Math.cos(sweep) * radius, cy + Math.sin(sweep) * radius);
	ctx.stroke();

	// radar blip
	const blipAngle = sweep - 0.32;
	const blipR = radius * (0.45 + 0.3 * Math.sin(timeSec * 1.4));
	ctx.fillStyle = '#fde68a';
	ctx.beginPath();
	ctx.arc(cx + Math.cos(blipAngle) * blipR, cy + Math.sin(blipAngle) * blipR, 4, 0, Math.PI * 2);
	ctx.fill();

	// header readout
	ctx.fillStyle = '#38bdf8';
	ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
	ctx.textAlign = 'left';
	ctx.fillText('VIDEOTEXTURE // CAPTURE STREAM', 24, 34);

	ctx.fillStyle = '#94a3b8';
	ctx.font = '500 12px ui-monospace, SFMono-Regular, monospace';
	ctx.fillText(`WAVEFORM + RADAR · T+${timeSec.toFixed(1)}s`, 24, 54);

	// crisp screen border
	ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
	ctx.lineWidth = 4;
	ctx.strokeRect(4, 4, width - 8, height - 8);
}

@Component({
	selector: 'app-loaders-and-assets-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#050814']" />

		<!-- procedural studio gradient backdrop -->
		<ngts-screen-quad [options]="{ renderOrder: -1 }">
			<ngt-shader-material
				#backdropMaterial
				[vertexShader]="backdropVertexShader"
				[fragmentShader]="backdropFragmentShader"
				[uniforms]="backdropUniforms"
				[depthWrite]="false"
				[depthTest]="false"
			/>
		</ngts-screen-quad>

		<!-- studio lighting -->
		<ngt-ambient-light [intensity]="0.45" color="#cbd5e1" />
		<ngt-directional-light [position]="[6, 9, 6]" [intensity]="2.1" color="#f8fafc" />
		<ngt-point-light [position]="[-5, 3, 4]" [intensity]="14" [decay]="2" color="#22d3ee" />
		<ngt-point-light [position]="[5, -1, 4]" [intensity]="12" [decay]="2" color="#f43f5e" />

		<ngts-orbit-controls
			[options]="{ makeDefault: true, enableDamping: true, minDistance: 3.4, maxDistance: 12, maxPolarAngle: 1.95 }"
		/>

		<!-- exportable studio stage containing hero PBR meshes and NgtsSVG planar emblem -->
		<ngt-group #exportStage name="SobaLoadersStage">
			<!-- center station: cubeTextureResource reflective torus knot + orbiting chrome sphere -->
			<ngt-group name="HeroReflectiveStation" [position.y]="0.12">
				<ngt-mesh name="HeroPedestal" [position.y]="-1.42">
					<ngt-cylinder-geometry *args="[1.18, 1.35, 0.24, 48]" />
					<ngt-mesh-standard-material color="#1e293b" [metalness]="0.78" [roughness]="0.28" />
				</ngt-mesh>

				<ngt-mesh #heroKnot name="ReflectiveTorusKnot" [position.y]="0.1">
					<ngt-torus-knot-geometry *args="[0.72, 0.22, 160, 28]" />
					<ngt-mesh-standard-material
						#knotMaterial
						color="#f8fafc"
						[metalness]="0.96"
						[roughness]="roughness()"
						[envMap]="cubeTexture.value() ?? null"
						[envMapIntensity]="envIntensity()"
					/>
				</ngt-mesh>

				<ngt-group #satelliteOrbit [position.y]="0.1">
					<ngt-mesh name="ReflectiveSatellite" [position]="[1.32, 0.35, 0]">
						<ngt-sphere-geometry *args="[0.22, 32, 32]" />
						<ngt-mesh-standard-material
							#satelliteMaterial
							color="#e0f2fe"
							[metalness]="0.98"
							[roughness]="roughness()"
							[envMap]="cubeTexture.value() ?? null"
							[envMapIntensity]="envIntensity()"
						/>
					</ngt-mesh>
				</ngt-group>
			</ngt-group>

			<!-- left station: NgtsSVG multi-layer geometric emblem -->
			<ngt-group name="SvgEmblemStation" [position]="[-2.75, 0.12, 0.25]" [rotation.y]="0.32">
				<ngt-mesh name="SvgPedestal" [position.y]="-1.42">
					<ngt-cylinder-geometry *args="[0.85, 0.98, 0.22, 36]" />
					<ngt-mesh-standard-material color="#1e293b" [metalness]="0.72" [roughness]="0.32" />
				</ngt-mesh>

				<ngt-mesh name="SvgBackingPlate" [position.z]="-0.08">
					<ngt-box-geometry *args="[2.28, 2.28, 0.08]" />
					<ngt-mesh-standard-material color="#0f172a" [metalness]="0.68" [roughness]="0.3" />
				</ngt-mesh>

				<ngts-svg [src]="svgSource" [options]="svgOptions()" />
			</ngt-group>
		</ngt-group>

		<!-- right station: live videoTextureResource procedural canvas stream monitor -->
		<ngt-group [position]="[2.75, 0.12, 0.25]" [rotation.y]="-0.32">
			<ngt-mesh [position.y]="-1.42">
				<ngt-cylinder-geometry *args="[0.85, 0.98, 0.22, 36]" />
				<ngt-mesh-standard-material color="#1e293b" [metalness]="0.72" [roughness]="0.32" />
			</ngt-mesh>

			<ngt-mesh [position.y]="-0.94">
				<ngt-cylinder-geometry *args="[0.07, 0.09, 0.78, 16]" />
				<ngt-mesh-standard-material color="#334155" [metalness]="0.8" [roughness]="0.25" />
			</ngt-mesh>

			<!-- monitor bezel chassis -->
			<ngt-mesh [position.z]="-0.06">
				<ngt-box-geometry *args="[2.58, 1.54, 0.1]" />
				<ngt-mesh-standard-material color="#0f172a" [metalness]="0.75" [roughness]="0.26" />
			</ngt-mesh>

			<!-- live procedural VideoTexture screen -->
			<ngt-mesh [position.z]="0.005">
				<ngt-plane-geometry *args="[2.4, 1.35]" />
				@if (videoTexture.value(); as tex) {
					<ngt-mesh-basic-material [map]="tex" [toneMapped]="false" />
				} @else {
					<ngt-mesh-basic-material color="#0f172a" />
				}
			</ngt-mesh>
		</ngt-group>

		<!-- studio floor accent ring & grid -->
		<ngt-mesh [position.y]="-1.53" [rotation.x]="-Math.PI / 2">
			<ngt-ring-geometry *args="[1.5, 4.4, 64]" />
			<ngt-mesh-basic-material color="#38bdf8" transparent [opacity]="0.07" [side]="DoubleSide" />
		</ngt-mesh>
		<ngt-grid-helper *args="[14, 28, '#1e293b', '#0f172a']" [position.y]="-1.54" />
	`,
	imports: [NgtArgs, NgtsOrbitControls, NgtsScreenQuad, NgtsSVG],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SceneGraph {
	protected readonly Math = Math;
	protected readonly DoubleSide = THREE.DoubleSide;
	protected readonly backdropVertexShader = backdropVertexShader;
	protected readonly backdropFragmentShader = backdropFragmentShader;
	protected readonly backdropUniforms = { uTime: { value: 0 } };
	protected readonly svgSource = { svg: EMBLEM_SVG };

	svgDepth = input<'renderOrder' | 'offset'>('renderOrder');
	skipFills = input(false);
	skipStrokes = input(false);
	roughness = input(0.08);
	envIntensity = input(1.35);
	videoPaused = input(false);

	exportTargetChange = output<THREE.Group | null>();

	private readonly destroyRef = inject(DestroyRef);
	private readonly studioFaces = getStudioCubeFaces();
	protected readonly cubeTexture = cubeTextureResource(() => this.studioFaces, {
		colorSpace: THREE.SRGBColorSpace,
	});

	private readonly videoStream = this.createTelemetryStream();
	protected readonly videoTexture = videoTextureResource(() => this.videoStream, {
		muted: true,
		loop: true,
		playsInline: true,
		start: true,
	});

	protected svgOptions = computed<Partial<NgtsSVGOptions>>(() => ({
		depth: this.svgDepth(),
		skipFills: this.skipFills(),
		skipStrokes: this.skipStrokes(),
		scale: 0.01,
		position: [-1, 1, 0.02],
	}));

	private backdropMaterialRef = viewChild<ElementRef<THREE.ShaderMaterial>>('backdropMaterial');
	private exportStageRef = viewChild<ElementRef<THREE.Group>>('exportStage');
	private heroKnotRef = viewChild<ElementRef<THREE.Mesh>>('heroKnot');
	private satelliteOrbitRef = viewChild<ElementRef<THREE.Group>>('satelliteOrbit');
	private knotMaterialRef = viewChild<ElementRef<THREE.MeshStandardMaterial>>('knotMaterial');
	private satelliteMaterialRef = viewChild<ElementRef<THREE.MeshStandardMaterial>>('satelliteMaterial');

	constructor() {
		extend({
			AmbientLight: THREE.AmbientLight,
			BoxGeometry: THREE.BoxGeometry,
			Color: THREE.Color,
			CylinderGeometry: THREE.CylinderGeometry,
			DirectionalLight: THREE.DirectionalLight,
			GridHelper: THREE.GridHelper,
			Group: THREE.Group,
			Mesh: THREE.Mesh,
			MeshBasicMaterial: THREE.MeshBasicMaterial,
			MeshStandardMaterial: THREE.MeshStandardMaterial,
			PlaneGeometry: THREE.PlaneGeometry,
			PointLight: THREE.PointLight,
			RingGeometry: THREE.RingGeometry,
			ShaderMaterial: THREE.ShaderMaterial,
			SphereGeometry: THREE.SphereGeometry,
			TorusKnotGeometry: THREE.TorusKnotGeometry,
		});

		effect(() => {
			this.exportTargetChange.emit(this.exportStageRef()?.nativeElement ?? null);
		});

		// recompile reflective PBR shaders once the async procedural cubemap resolves
		effect(() => {
			const envMap = this.cubeTexture.value();
			if (!envMap) return;
			for (const mat of [this.knotMaterialRef()?.nativeElement, this.satelliteMaterialRef()?.nativeElement]) {
				if (mat) {
					mat.envMap = envMap;
					mat.needsUpdate = true;
				}
			}
		});

		this.destroyRef.onDestroy(() => {
			this.exportTargetChange.emit(null);
		});

		beforeRender(({ clock, delta }) => {
			const backdrop = this.backdropMaterialRef()?.nativeElement;
			if (backdrop) {
				backdrop.uniforms['uTime'].value = clock.elapsedTime;
			}

			const knot = this.heroKnotRef()?.nativeElement;
			if (knot) {
				knot.rotation.x += delta * 0.28;
				knot.rotation.y += delta * 0.46;
			}

			const orbit = this.satelliteOrbitRef()?.nativeElement;
			if (orbit) {
				orbit.rotation.y -= delta * 0.7;
			}
		});
	}

	private createTelemetryStream(): MediaStream | null {
		if (typeof document === 'undefined') return null;

		const canvas = document.createElement('canvas') as CapturableCanvas;
		canvas.width = 512;
		canvas.height = 288;

		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		// draw initial frame before captureStream to avoid Firefox/Safari uninitialized canvas errors
		drawTelemetryFrame(ctx, canvas.width, canvas.height, 0);

		if (typeof canvas.captureStream !== 'function') {
			return null;
		}

		const stream = canvas.captureStream(30);
		let rafId = 0;
		let disposed = false;
		let elapsedSec = 0;
		let lastTimestamp = performance.now();

		const tick = (now: number) => {
			if (disposed) return;
			const dt = Math.min(0.1, (now - lastTimestamp) / 1000);
			lastTimestamp = now;

			if (!this.videoPaused()) {
				elapsedSec += dt;
				drawTelemetryFrame(ctx, canvas.width, canvas.height, elapsedSec);
			}

			rafId = requestAnimationFrame(tick);
		};

		rafId = requestAnimationFrame(tick);

		this.destroyRef.onDestroy(() => {
			disposed = true;
			cancelAnimationFrame(rafId);
			stream.getTracks().forEach((track) => track.stop());
		});

		return stream;
	}
}
