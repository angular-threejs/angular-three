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
	viewChild,
} from '@angular/core';
import { beforeRender, extend, injectStore, NgtArgs } from 'angular-three';
import {
	NgtsClone,
	NgtsCloneOptions,
	NgtsImage,
	NgtsImageOptions,
	NgtsRoundedBoxGeometry,
	NgtsScreenQuad,
	NgtsScreenSizer,
	NgtsScreenSpace,
} from 'angular-three-soba/abstractions';
import { NgtsOrthographicCamera } from 'angular-three-soba/cameras';
import { NgtsPresentationControls, NgtsPresentationControlsOptions } from 'angular-three-soba/controls';
import { aspect, cursor } from 'angular-three-soba/misc';
import { injectPerformanceMonitor, meshBounds, NgtsPerformanceMonitor } from 'angular-three-soba/performances';
import { NgtsHUD, NgtsResize, NgtsResizeOptions } from 'angular-three-soba/staging';
import * as THREE from 'three';

export interface CoreErgonomicsPerfSnapshot {
	fps: number;
	factor: number;
}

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
		float sweep = 0.5 + 0.5 * sin(p.x * 1.8 - p.y * 1.4 + uTime * 0.25);

		vec3 obsidian = vec3(0.02, 0.032, 0.075);
		vec3 slate = vec3(0.055, 0.095, 0.185);
		vec3 cyanGlow = vec3(0.04, 0.22, 0.32);
		vec3 violetGlow = vec3(0.16, 0.08, 0.28);

		vec3 base = mix(slate, obsidian, smoothstep(0.0, 1.25, radial));
		base += cyanGlow * (0.35 * (1.0 - smoothstep(0.0, 1.15, length(p - vec2(-0.55, 0.35)))));
		base += violetGlow * (0.35 * (1.0 - smoothstep(0.0, 1.2, length(p - vec2(0.55, -0.25)))));
		base += vec3(0.02, 0.04, 0.07) * sweep * (1.0 - smoothstep(0.2, 1.35, radial));

		gl_FragColor = vec4(base, 1.0);
	}
`;

function createStudioCardTexture(width = 256, height = 160): THREE.DataTexture {
	const data = new Uint8Array(width * height * 4);

	for (let y = 0; y < height; y++) {
		const v = y / (height - 1);
		for (let x = 0; x < width; x++) {
			const u = x / (width - 1);
			const idx = (y * width + x) * 4;

			let r = 18 + u * 185 * (1 - v * 0.35) + v * 58;
			let g = 36 + (1 - Math.abs(u - 0.45) * 1.3) * 175 + v * 30;
			let b = 88 + (1 - u) * 155 + v * 72;

			const gx = Math.abs(((u * 10) % 1) - 0.5) > 0.475;
			const gy = Math.abs(((v * 6) % 1) - 0.5) > 0.475;
			if (gx || gy) {
				r += 32;
				g += 44;
				b += 56;
			}

			const dx = (u - 0.5) * (width / height);
			const dy = v - 0.5;
			const dist = Math.hypot(dx, dy);
			if (Math.abs(dist - 0.3) < 0.018 || Math.abs(dist - 0.16) < 0.014) {
				r = 244;
				g = 248;
				b = 255;
			}

			data[idx] = Math.min(255, Math.max(0, Math.round(r)));
			data[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
			data[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
			data[idx + 3] = 255;
		}
	}

	const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
	texture.colorSpace = THREE.SRGBColorSpace;
	texture.magFilter = THREE.LinearFilter;
	texture.minFilter = THREE.LinearFilter;
	texture.needsUpdate = true;
	return texture;
}

function createBeaconPrototype(): { group: THREE.Group; dispose: () => void } {
	const group = new THREE.Group();
	const geometries: THREE.BufferGeometry[] = [];
	const materials: THREE.Material[] = [];

	const baseGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.22, 6);
	const baseMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.6, roughness: 0.3 });
	const baseMesh = new THREE.Mesh(baseGeo, baseMat);
	baseMesh.position.y = -0.55;
	geometries.push(baseGeo);
	materials.push(baseMat);

	const coreGeo = new THREE.OctahedronGeometry(0.38, 0);
	const coreMat = new THREE.MeshStandardMaterial({
		color: '#818cf8',
		emissive: '#312e81',
		emissiveIntensity: 0.35,
		metalness: 0.45,
		roughness: 0.2,
	});
	const coreMesh = new THREE.Mesh(coreGeo, coreMat);
	geometries.push(coreGeo);
	materials.push(coreMat);

	const ringGeo = new THREE.TorusGeometry(0.56, 0.035, 14, 42);
	const ringMat = new THREE.MeshStandardMaterial({
		color: '#f43f5e',
		emissive: '#9f1239',
		emissiveIntensity: 0.3,
		metalness: 0.65,
		roughness: 0.22,
	});
	const ringMesh = new THREE.Mesh(ringGeo, ringMat);
	ringMesh.rotation.set(Math.PI / 3, 0.4, 0);
	geometries.push(ringGeo);
	materials.push(ringMat);

	group.add(baseMesh, coreMesh, ringMesh);

	return {
		group,
		dispose: () => {
			for (const geo of geometries) geo.dispose();
			for (const mat of materials) mat.dispose();
		},
	};
}

@Component({
	selector: 'app-core-ergonomics-stage',
	template: `
		<!-- 1. NgtsScreenQuad fullscreen procedural studio backdrop -->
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

		<!-- studio 3-point lighting (zero external assets) -->
		<ngt-ambient-light [intensity]="0.55" color="#cbd5e1" />
		<ngt-directional-light [position]="[6, 8, 6]" [intensity]="2.2" color="#f8fafc" />
		<ngt-point-light [position]="[-5, 3, 4]" [intensity]="14" [decay]="2" color="#22d3ee" />
		<ngt-point-light [position]="[5, -2, -4]" [intensity]="12" [decay]="2" color="#f43f5e" />

		<!-- 2. NgtsPresentationControls interactive drag stage -->
		<ngts-presentation-controls #presentationControls [options]="presentationOptions()">
			<!-- subtle aspect-fitted backdrop frame showing aspect() proportionality -->
			<ngt-mesh [scale]="aspectFrameScale()" [position.z]="-2.15" [raycast]="noRaycast">
				<ngt-plane-geometry *args="[1, 1]" />
				<ngt-mesh-basic-material color="#38bdf8" wireframe transparent [opacity]="0.12" />
			</ngt-mesh>

			<!-- 3. NgtsResize + NgtsRoundedBoxGeometry centerpiece inside wireframe target cage -->
			<ngt-group [position.y]="-0.1">
				<ngt-mesh [raycast]="noRaycast">
					<ngt-box-geometry *args="[resizeInto(), resizeInto(), resizeInto()]" />
					<ngt-mesh-basic-material color="#38bdf8" wireframe transparent [opacity]="0.38" />
				</ngt-mesh>

				<ngts-resize [options]="resizeOptions()">
					<!-- asymmetric procedural monolith built with standalone NgtsRoundedBoxGeometry -->
					<ngt-mesh [position]="[0.85, -0.5, 0]">
						<ngts-rounded-box-geometry
							[options]="{ width: 3.4, height: 0.72, depth: 2.1, radius: 0.14, smoothness: 5 }"
						/>
						<ngt-mesh-standard-material color="#1e293b" [metalness]="0.72" [roughness]="0.26" />
					</ngt-mesh>

					<ngt-mesh [position]="[1.65, 0.85, -0.25]">
						<ngts-rounded-box-geometry
							[options]="{ width: 1.25, height: 2.2, depth: 1.15, radius: 0.16, smoothness: 5 }"
						/>
						<ngt-mesh-standard-material
							color="#334155"
							emissive="#1e293b"
							[emissiveIntensity]="0.3"
							[metalness]="0.65"
							[roughness]="0.22"
						/>
					</ngt-mesh>

					<!-- adaptive detail core driven by injectPerformanceMonitor() -->
					<ngt-mesh #adaptiveCore [position]="[-0.1, 0.95, 0.3]">
						<ngt-icosahedron-geometry *args="[0.72, adaptiveDetail()]" />
						<ngt-mesh-standard-material
							[color]="perfAccentColor()"
							[emissive]="perfAccentColor()"
							[emissiveIntensity]="0.32"
							[metalness]="0.55"
							[roughness]="0.2"
							flatShading
						/>
					</ngt-mesh>
				</ngts-resize>
			</ngt-group>

			<!-- 4. meshBounds + cursor() interactive floating orb -->
			<ngt-group [position]="[0, 1.72, 0.45]">
				<ngt-mesh
					#boundsOrb
					[raycast]="meshBounds"
					[scale]="orbHovered() ? 1.16 : 1"
					(pointerover)="$event.stopPropagation(); orbHovered.set(true)"
					(pointerout)="orbHovered.set(false)"
				>
					<ngt-torus-knot-geometry *args="[0.34, 0.11, 112, 20]" />
					<ngt-mesh-standard-material
						[color]="orbHovered() ? '#fb7185' : '#38bdf8'"
						[emissive]="orbHovered() ? '#be123c' : '#0369a1'"
						[emissiveIntensity]="orbHovered() ? 0.65 : 0.3"
						[metalness]="0.72"
						[roughness]="0.18"
					/>
				</ngt-mesh>
			</ngt-group>

			<!-- 5. NgtsClone shallow & materialsOnly + inject variants on the left -->
			<ngt-group #cloneCluster [position]="[-2.85, -0.05, 0.15]">
				<ngts-clone [object]="beacon.group" [options]="{ deep: false, position: [0.35, -0.55, -0.65] }" />
				<ngts-clone [object]="beacon.group" [options]="tintedCloneOptions" />
			</ngt-group>

			<!-- 6. NgtsImage procedural DataTexture card with cursor() hover on the right -->
			<ngt-group #cardRig [position]="[2.85, 0.05, 0.2]" [rotation.y]="-0.22">
				<ngts-image
					[texture]="cardTexture"
					[options]="imageOptions()"
					(pointerover)="$event.stopPropagation(); cardHovered.set(true)"
					(pointerout)="cardHovered.set(false)"
				/>
			</ngt-group>
		</ngts-presentation-controls>

		<!-- 7. NgtsScreenSpace camera-locked subtle studio reticle -->
		<ngts-screen-space [options]="{ depth: 6.2 }">
			<ngt-group #reticle [position]="[-2.45, -1.65, 0]">
				<ngt-mesh>
					<ngt-torus-geometry *args="[0.22, 0.022, 12, 32]" />
					<ngt-mesh-standard-material
						color="#38bdf8"
						emissive="#0284c7"
						[emissiveIntensity]="0.45"
						[metalness]="0.6"
						[roughness]="0.2"
					/>
				</ngt-mesh>
				<ngt-mesh>
					<ngt-octahedron-geometry *args="[0.09, 0]" />
					<ngt-mesh-standard-material color="#f8fafc" emissive="#22d3ee" [emissiveIntensity]="0.5" />
				</ngt-mesh>
			</ngt-group>
		</ngts-screen-space>

		<!-- 8. NgtsScreenSizer constant pixel-size world marker -->
		<ngts-screen-sizer [options]="{ scale: 26, position: [2.85, 1.25, 0.25] }">
			<ngt-mesh #pixelMarker>
				<ngt-octahedron-geometry *args="[0.5, 0]" />
				<ngt-mesh-standard-material
					color="#f43f5e"
					emissive="#be123c"
					[emissiveIntensity]="0.5"
					[metalness]="0.5"
					[roughness]="0.22"
				/>
			</ngt-mesh>
		</ngts-screen-sizer>

		<!-- 9. NgtsHUD corner 3D orientation gizmo -->
		@if (hudEnabled()) {
			<ngts-hud [renderPriority]="1">
				<ng-template hudContent>
					<ngts-orthographic-camera [options]="{ makeDefault: true, position: [0, 0, 100] }" />
					<ngt-ambient-light [intensity]="0.85" />
					<ngt-directional-light [position]="[60, 80, 100]" [intensity]="2.2" />

					<ngt-group #hudCompass [position]="hudCompassPosition()">
						<ngt-mesh>
							<ngt-box-geometry *args="[38, 38, 38]" />
							<ngt-mesh-standard-material color="#1e293b" [metalness]="0.55" [roughness]="0.28" />
						</ngt-mesh>
						<ngt-mesh [position.x]="23" [rotation.z]="-Math.PI / 2">
							<ngt-cylinder-geometry *args="[2.6, 2.6, 24, 12]" />
							<ngt-mesh-standard-material color="#f43f5e" emissive="#9f1239" [emissiveIntensity]="0.35" />
						</ngt-mesh>
						<ngt-mesh [position.y]="23">
							<ngt-cylinder-geometry *args="[2.6, 2.6, 24, 12]" />
							<ngt-mesh-standard-material color="#10b981" emissive="#065f46" [emissiveIntensity]="0.35" />
						</ngt-mesh>
						<ngt-mesh [position.z]="23" [rotation.x]="Math.PI / 2">
							<ngt-cylinder-geometry *args="[2.6, 2.6, 24, 12]" />
							<ngt-mesh-standard-material color="#38bdf8" emissive="#0369a1" [emissiveIntensity]="0.35" />
						</ngt-mesh>
					</ngt-group>
				</ng-template>
			</ngts-hud>
		}
	`,
	imports: [
		NgtArgs,
		NgtsClone,
		NgtsHUD,
		NgtsImage,
		NgtsOrthographicCamera,
		NgtsPresentationControls,
		NgtsResize,
		NgtsRoundedBoxGeometry,
		NgtsScreenQuad,
		NgtsScreenSizer,
		NgtsScreenSpace,
	],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class CoreErgonomicsStage {
	protected readonly Math = Math;
	protected readonly meshBounds = meshBounds;
	protected readonly noRaycast = () => undefined;
	protected readonly backdropVertexShader = backdropVertexShader;
	protected readonly backdropFragmentShader = backdropFragmentShader;
	protected readonly backdropUniforms = { uTime: { value: 0 } };
	protected readonly cardTexture = createStudioCardTexture();
	protected readonly beacon = createBeaconPrototype();

	protected readonly tintedCloneOptions: Partial<NgtsCloneOptions> = {
		deep: 'materialsOnly',
		position: [-0.25, 0.45, 0.35],
		inject: (_source, clone) => {
			if (clone instanceof THREE.Mesh && clone.material instanceof THREE.MeshStandardMaterial) {
				clone.material.color.lerp(new THREE.Color('#22d3ee'), 0.72);
				clone.material.emissive.set('#0891b2').multiplyScalar(0.35);
			}
		},
	};

	snap = input(true);
	global = input(true);
	resizeInto = input(2);
	resizeCenter = input(true);
	imageRadius = input(0.16);
	imageGrayscale = input(0);
	imageZoom = input(1.05);
	hudEnabled = input(true);

	perfChange = output<CoreErgonomicsPerfSnapshot>();

	protected orbHovered = signal(false);
	protected cardHovered = signal(false);

	private store = injectStore();
	private perf = injectPerformanceMonitor();

	protected aspectFrameScale = aspect(() => [16, 9, 0.78]);

	protected adaptiveDetail = computed(() => Math.max(0, Math.min(3, Math.round(this.perf.factor() * 3))));

	protected perfAccentColor = computed(() => {
		const factor = this.perf.factor();
		if (factor >= 0.7) return '#22d3ee';
		if (factor >= 0.4) return '#f59e0b';
		return '#f43f5e';
	});

	protected presentationOptions = computed<Partial<NgtsPresentationControlsOptions>>(() => ({
		global: this.global(),
		snap: this.snap(),
		zoom: 1.06,
		speed: 1.15,
		polar: [-0.42, 0.52],
		azimuth: [-1.1, 1.1],
		damping: 0.25,
	}));

	protected resizeOptions = computed<Partial<NgtsResizeOptions>>(() => ({
		into: this.resizeInto(),
		center: this.resizeCenter(),
	}));

	protected imageOptions = computed<Partial<NgtsImageOptions>>(() => ({
		scale: this.cardHovered() ? [2.18, 1.4] : [2.05, 1.32],
		radius: this.imageRadius(),
		grayscale: this.imageGrayscale(),
		zoom: this.cardHovered() ? this.imageZoom() * 1.08 : this.imageZoom(),
		side: THREE.DoubleSide,
	}));

	protected hudCompassPosition = computed<[number, number, number]>(() => [
		this.store.size.width() / 2 - 64,
		this.store.size.height() / 2 - 64,
		0,
	]);

	private backdropMaterialRef = viewChild<ElementRef<THREE.ShaderMaterial>>('backdropMaterial');
	private adaptiveCoreRef = viewChild<ElementRef<THREE.Mesh>>('adaptiveCore');
	private boundsOrbRef = viewChild<ElementRef<THREE.Mesh>>('boundsOrb');
	private cloneClusterRef = viewChild<ElementRef<THREE.Group>>('cloneCluster');
	private reticleRef = viewChild<ElementRef<THREE.Group>>('reticle');
	private pixelMarkerRef = viewChild<ElementRef<THREE.Mesh>>('pixelMarker');
	private hudCompassRef = viewChild<ElementRef<THREE.Group>>('hudCompass');
	private presentationControlsRef = viewChild<NgtsPresentationControls>('presentationControls');

	constructor() {
		extend({
			AmbientLight: THREE.AmbientLight,
			BoxGeometry: THREE.BoxGeometry,
			CylinderGeometry: THREE.CylinderGeometry,
			DirectionalLight: THREE.DirectionalLight,
			Group: THREE.Group,
			IcosahedronGeometry: THREE.IcosahedronGeometry,
			Mesh: THREE.Mesh,
			MeshBasicMaterial: THREE.MeshBasicMaterial,
			MeshStandardMaterial: THREE.MeshStandardMaterial,
			OctahedronGeometry: THREE.OctahedronGeometry,
			PlaneGeometry: THREE.PlaneGeometry,
			PointLight: THREE.PointLight,
			ShaderMaterial: THREE.ShaderMaterial,
			TorusGeometry: THREE.TorusGeometry,
			TorusKnotGeometry: THREE.TorusKnotGeometry,
		});

		cursor(this.orbHovered, { pointer: 'pointer' });
		cursor(this.cardHovered, { pointer: 'zoom-in' });

		effect(() => {
			this.perfChange.emit({
				fps: this.perf.fps(),
				factor: this.perf.factor(),
			});
		});

		inject(DestroyRef).onDestroy(() => {
			this.cardTexture.dispose();
			this.beacon.dispose();
		});

		beforeRender(({ clock, delta }) => {
			const elapsed = clock.elapsedTime;

			const backdrop = this.backdropMaterialRef()?.nativeElement;
			if (backdrop) {
				backdrop.uniforms['uTime'].value = elapsed;
			}

			const core = this.adaptiveCoreRef()?.nativeElement;
			if (core) {
				core.rotation.x += delta * 0.35;
				core.rotation.y += delta * 0.55;
			}

			const orb = this.boundsOrbRef()?.nativeElement;
			if (orb) {
				const spin = this.orbHovered() ? 1.45 : 0.55;
				orb.rotation.x += delta * spin * 0.6;
				orb.rotation.y += delta * spin;
			}

			const clones = this.cloneClusterRef()?.nativeElement;
			if (clones) {
				for (const child of clones.children) {
					child.rotation.y += delta * 0.4;
				}
			}

			const reticle = this.reticleRef()?.nativeElement;
			if (reticle) {
				reticle.rotation.z -= delta * 0.5;
				reticle.rotation.y = Math.sin(elapsed * 0.9) * 0.35;
			}

			const marker = this.pixelMarkerRef()?.nativeElement;
			if (marker) {
				marker.rotation.y += delta * 1.1;
				marker.rotation.x += delta * 0.45;
			}

			const compass = this.hudCompassRef()?.nativeElement;
			const stageInner = this.presentationControlsRef()?.innerRef().nativeElement;
			if (compass && stageInner) {
				compass.quaternion.copy(stageInner.quaternion);
			}
		});
	}
}

@Component({
	selector: 'app-core-ergonomics-scene-graph',
	template: `
		<ngt-color attach="background" *args="['#050814']" />

		<ngts-performance-monitor [options]="{ factor: 0.8, ms: 250, iterations: 6 }">
			<app-core-ergonomics-stage
				[snap]="snap()"
				[global]="global()"
				[resizeInto]="resizeInto()"
				[resizeCenter]="resizeCenter()"
				[imageRadius]="imageRadius()"
				[imageGrayscale]="imageGrayscale()"
				[imageZoom]="imageZoom()"
				[hudEnabled]="hudEnabled()"
				(perfChange)="perfChange.emit($event)"
			/>
		</ngts-performance-monitor>
	`,
	imports: [CoreErgonomicsStage, NgtArgs, NgtsPerformanceMonitor],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	host: { class: 'core-ergonomics-scene-graph' },
})
export class SceneGraph {
	snap = input(true);
	global = input(true);
	resizeInto = input(2);
	resizeCenter = input(true);
	imageRadius = input(0.16);
	imageGrayscale = input(0);
	imageZoom = input(1.05);
	hudEnabled = input(true);

	perfChange = output<CoreErgonomicsPerfSnapshot>();

	constructor() {
		extend({ Color: THREE.Color });
	}
}
