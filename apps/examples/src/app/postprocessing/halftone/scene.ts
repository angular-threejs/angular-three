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
import { beforeRender, injectStore, NgtArgs } from 'angular-three';
import {
	HalftoneShape,
	NgtpEffectComposer,
	NgtpEffectGroup,
	NgtpHalftone,
	type NgtpHalftoneOptions,
} from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import * as THREE from 'three';

export type HalftonePalette = 'prism' | 'citrus' | 'coral';

interface PaletteConfig {
	readonly background: string;
	readonly backdropArc: string;
	readonly floor: string;
	readonly plinthLower: string;
	readonly plinthUpper: string;
	readonly plinthRing: string;
	readonly citrusRind: string;
	readonly citrusPith: string;
	readonly citrusFlesh: string;
	readonly archRibbon: string;
	readonly stripedSphere: string;
	readonly icosahedron: string;
	readonly accentCylinder: string;
	readonly satellites: readonly [string, string, string, string];
	readonly keyColor: string;
	readonly keyIntensity: number;
	readonly rimColor: string;
	readonly rimIntensity: number;
	readonly fillColor: string;
	readonly fillIntensity: number;
	readonly ambientColor: string;
	readonly ambientIntensity: number;
}

// all surface colors and lights stay calibrated for additive RGB halftone separation (~0.15-0.55 linear Rec. 709 luminance)
const PALETTE_CONFIGS: Record<HalftonePalette, PaletteConfig> = {
	prism: {
		background: '#68748f',
		backdropArc: '#7482a0',
		floor: '#6e7b96',
		plinthLower: '#7689ad',
		plinthUpper: '#869cc4',
		plinthRing: '#c48d3a',
		citrusRind: '#c65a44',
		citrusPith: '#b0ab9d',
		citrusFlesh: '#c99338',
		archRibbon: '#568ec9',
		stripedSphere: '#c85848',
		icosahedron: '#55ab86',
		accentCylinder: '#c9953c',
		satellites: ['#5e9cd0', '#cc6252', '#58ad86', '#c29742'],
		keyColor: '#dfd9cc',
		keyIntensity: 1.15,
		rimColor: '#7eb2f5',
		rimIntensity: 0.75,
		fillColor: '#b58d78',
		fillIntensity: 0.42,
		ambientColor: '#ccd3e6',
		ambientIntensity: 0.38 * Math.PI,
	},
	citrus: {
		background: '#7f7a62',
		backdropArc: '#8d876d',
		floor: '#847f66',
		plinthLower: '#5c9196',
		plinthUpper: '#6ca4aa',
		plinthRing: '#c87a38',
		citrusRind: '#c87236',
		citrusPith: '#b5af99',
		citrusFlesh: '#cca03c',
		archRibbon: '#7dab4c',
		stripedSphere: '#c97238',
		icosahedron: '#aa587e',
		accentCylinder: '#82af52',
		satellites: ['#cc7a3a', '#87b050', '#b05c82', '#58a39c'],
		keyColor: '#dfd8c6',
		keyIntensity: 1.15,
		rimColor: '#96c88a',
		rimIntensity: 0.72,
		fillColor: '#c0956e',
		fillIntensity: 0.42,
		ambientColor: '#d2d4c2',
		ambientIntensity: 0.38 * Math.PI,
	},
	coral: {
		background: '#766788',
		backdropArc: '#857599',
		floor: '#7d6e90',
		plinthLower: '#9e7c54',
		plinthUpper: '#b08b60',
		plinthRing: '#52a3b5',
		citrusRind: '#c9626c',
		citrusPith: '#b4a9a2',
		citrusFlesh: '#cc7f64',
		archRibbon: '#54a4b6',
		stripedSphere: '#cc685e',
		icosahedron: '#8e68c4',
		accentCylinder: '#5aa7ba',
		satellites: ['#cc6a62', '#5aa7ba', '#9470ca', '#c29248'],
		keyColor: '#e0d6ce',
		keyIntensity: 1.15,
		rimColor: '#74c0d2',
		rimIntensity: 0.75,
		fillColor: '#bd84a4',
		fillIntensity: 0.42,
		ambientColor: '#d4c8de',
		ambientIntensity: 0.38 * Math.PI,
	},
};

const WEDGE_ANGLES: readonly number[] = Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 4);
const SPOKE_ANGLES: readonly number[] = [0, Math.PI / 4, Math.PI / 2, (Math.PI * 3) / 4];

function createBackdropArcGeometry(): THREE.CylinderGeometry {
	// open half-cylinder studio sweep for smooth background tonal gradients
	return new THREE.CylinderGeometry(8.5, 8.5, 9.5, 48, 1, true, Math.PI * 0.65, Math.PI * 0.7);
}

function createCitrusRindGeometry(): THREE.ExtrudeGeometry {
	const outer = new THREE.Shape();
	outer.absarc(0, 0, 1.02, 0, Math.PI * 2, false);
	const hole = new THREE.Path();
	hole.absarc(0, 0, 0.84, 0, Math.PI * 2, true);
	outer.holes.push(hole);

	const geometry = new THREE.ExtrudeGeometry(outer, {
		depth: 0.22,
		bevelEnabled: true,
		bevelThickness: 0.04,
		bevelSize: 0.035,
		bevelSegments: 3,
		curveSegments: 40,
	});
	geometry.center();
	return geometry;
}

function createCitrusWedgeGeometry(): THREE.ExtrudeGeometry {
	const halfAngle = Math.PI / 8 - 0.075;
	const innerR = 0.17;
	const outerR = 0.78;
	const shape = new THREE.Shape();

	shape.moveTo(Math.cos(-halfAngle) * innerR, Math.sin(-halfAngle) * innerR);
	shape.lineTo(Math.cos(-halfAngle) * outerR, Math.sin(-halfAngle) * outerR);
	shape.absarc(0, 0, outerR, -halfAngle, halfAngle, false);
	shape.lineTo(Math.cos(halfAngle) * innerR, Math.sin(halfAngle) * innerR);
	shape.absarc(0, 0, innerR, halfAngle, -halfAngle, true);

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.14,
		bevelEnabled: true,
		bevelThickness: 0.03,
		bevelSize: 0.02,
		bevelSegments: 2,
		curveSegments: 14,
	});

	// shift depth center to z = 0 while preserving polar origin for radial array placement
	geometry.translate(0, 0, -0.07);

	// radial vertex shading so each citrus segment shows tonal gradation across the dot screen
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	for (let i = 0; i < position.count; i++) {
		const r = Math.hypot(position.getX(i), position.getY(i));
		const t = THREE.MathUtils.clamp((r - innerR) / (outerR - innerR), 0, 1);
		const shade = THREE.MathUtils.lerp(0.62, 1.0, t);
		colors[i * 3] = shade;
		colors[i * 3 + 1] = shade * 0.94;
		colors[i * 3 + 2] = shade * 0.86;
	}
	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createStripedSphereGeometry(): THREE.SphereGeometry {
	const geometry = new THREE.SphereGeometry(0.64, 40, 32);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		// bold diagonal stripes modulated in neutral brightness so every palette tints cleanly
		const wave = Math.sin((y * 0.85 + x * 0.52) * 10.5 + z * 1.4);
		const band = wave > 0 ? 1.0 : 0.44;
		colors[i * 3] = band;
		colors[i * 3 + 1] = band * (wave > 0 ? 0.98 : 0.9);
		colors[i * 3 + 2] = band * (wave > 0 ? 0.95 : 1.08);
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createArchRibbonGeometry(): THREE.TorusGeometry {
	return new THREE.TorusGeometry(2.05, 0.21, 24, 72, Math.PI * 1.16);
}

function createPedestalRingGeometry(): THREE.TorusGeometry {
	return new THREE.TorusGeometry(1.56, 0.055, 16, 64);
}

function createFacetedIcosahedronGeometry(): THREE.IcosahedronGeometry {
	return new THREE.IcosahedronGeometry(0.62, 0);
}

@Component({
	selector: 'app-halftone-scene',
	template: `
		<ngt-color *args="[paletteConfig().background]" attach="background" />

		<ngt-ambient-light [color]="paletteConfig().ambientColor" [intensity]="paletteConfig().ambientIntensity" />
		<ngt-directional-light
			castShadow
			[color]="paletteConfig().keyColor"
			[intensity]="paletteConfig().keyIntensity"
			[position]="[5.2, 6.8, 4.8]"
			[shadow.bias]="-0.0005"
			[shadow.mapSize]="[2048, 2048]"
		>
			<ngt-orthographic-camera *args="[-6, 6, 6, -6, 1, 22]" attach="shadow.camera" />
		</ngt-directional-light>
		<ngt-directional-light
			[color]="paletteConfig().rimColor"
			[intensity]="paletteConfig().rimIntensity"
			[position]="[-5.4, 3.6, -4.4]"
		/>
		<ngt-directional-light
			[color]="paletteConfig().fillColor"
			[intensity]="paletteConfig().fillIntensity"
			[position]="[-3.4, 1.8, 5.2]"
		/>

		<!-- mid-tone studio floor and curved sweep backdrop -->
		<ngt-mesh [position.y]="-1.1" [rotation.x]="-Math.PI / 2" receiveShadow>
			<ngt-plane-geometry *args="[24, 24]" />
			<ngt-mesh-standard-material [color]="paletteConfig().floor" [roughness]="0.88" [metalness]="0.04" />
		</ngt-mesh>

		<ngt-mesh [geometry]="backdropArcGeometry" [position]="[0, 3.4, -0.4]">
			<ngt-mesh-standard-material
				[color]="paletteConfig().backdropArc"
				[roughness]="0.92"
				[metalness]="0.02"
				[side]="THREE.BackSide"
			/>
		</ngt-mesh>

		<!-- stepped architectural pedestal -->
		<ngt-group [position.y]="-1.1">
			<ngt-mesh [position.y]="0.18" castShadow receiveShadow>
				<ngt-cylinder-geometry *args="[2.25, 2.4, 0.36, 48]" />
				<ngt-mesh-standard-material
					[color]="paletteConfig().plinthLower"
					[roughness]="0.68"
					[metalness]="0.08"
				/>
			</ngt-mesh>

			<ngt-mesh [position.y]="0.52" castShadow receiveShadow>
				<ngt-cylinder-geometry *args="[1.55, 1.65, 0.34, 48]" />
				<ngt-mesh-standard-material
					[color]="paletteConfig().plinthUpper"
					[roughness]="0.62"
					[metalness]="0.08"
				/>
			</ngt-mesh>

			<ngt-mesh [geometry]="pedestalRingGeometry" [position.y]="0.68" [rotation.x]="Math.PI / 2" castShadow>
				<ngt-mesh-standard-material
					[color]="paletteConfig().plinthRing"
					[roughness]="0.45"
					[metalness]="0.12"
				/>
			</ngt-mesh>
		</ngt-group>

		<!-- pop-art sculptural totem -->
		<ngt-group>
			<!-- procedural segmented citrus disc / dial -->
			<ngt-group [position]="[0.08, 0.72, -0.18]" [rotation]="[0.14, -0.32, 0.12]">
				<ngt-mesh [geometry]="citrusRindGeometry" castShadow receiveShadow>
					<ngt-mesh-standard-material
						[color]="paletteConfig().citrusRind"
						[roughness]="0.46"
						[metalness]="0.06"
					/>
				</ngt-mesh>

				<ngt-mesh [rotation.x]="Math.PI / 2" castShadow>
					<ngt-cylinder-geometry *args="[0.18, 0.18, 0.2, 24]" />
					<ngt-mesh-standard-material
						[color]="paletteConfig().citrusPith"
						[roughness]="0.65"
						[metalness]="0.04"
					/>
				</ngt-mesh>

				@for (angle of spokeAngles; track angle) {
					<ngt-mesh [rotation.z]="angle" castShadow>
						<ngt-box-geometry *args="[1.68, 0.055, 0.17]" />
						<ngt-mesh-standard-material
							[color]="paletteConfig().citrusPith"
							[roughness]="0.65"
							[metalness]="0.04"
						/>
					</ngt-mesh>
				}

				@for (angle of wedgeAngles; track angle) {
					<ngt-mesh [geometry]="citrusWedgeGeometry" [rotation.z]="angle" castShadow receiveShadow>
						<ngt-mesh-standard-material
							vertexColors
							[color]="paletteConfig().citrusFlesh"
							[roughness]="0.42"
							[metalness]="0.06"
						/>
					</ngt-mesh>
				}
			</ngt-group>

			<!-- sweeping torus ribbon arch framing the totem -->
			<ngt-mesh
				[geometry]="archRibbonGeometry"
				[position]="[0.0, 0.25, -0.35]"
				[rotation]="[0.12, 0.22, -0.08]"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material [color]="paletteConfig().archRibbon" [roughness]="0.4" [metalness]="0.12" />
			</ngt-mesh>

			<!-- glossy striped sphere resting on upper pedestal -->
			<ngt-mesh
				[geometry]="stripedSphereGeometry"
				[position]="[-0.95, 0.22, 0.68]"
				[rotation]="[0.24, 0.5, -0.32]"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material
					vertexColors
					[color]="paletteConfig().stripedSphere"
					[roughness]="0.38"
					[metalness]="0.1"
				/>
			</ngt-mesh>

			<!-- faceted icosahedron showing crisp luminance steps per face -->
			<ngt-mesh
				[geometry]="icosahedronGeometry"
				[position]="[1.06, 0.28, 0.56]"
				[rotation]="[0.42, 0.65, 0.18]"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material
					flatShading
					[color]="paletteConfig().icosahedron"
					[roughness]="0.44"
					[metalness]="0.1"
				/>
			</ngt-mesh>

			<!-- architectural column accent -->
			<ngt-mesh [position]="[0.12, -0.1, 0.88]" [rotation]="[0.18, 0.2, -0.45]" castShadow receiveShadow>
				<ngt-cylinder-geometry *args="[0.26, 0.26, 0.72, 24]" />
				<ngt-mesh-standard-material
					[color]="paletteConfig().accentCylinder"
					[roughness]="0.44"
					[metalness]="0.1"
				/>
			</ngt-mesh>

			<!-- floating geometric satellites -->
			<ngt-group #satellitesGroup>
				<ngt-mesh [position]="[-1.88, 1.85, 0.42]" [rotation]="[0.5, 0.4, 0.2]" castShadow>
					<ngt-octahedron-geometry *args="[0.34, 0]" />
					<ngt-mesh-standard-material
						flatShading
						[color]="paletteConfig().satellites[0]"
						[roughness]="0.42"
						[metalness]="0.1"
					/>
				</ngt-mesh>

				<ngt-mesh [position]="[1.92, 1.92, 0.18]" [rotation]="[0.65, -0.4, 0.35]" castShadow>
					<ngt-torus-geometry *args="[0.3, 0.1, 16, 36]" />
					<ngt-mesh-standard-material
						[color]="paletteConfig().satellites[1]"
						[roughness]="0.4"
						[metalness]="0.12"
					/>
				</ngt-mesh>

				<ngt-mesh [position]="[-1.56, 0.45, -1.35]" [rotation]="[0.2, 0.8, 0.48]" castShadow>
					<ngt-cone-geometry *args="[0.32, 0.68, 6]" />
					<ngt-mesh-standard-material
						flatShading
						[color]="paletteConfig().satellites[2]"
						[roughness]="0.45"
						[metalness]="0.08"
					/>
				</ngt-mesh>

				<ngt-mesh [position]="[1.64, 0.85, -1.22]" castShadow>
					<ngt-sphere-geometry *args="[0.28, 24, 20]" />
					<ngt-mesh-standard-material
						[color]="paletteConfig().satellites[3]"
						[roughness]="0.38"
						[metalness]="0.12"
					/>
				</ngt-mesh>
			</ngt-group>
		</ngt-group>

		<ngts-orbit-controls [options]="orbitOptions()" />

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-effect-group [enabled]="enabled()">
				<ngtp-halftone [options]="options()" />
			</ngtp-effect-group>
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs, NgtsOrbitControls, NgtpEffectComposer, NgtpEffectGroup, NgtpHalftone],
})
export class HalftoneScene {
	enabled = input(true);
	options = input<NgtpHalftoneOptions>({
		shape: HalftoneShape.Dot,
		radius: 7,
		rotateR: Math.PI / 12,
		rotateG: (Math.PI / 12) * 2,
		rotateB: (Math.PI / 12) * 3,
		scatter: 0.05,
		greyscale: false,
	});
	palette = input<HalftonePalette>('prism');
	autoRotate = input(true);

	protected readonly Math = Math;
	protected readonly THREE = THREE;

	protected readonly composerOptions = { multisampling: 0 };
	protected readonly wedgeAngles = WEDGE_ANGLES;
	protected readonly spokeAngles = SPOKE_ANGLES;

	protected readonly backdropArcGeometry = createBackdropArcGeometry();
	protected readonly citrusRindGeometry = createCitrusRindGeometry();
	protected readonly citrusWedgeGeometry = createCitrusWedgeGeometry();
	protected readonly stripedSphereGeometry = createStripedSphereGeometry();
	protected readonly archRibbonGeometry = createArchRibbonGeometry();
	protected readonly pedestalRingGeometry = createPedestalRingGeometry();
	protected readonly icosahedronGeometry = createFacetedIcosahedronGeometry();

	protected readonly paletteConfig = computed(() => PALETTE_CONFIGS[this.palette()]);
	protected readonly orbitOptions = computed(() => ({
		target: [0, 0.72, 0] as [number, number, number],
		autoRotate: this.autoRotate(),
		autoRotateSpeed: 0.65,
		enableDamping: this.autoRotate(),
		minDistance: 4.0,
		maxDistance: 12.5,
		maxPolarAngle: Math.PI / 2.02,
	}));

	private readonly satellitesGroupRef = viewChild<ElementRef<THREE.Group>>('satellitesGroup');
	private readonly store = injectStore();
	private elapsed = 0;

	constructor() {
		// ensure demand frameloop repaints immediately when uniforms or palette change
		effect(() => {
			this.enabled();
			this.options();
			this.palette();
			this.store.snapshot.invalidate();
		});

		beforeRender(({ delta }) => {
			if (!this.autoRotate()) return;
			const group = this.satellitesGroupRef()?.nativeElement;
			if (!group) return;

			this.elapsed += Math.min(delta, 0.05);
			group.rotation.y = Math.sin(this.elapsed * 0.4) * 0.16;
			group.position.y = Math.sin(this.elapsed * 0.9) * 0.08;
		});

		inject(DestroyRef).onDestroy(() => {
			this.backdropArcGeometry.dispose();
			this.citrusRindGeometry.dispose();
			this.citrusWedgeGeometry.dispose();
			this.stripedSphereGeometry.dispose();
			this.archRibbonGeometry.dispose();
			this.pedestalRingGeometry.dispose();
			this.icosahedronGeometry.dispose();
		});
	}
}
