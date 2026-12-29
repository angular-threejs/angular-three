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
	viewChild,
} from '@angular/core';
import { Meta } from '@storybook/angular';
import { beforeRender, extend, NgtArgs } from 'angular-three';
import { cubeTextureResource, NgtsCubeTextureFiles, videoTextureResource } from 'angular-three-soba/loaders';
import * as THREE from 'three';
import {
	AmbientLight,
	BoxGeometry,
	CylinderGeometry,
	DirectionalLight,
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshStandardMaterial,
	PointLight,
	ShaderMaterial,
	SphereGeometry,
	TorusGeometry,
} from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

type CapturableCanvas = HTMLCanvasElement & {
	captureStream?: (frameRequestRate?: number) => MediaStream;
};

interface CubeFaceSpec {
	label: string;
	subtitle: string;
	top: string;
	bottom: string;
	accent: string;
}

const CUBE_FACE_SPECS: readonly [
	CubeFaceSpec,
	CubeFaceSpec,
	CubeFaceSpec,
	CubeFaceSpec,
	CubeFaceSpec,
	CubeFaceSpec,
] = [
	{ label: '+X', subtitle: 'RIGHT', top: '#0c4a6e', bottom: '#082f49', accent: '#38bdf8' },
	{ label: '-X', subtitle: 'LEFT', top: '#701a75', bottom: '#3b0764', accent: '#f472b6' },
	{ label: '+Y', subtitle: 'TOP', top: '#334155', bottom: '#1e293b', accent: '#f8fafc' },
	{ label: '-Y', subtitle: 'BOTTOM', top: '#0f172a', bottom: '#020617', accent: '#64748b' },
	{ label: '+Z', subtitle: 'FRONT', top: '#312e81', bottom: '#1e1b4b', accent: '#818cf8' },
	{ label: '-Z', subtitle: 'BACK', top: '#78350f', bottom: '#451a03', accent: '#fbbf24' },
];

let cachedProceduralCubeFaces: NgtsCubeTextureFiles | null = null;

function getProceduralCubeFaces(): NgtsCubeTextureFiles | null {
	if (cachedProceduralCubeFaces) return cachedProceduralCubeFaces;
	if (typeof document === 'undefined') return null;

	const size = 256;
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	const urls = CUBE_FACE_SPECS.map((face) => {
		const gradient = ctx.createLinearGradient(0, 0, 0, size);
		gradient.addColorStop(0, face.top);
		gradient.addColorStop(1, face.bottom);
		ctx.fillStyle = gradient;
		ctx.fillRect(0, 0, size, size);

		// studio panel grid lines
		ctx.strokeStyle = 'rgba(248, 250, 252, 0.14)';
		ctx.lineWidth = 1;
		for (let i = 32; i < size; i += 32) {
			ctx.beginPath();
			ctx.moveTo(i, 0);
			ctx.lineTo(i, size);
			ctx.stroke();
			ctx.beginPath();
			ctx.moveTo(0, i);
			ctx.lineTo(size, i);
			ctx.stroke();
		}

		// crisp specular softbox border for sharp metallic reflections
		ctx.strokeStyle = face.accent;
		ctx.lineWidth = 6;
		ctx.strokeRect(14, 14, size - 28, size - 28);

		ctx.fillStyle = face.accent;
		ctx.fillRect(48, 26, size - 96, 10);
		ctx.fillRect(48, size - 36, size - 96, 10);

		ctx.fillStyle = '#f8fafc';
		ctx.font = '700 64px ui-monospace, SFMono-Regular, monospace';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(face.label, size / 2, size / 2 - 10);

		ctx.fillStyle = face.accent;
		ctx.font = '600 18px system-ui, sans-serif';
		ctx.fillText(face.subtitle, size / 2, size / 2 + 42);

		return canvas.toDataURL('image/png');
	});

	cachedProceduralCubeFaces = urls as unknown as NgtsCubeTextureFiles;
	return cachedProceduralCubeFaces;
}

const skyboxVertexShader = /* glsl */ `
	varying vec3 vWorldDirection;

	void main() {
		vWorldDirection = position;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const skyboxFragmentShader = /* glsl */ `
	uniform samplerCube tCube;
	varying vec3 vWorldDirection;

	void main() {
		gl_FragColor = textureCube(tCube, normalize(vWorldDirection));
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
	}
`;

function drawVideoFrame(ctx: CanvasRenderingContext2D, width: number, height: number, timeSec: number) {
	ctx.fillStyle = '#050814';
	ctx.fillRect(0, 0, width, height);

	// subtle telemetry grid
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

	// dual animated harmonic waveforms
	const midY = height * 0.52;
	const waves = [
		{ color: '#22d3ee', amp: 46, freq: 0.022, speed: 2.6, phase: 0 },
		{ color: '#f43f5e', amp: 30, freq: 0.036, speed: -3.4, phase: 1.4 },
		{ color: '#a78bfa', amp: 18, freq: 0.052, speed: 4.2, phase: 2.8 },
	];

	for (const wave of waves) {
		ctx.strokeStyle = wave.color;
		ctx.lineWidth = 3;
		ctx.beginPath();
		for (let x = 24; x <= width - 24; x += 4) {
			const norm = (x - 24) / (width - 48);
			const envelope = Math.sin(norm * Math.PI);
			const y = midY + Math.sin(x * wave.freq + timeSec * wave.speed + wave.phase) * wave.amp * envelope;
			if (x === 24) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();
	}

	// rotating radar dial in top-right corner
	const rx = width - 64;
	const ry = 58;
	const radius = 32;
	ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
	ctx.lineWidth = 2;
	ctx.beginPath();
	ctx.arc(rx, ry, radius, 0, Math.PI * 2);
	ctx.stroke();
	ctx.beginPath();
	ctx.arc(rx, ry, radius * 0.55, 0, Math.PI * 2);
	ctx.stroke();

	const sweepAngle = timeSec * 2.2;
	ctx.strokeStyle = '#34d399';
	ctx.lineWidth = 2.5;
	ctx.beginPath();
	ctx.moveTo(rx, ry);
	ctx.lineTo(rx + Math.cos(sweepAngle) * radius, ry + Math.sin(sweepAngle) * radius);
	ctx.stroke();

	// crisp header telemetry bar
	ctx.fillStyle = '#22d3ee';
	ctx.font = '700 15px ui-monospace, SFMono-Regular, monospace';
	ctx.textAlign = 'left';
	ctx.fillText('LIVE CANVAS STREAM // 30 FPS', 24, 34);

	ctx.fillStyle = '#94a3b8';
	ctx.font = '500 13px ui-monospace, SFMono-Regular, monospace';
	ctx.fillText(`T+${timeSec.toFixed(2)}s`, 24, 56);

	// border accent
	ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
	ctx.lineWidth = 4;
	ctx.strokeRect(4, 4, width - 8, height - 8);
}

@Component({
	template: `
		@if (showSkybox() && cubeTexture.value()) {
			<ngt-mesh>
				<ngt-box-geometry *args="[22, 22, 22]" />
				<ngt-shader-material
					[vertexShader]="skyboxVertexShader"
					[fragmentShader]="skyboxFragmentShader"
					[uniforms]="skyboxUniforms()"
					[side]="BackSide"
					[depthWrite]="false"
				/>
			</ngt-mesh>
		}

		<ngt-ambient-light [intensity]="0.4" />
		<ngt-directional-light [position]="[5, 7, 5]" [intensity]="1.8" color="#f8fafc" />

		<ngt-group #heroGroup>
			<ngt-mesh>
				<ngt-sphere-geometry *args="[1.35, 64, 64]" />
				<ngt-mesh-standard-material
					#sphereMaterial
					color="#f8fafc"
					[metalness]="metalness()"
					[roughness]="roughness()"
					[envMap]="cubeTexture.value() ?? null"
					[envMapIntensity]="envMapIntensity()"
				/>
			</ngt-mesh>

			<ngt-mesh [rotation.x]="Math.PI / 2.6">
				<ngt-torus-geometry *args="[2.05, 0.08, 24, 96]" />
				<ngt-mesh-standard-material
					#ringMaterial
					color="#e2e8f0"
					[metalness]="metalness()"
					[roughness]="roughness()"
					[envMap]="cubeTexture.value() ?? null"
					[envMapIntensity]="envMapIntensity()"
				/>
			</ngt-mesh>
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class CubeTextureStory {
	protected readonly Math = Math;
	protected readonly BackSide = THREE.BackSide;
	protected readonly skyboxVertexShader = skyboxVertexShader;
	protected readonly skyboxFragmentShader = skyboxFragmentShader;

	metalness = input(1);
	roughness = input(0.06);
	envMapIntensity = input(1.25);
	showSkybox = input(true);

	private readonly faces = getProceduralCubeFaces();
	protected readonly cubeTexture = cubeTextureResource(() => this.faces, {
		colorSpace: THREE.SRGBColorSpace,
	});

	protected skyboxUniforms = computed(() => ({
		tCube: { value: this.cubeTexture.value() ?? null },
	}));

	private heroGroupRef = viewChild<ElementRef<THREE.Group>>('heroGroup');
	private sphereMaterialRef = viewChild<ElementRef<THREE.MeshStandardMaterial>>('sphereMaterial');
	private ringMaterialRef = viewChild<ElementRef<THREE.MeshStandardMaterial>>('ringMaterial');

	constructor() {
		extend({
			AmbientLight,
			BoxGeometry,
			DirectionalLight,
			Group,
			Mesh,
			MeshStandardMaterial,
			ShaderMaterial,
			SphereGeometry,
			TorusGeometry,
		});

		// recompile PBR shaders once the async data-URL cubemap resolves
		effect(() => {
			const envMap = this.cubeTexture.value();
			if (!envMap) return;
			for (const mat of [this.sphereMaterialRef()?.nativeElement, this.ringMaterialRef()?.nativeElement]) {
				if (mat) {
					mat.envMap = envMap;
					mat.needsUpdate = true;
				}
			}
		});

		beforeRender(({ delta }) => {
			const group = this.heroGroupRef()?.nativeElement;
			if (group) {
				group.rotation.y += delta * 0.4;
			}
		});
	}
}

@Component({
	template: `
		<ngt-ambient-light [intensity]="0.6" />
		<ngt-point-light [position]="[4, 4, 5]" [intensity]="16" [decay]="2" color="#38bdf8" />

		<ngt-group #displayGroup>
			<!-- curved outer bezel behind the video surface -->
			<ngt-mesh [position.z]="-3.24">
				<ngt-cylinder-geometry *args="[3.22, 3.22, 2.08, 48, 1, true, -0.58, 1.16]" />
				<ngt-mesh-standard-material
					color="#1e293b"
					[metalness]="0.7"
					[roughness]="0.28"
					[side]="DoubleSide"
				/>
			</ngt-mesh>

			<!-- curved video display plane -->
			<ngt-mesh [position.z]="-3.2">
				<ngt-cylinder-geometry *args="[3.2, 3.2, 1.92, 48, 1, true, -0.55, 1.1]" />
				@if (videoTexture.value(); as tex) {
					<ngt-mesh-basic-material [map]="tex" [side]="DoubleSide" [toneMapped]="false" />
				} @else {
					<ngt-mesh-basic-material color="#0f172a" [side]="DoubleSide" />
				}
			</ngt-mesh>
		</ngt-group>
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class VideoTextureStory {
	protected readonly DoubleSide = THREE.DoubleSide;

	rotationSpeed = input(0.45);
	paused = input(false);

	private readonly destroyRef = inject(DestroyRef);
	private readonly stream = this.createProceduralStream();

	protected readonly videoTexture = videoTextureResource(() => this.stream, {
		muted: true,
		loop: true,
		playsInline: true,
		start: true,
	});

	private displayGroupRef = viewChild<ElementRef<THREE.Group>>('displayGroup');

	constructor() {
		extend({ AmbientLight, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight });

		beforeRender(({ clock }) => {
			const group = this.displayGroupRef()?.nativeElement;
			if (group && !this.paused()) {
				group.rotation.y = Math.sin(clock.elapsedTime * this.rotationSpeed()) * 0.45;
			}
		});
	}

	private createProceduralStream(): MediaStream | null {
		if (typeof document === 'undefined') return null;

		const canvas = document.createElement('canvas') as CapturableCanvas;
		canvas.width = 512;
		canvas.height = 288;

		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		// draw initial frame before captureStream to satisfy Firefox/Safari state checks
		drawVideoFrame(ctx, canvas.width, canvas.height, 0);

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

			if (!this.paused()) {
				elapsedSec += dt;
				drawVideoFrame(ctx, canvas.width, canvas.height, elapsedSec);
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

export default {
	title: 'Loaders/Loaders & Assets',
	decorators: storyDecorators(),
} as Meta;

export const CubeTexture = storyObject(CubeTextureStory, {
	background: '#050814',
	lights: false,
	camera: { position: [0, 0.7, 5.2], fov: 48 },
	argsOptions: {
		metalness: number(1, { range: true, min: 0, max: 1, step: 0.05 }),
		roughness: number(0.06, { range: true, min: 0, max: 0.6, step: 0.02 }),
		envMapIntensity: number(1.25, { range: true, min: 0.2, max: 2.5, step: 0.05 }),
		showSkybox: true,
	},
});

export const VideoTexture = storyObject(VideoTextureStory, {
	background: '#050814',
	lights: false,
	camera: { position: [0, 0.25, 4.6], fov: 48 },
	argsOptions: {
		rotationSpeed: number(0.45, { range: true, min: 0, max: 2, step: 0.05 }),
		paused: false,
	},
});
