import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	effect,
	inject,
	input,
} from '@angular/core';
import { injectStore, NgtArgs } from 'angular-three';
import {
	NgtpEffectComposer,
	NgtpEffectGroup,
	NgtpKuwahara,
	type NgtpKuwaharaOptions,
	NgtpToneMapping,
} from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { NgtsContactShadows } from 'angular-three-soba/staging';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

export type KuwaharaMood = 'golden' | 'chiaroscuro' | 'garden';

interface MoodConfig {
	readonly background: string;
	readonly backWall: string;
	readonly sideWall: string;
	readonly table: string;
	readonly plinthBase: string;
	readonly plinthTop: string;
	readonly drape: string;
	readonly ambientColor: string;
	readonly ambientIntensity: number;
	readonly hemiSky: string;
	readonly hemiGround: string;
	readonly hemiIntensity: number;
	readonly keyColor: string;
	readonly keyIntensity: number;
	readonly keyPosition: [number, number, number];
	readonly rimColor: string;
	readonly rimIntensity: number;
	readonly rimPosition: [number, number, number];
	readonly fillColor: string;
	readonly fillIntensity: number;
	readonly fillPosition: [number, number, number];
}

const MOOD_CONFIGS: Record<KuwaharaMood, MoodConfig> = {
	golden: {
		background: '#f4ebd9',
		backWall: '#efe2ca',
		sideWall: '#e6d6ba',
		table: '#e8dbc4',
		plinthBase: '#dfd0b7',
		plinthTop: '#eee3cf',
		drape: '#c96a42',
		ambientColor: '#fff2db',
		ambientIntensity: 0.48 * Math.PI,
		hemiSky: '#fff5de',
		hemiGround: '#8f6c4a',
		hemiIntensity: 0.42 * Math.PI,
		keyColor: '#ffd28e',
		keyIntensity: 2.15 * Math.PI,
		keyPosition: [5.4, 6.8, 4.4],
		rimColor: '#6d9fd6',
		rimIntensity: 1.05 * Math.PI,
		rimPosition: [-5.5, 4.3, -3.6],
		fillColor: '#f2b17c',
		fillIntensity: 0.52 * Math.PI,
		fillPosition: [-3.2, 2.2, 4.8],
	},
	chiaroscuro: {
		background: '#e8dfd0',
		backWall: '#d1c1a8',
		sideWall: '#b7a488',
		table: '#cdbda4',
		plinthBase: '#baa98f',
		plinthTop: '#d7c8b0',
		drape: '#2e4e7d',
		ambientColor: '#e2d4be',
		ambientIntensity: 0.24 * Math.PI,
		hemiSky: '#f0e2c8',
		hemiGround: '#4a3a2a',
		hemiIntensity: 0.25 * Math.PI,
		keyColor: '#ffc978',
		keyIntensity: 2.9 * Math.PI,
		keyPosition: [6.4, 5.2, 2.6],
		rimColor: '#5c86c4',
		rimIntensity: 1.35 * Math.PI,
		rimPosition: [-5.8, 3.8, -4.2],
		fillColor: '#c48652',
		fillIntensity: 0.3 * Math.PI,
		fillPosition: [-2.4, 1.8, 4.4],
	},
	garden: {
		background: '#e6eee4',
		backWall: '#d7e5d4',
		sideWall: '#c8dac5',
		table: '#dce5d6',
		plinthBase: '#d6d7c7',
		plinthTop: '#eae6d8',
		drape: '#7588c2',
		ambientColor: '#edf7ea',
		ambientIntensity: 0.54 * Math.PI,
		hemiSky: '#d6ecff',
		hemiGround: '#88a378',
		hemiIntensity: 0.52 * Math.PI,
		keyColor: '#ffe7ad',
		keyIntensity: 2.0 * Math.PI,
		keyPosition: [4.8, 7.2, 4.6],
		rimColor: '#7ec4b7',
		rimIntensity: 1.15 * Math.PI,
		rimPosition: [-5.0, 4.5, -4.0],
		fillColor: '#f0c0cb',
		fillIntensity: 0.54 * Math.PI,
		fillPosition: [-3.8, 2.4, 4.2],
	},
};

interface LeafPlacement {
	readonly position: [number, number, number];
	readonly rotation: [number, number, number];
	readonly scale: number;
}

interface BlossomPlacement {
	readonly position: [number, number, number];
	readonly color: string;
	readonly radius: number;
}

const VASE_LEAVES: readonly LeafPlacement[] = [
	{ position: [-1.18, 2.08, -0.44], rotation: [0.35, -0.5, 0.72], scale: 0.95 },
	{ position: [-1.42, 2.48, -0.56], rotation: [0.22, -0.8, 0.92], scale: 0.88 },
	{ position: [-0.95, 2.52, -0.62], rotation: [-0.3, 0.35, 0.35], scale: 0.84 },
	{ position: [-0.52, 2.34, -0.18], rotation: [0.42, 0.65, -0.62], scale: 0.98 },
	{ position: [-0.26, 2.66, -0.05], rotation: [0.28, 0.95, -0.88], scale: 0.82 },
	{ position: [-0.82, 2.86, -0.32], rotation: [-0.18, 0.12, -0.15], scale: 0.78 },
	{ position: [-0.62, 1.96, -0.58], rotation: [-0.45, 1.2, -0.52], scale: 0.85 },
];

const PLINTH_LEAVES: readonly LeafPlacement[] = [
	{ position: [0.28, -0.61, 0.92], rotation: [1.38, 0.15, -0.45], scale: 0.72 },
	{ position: [0.48, -0.6, 0.78], rotation: [1.45, -0.1, -1.15], scale: 0.64 },
	{ position: [-0.85, -0.79, 1.05], rotation: [1.42, 0.12, 0.68], scale: 0.68 },
];

const VASE_BLOSSOMS: readonly BlossomPlacement[] = [
	{ position: [-1.52, 2.74, -0.62], color: '#e66b3c', radius: 0.12 },
	{ position: [-1.22, 2.94, -0.46], color: '#f2b838', radius: 0.1 },
	{ position: [-0.18, 2.84, 0.04], color: '#e35d42', radius: 0.11 },
	{ position: [-0.44, 2.68, -0.42], color: '#f5cb5c', radius: 0.09 },
	{ position: [-0.88, 3.06, -0.28], color: '#d94c3d', radius: 0.115 },
];

function createStonewareVaseGeometry(): THREE.LatheGeometry {
	const points: THREE.Vector2[] = [];
	const steps = 44;
	const height = 2.48;

	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const y = t * height;
		let radius: number;

		if (t < 0.06) {
			// footed ceramic base
			radius = 0.42 + (t / 0.06) * 0.09;
		} else if (t < 0.56) {
			// full hand-thrown belly with subtle wheel ribs
			const u = (t - 0.06) / 0.5;
			const belly = Math.sin(u * Math.PI);
			const rib = Math.sin(u * Math.PI * 14) * 0.018;
			radius = 0.51 + belly * 0.34 + rib;
		} else if (t < 0.84) {
			// tapered shoulder into neck
			const u = (t - 0.56) / 0.28;
			const smooth = u * u * (3 - 2 * u);
			const rib = Math.sin(u * Math.PI * 6) * 0.01;
			radius = THREE.MathUtils.lerp(0.51, 0.3, smooth) + rib;
		} else {
			// gently flared stoneware lip
			const u = (t - 0.84) / 0.16;
			radius = 0.3 + u * u * 0.13;
		}

		points.push(new THREE.Vector2(Math.max(0.05, radius), y));
	}

	const geometry = new THREE.LatheGeometry(points, 48);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const terracotta = new THREE.Color('#b55331');
	const ochre = new THREE.Color('#cf793c');
	const cobalt = new THREE.Color('#284c82');
	const slateBlue = new THREE.Color('#4d7fb2');
	const celadonLip = new THREE.Color('#d8ccb2');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const h = THREE.MathUtils.clamp(y / height, 0, 1);
		const angle = Math.atan2(z, x);
		const glazeWave = Math.sin(angle * 3 + h * 5) * 0.035;
		const t = THREE.MathUtils.clamp(h + glazeWave, 0, 1);

		if (t < 0.32) {
			tmp.lerpColors(terracotta, ochre, t / 0.32);
		} else if (t < 0.58) {
			tmp.lerpColors(ochre, cobalt, (t - 0.32) / 0.26);
		} else if (t < 0.9) {
			tmp.lerpColors(cobalt, slateBlue, (t - 0.58) / 0.32);
		} else {
			tmp.lerpColors(slateBlue, celadonLip, (t - 0.9) / 0.1);
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createCeramicBowlGeometry(): THREE.LatheGeometry {
	// thick-walled bowl profile from outer foot -> rim -> inner basin
	const profile: [number, number][] = [
		[0.01, 0.0],
		[0.54, 0.0],
		[0.62, 0.06],
		[0.86, 0.18],
		[1.06, 0.36],
		[1.16, 0.55],
		[1.18, 0.62],
		[1.12, 0.65],
		[1.06, 0.6],
		[0.95, 0.4],
		[0.74, 0.22],
		[0.44, 0.12],
		[0.01, 0.1],
	];

	const points = profile.map(([r, y]) => new THREE.Vector2(r, y));
	const geometry = new THREE.LatheGeometry(points, 48);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const slateBase = new THREE.Color('#425c78');
	const siennaRim = new THREE.Color('#bd6436');
	const creamInside = new THREE.Color('#f0e2c6');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const r = Math.hypot(x, z);
		const h = THREE.MathUtils.clamp(y / 0.65, 0, 1);

		// distinguish inner basin from exterior glaze
		if (h > 0.82 && r > 0.98) {
			tmp.copy(siennaRim);
		} else if (y > 0.09 && r < 1.05 && y < 0.6) {
			tmp.lerpColors(creamInside, siennaRim, THREE.MathUtils.clamp((r - 0.65) / 0.45, 0, 1) * 0.45);
		} else {
			tmp.lerpColors(slateBase, siennaRim, h * 0.82);
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createCitrusGeometry(radius = 0.36): THREE.SphereGeometry {
	const geometry = new THREE.SphereGeometry(radius, 32, 24);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const vermilion = new THREE.Color('#de481b');
	const cadmium = new THREE.Color('#f7871e');
	const sunlit = new THREE.Color('#ffbd42');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const len = Math.hypot(x, y, z) || 1;
		const nx = x / len;
		const ny = y / len;
		const nz = z / len;

		// oblate orange silhouette with subtle organic rind undulation and polar dimple
		const polarDimple = 1 - Math.pow(Math.abs(ny), 6) * 0.1;
		const rind = 1 + Math.sin(nx * 14 + nz * 11) * Math.cos(ny * 12) * 0.018;
		position.setXYZ(i, x * rind * 1.04, y * 0.92 * polarDimple * rind, z * rind * 1.04);

		const t = THREE.MathUtils.clamp(ny * 0.5 + 0.5 + nx * 0.18, 0, 1);
		if (t < 0.52) {
			tmp.lerpColors(vermilion, cadmium, t / 0.52);
		} else {
			tmp.lerpColors(cadmium, sunlit, (t - 0.52) / 0.48);
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createLemonGeometry(radius = 0.31): THREE.SphereGeometry {
	const geometry = new THREE.SphereGeometry(radius, 32, 24);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const olive = new THREE.Color('#a8971e');
	const cadmiumYellow = new THREE.Color('#f2cd22');
	const paleLemon = new THREE.Color('#fceb74');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const len = Math.hypot(x, y, z) || 1;
		const nx = x / len;
		const ny = y / len;

		// prolate Meyer lemon with characteristic tapered polar tips
		const tip = 1 + Math.pow(Math.abs(nx), 5) * 0.22;
		const waist = 1 - Math.pow(Math.abs(nx), 2.4) * 0.12;
		const bump = 1 + Math.sin(nx * 10 + ny * 13) * 0.015;
		position.setXYZ(i, x * 1.32 * tip * bump, y * 0.88 * waist * bump, z * 0.88 * waist * bump);

		const t = THREE.MathUtils.clamp(ny * 0.48 + 0.52 - Math.pow(Math.abs(nx), 4) * 0.25, 0, 1);
		if (t < 0.45) {
			tmp.lerpColors(olive, cadmiumYellow, t / 0.45);
		} else {
			tmp.lerpColors(cadmiumYellow, paleLemon, (t - 0.45) / 0.55);
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createPearGeometry(radius = 0.38): THREE.SphereGeometry {
	const geometry = new THREE.SphereGeometry(radius, 32, 28);
	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const oliveGreen = new THREE.Color('#778f34');
	const goldenOchre = new THREE.Color('#dca82c');
	const crimsonBlush = new THREE.Color('#c94a30');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const len = Math.hypot(x, y, z) || 1;
		const nx = x / len;
		const ny = y / len;
		const nz = z / len;

		// classic bell-shaped pear silhouette with plump lower belly and curved upper neck
		const h = ny * 0.5 + 0.5;
		const widthProfile = h < 0.46 ? 1.08 + Math.sin((h / 0.46) * Math.PI) * 0.12 : 1.08 - (h - 0.46) * 0.92;
		const neckBend = Math.max(0, h - 0.5) * 0.14;
		const yScaled = (h - 0.38) * radius * 2.55;
		position.setXYZ(i, x * widthProfile + neckBend, yScaled, z * widthProfile);

		tmp.lerpColors(oliveGreen, goldenOchre, THREE.MathUtils.clamp(h * 1.15, 0, 1));
		const blush = THREE.MathUtils.clamp((nx * 0.65 + nz * 0.55) * (1 - Math.abs(h - 0.42) * 1.6), 0, 1);
		tmp.lerp(crimsonBlush, blush * 0.72);

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createBotanicalLeafGeometry(): THREE.ExtrudeGeometry {
	const shape = new THREE.Shape();
	shape.moveTo(0, 0);
	shape.bezierCurveTo(0.16, 0.12, 0.22, 0.38, 0, 0.68);
	shape.bezierCurveTo(-0.22, 0.38, -0.16, 0.12, 0, 0);

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.018,
		bevelEnabled: true,
		bevelThickness: 0.008,
		bevelSize: 0.008,
		bevelSegments: 2,
		curveSegments: 14,
	});

	const position = geometry.attributes['position'];
	const colors = new Float32Array(position.count * 3);
	const deepOlive = new THREE.Color('#35562b');
	const moss = new THREE.Color('#5a8038');
	const chartreuse = new THREE.Color('#8cb54a');
	const tmp = new THREE.Color();

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		const z = position.getZ(i);
		const t = THREE.MathUtils.clamp(y / 0.68, 0, 1);

		// gentle lengthwise arch and cupped cross-section
		const archZ = -t * t * 0.14 + Math.abs(x) * 0.18;
		position.setZ(i, z + archZ);

		if (t < 0.55) {
			tmp.lerpColors(deepOlive, moss, t / 0.55);
		} else {
			tmp.lerpColors(moss, chartreuse, (t - 0.55) / 0.45);
		}

		colors[i * 3] = tmp.r;
		colors[i * 3 + 1] = tmp.g;
		colors[i * 3 + 2] = tmp.b;
	}

	geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
	geometry.computeVertexNormals();
	return geometry;
}

function createDrapeGeometry(): THREE.PlaneGeometry {
	const geometry = new THREE.PlaneGeometry(2.5, 2.2, 32, 28);
	const position = geometry.attributes['position'];

	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i);
		const y = position.getY(i);
		// drape lies flat on the plinth and cascades softly over the front-left edge
		const u = (x + 1.25) / 2.5;
		const v = (y + 1.1) / 2.2;
		const fold = Math.sin(u * Math.PI * 5 + v * 1.8) * 0.045 * (0.4 + 0.6 * v);
		const cascade = v < 0.35 ? -Math.pow((0.35 - v) / 0.35, 1.8) * 0.24 : 0;
		position.setXYZ(i, x, fold + cascade, -y);
	}

	geometry.computeVertexNormals();
	return geometry;
}

function createStemGeometries(): THREE.TubeGeometry[] {
	const curves = [
		// arching left botanical branch
		new THREE.CatmullRomCurve3([
			new THREE.Vector3(-0.82, 1.52, -0.36),
			new THREE.Vector3(-0.98, 2.02, -0.44),
			new THREE.Vector3(-1.26, 2.42, -0.54),
			new THREE.Vector3(-1.52, 2.74, -0.62),
		]),
		// central upright branch
		new THREE.CatmullRomCurve3([
			new THREE.Vector3(-0.84, 1.54, -0.35),
			new THREE.Vector3(-0.88, 2.18, -0.4),
			new THREE.Vector3(-0.92, 2.66, -0.34),
			new THREE.Vector3(-0.88, 3.06, -0.28),
		]),
		// sweeping right branch balancing toward the bowl
		new THREE.CatmullRomCurve3([
			new THREE.Vector3(-0.8, 1.52, -0.32),
			new THREE.Vector3(-0.62, 2.06, -0.22),
			new THREE.Vector3(-0.38, 2.52, -0.1),
			new THREE.Vector3(-0.18, 2.84, 0.04),
		]),
	];

	return curves.map((curve) => new THREE.TubeGeometry(curve, 24, 0.026, 8, false));
}

function createFruitStemGeometry(): THREE.TubeGeometry {
	const curve = new THREE.CatmullRomCurve3([
		new THREE.Vector3(0, 0, 0),
		new THREE.Vector3(0.02, 0.08, 0.01),
		new THREE.Vector3(0.06, 0.16, -0.02),
	]);
	return new THREE.TubeGeometry(curve, 10, 0.018, 6, false);
}

@Component({
	selector: 'app-kuwahara-scene',
	template: `
		<ngt-color *args="[moodConfig().background]" attach="background" />

		<ngt-ambient-light [color]="moodConfig().ambientColor" [intensity]="moodConfig().ambientIntensity" />
		<ngt-hemisphere-light *args="[moodConfig().hemiSky, moodConfig().hemiGround, moodConfig().hemiIntensity]" />
		<ngt-directional-light
			castShadow
			[color]="moodConfig().keyColor"
			[intensity]="moodConfig().keyIntensity"
			[position]="moodConfig().keyPosition"
			[shadow.bias]="-0.0004"
			[shadow.mapSize]="[2048, 2048]"
		>
			<ngt-orthographic-camera *args="[-6, 6, 6, -6, 1, 20]" attach="shadow.camera" />
		</ngt-directional-light>
		<ngt-directional-light
			[color]="moodConfig().rimColor"
			[intensity]="moodConfig().rimIntensity"
			[position]="moodConfig().rimPosition"
		/>
		<ngt-point-light
			[color]="moodConfig().fillColor"
			[intensity]="moodConfig().fillIntensity"
			[position]="moodConfig().fillPosition"
			[distance]="14"
			[decay]="2"
		/>

		<!-- warm studio gallery table and raking shadow backdrop walls -->
		<ngt-mesh [position.y]="-1.05" [rotation.x]="-Math.PI / 2" receiveShadow>
			<ngt-plane-geometry *args="[22, 22]" />
			<ngt-mesh-standard-material [color]="moodConfig().table" [roughness]="0.92" [metalness]="0" />
		</ngt-mesh>

		<ngt-mesh [position]="[0, 2.6, -3.6]" receiveShadow>
			<ngt-plane-geometry *args="[18, 9]" />
			<ngt-mesh-standard-material [color]="moodConfig().backWall" [roughness]="0.95" [metalness]="0" />
		</ngt-mesh>

		<ngt-mesh [position]="[-4.6, 2.6, 0.5]" [rotation.y]="Math.PI / 2.3" receiveShadow>
			<ngt-plane-geometry *args="[12, 9]" />
			<ngt-mesh-standard-material [color]="moodConfig().sideWall" [roughness]="0.95" [metalness]="0" />
		</ngt-mesh>

		<!-- static contact shadows: frames=1 and never mutated across lighting moods -->
		<ngts-contact-shadows [options]="contactShadowOptions" />

		<!-- stepped travertine plinth -->
		<ngt-group>
			<ngt-mesh [position]="[0.05, -0.93, 0.15]" castShadow receiveShadow>
				<ngt-box-geometry *args="[4.5, 0.24, 3.1]" />
				<ngt-mesh-standard-material [color]="moodConfig().plinthBase" [roughness]="0.84" [metalness]="0.02" />
			</ngt-mesh>

			<ngt-mesh [position]="[-0.35, -0.72, -0.1]" castShadow receiveShadow>
				<ngt-box-geometry *args="[2.75, 0.18, 2.15]" />
				<ngt-mesh-standard-material [color]="moodConfig().plinthTop" [roughness]="0.8" [metalness]="0.02" />
			</ngt-mesh>

			<!-- pleated linen accent drape across left plinth corner -->
			<ngt-mesh
				[geometry]="drapeGeometry"
				[position]="[-1.32, -0.61, 0.36]"
				[rotation.y]="0.28"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material
					[color]="moodConfig().drape"
					[roughness]="0.88"
					[metalness]="0.02"
					[side]="THREE.DoubleSide"
				/>
			</ngt-mesh>
		</ngt-group>

		<!-- hand-glazed stoneware vase with botanical branches, leaves, and blossoms -->
		<ngt-group>
			<ngt-mesh [geometry]="vaseGeometry" [position]="[-0.84, -0.63, -0.35]" castShadow receiveShadow>
				<ngt-mesh-standard-material vertexColors [roughness]="0.46" [metalness]="0.06" />
			</ngt-mesh>

			@for (stem of stemGeometries; track $index) {
				<ngt-mesh [geometry]="stem" castShadow>
					<ngt-mesh-standard-material color="#4a3828" [roughness]="0.9" [metalness]="0" />
				</ngt-mesh>
			}

			@for (leaf of vaseLeaves; track $index) {
				<ngt-mesh
					[geometry]="leafGeometry"
					[position]="leaf.position"
					[rotation]="leaf.rotation"
					[scale]="leaf.scale"
					castShadow
				>
					<ngt-mesh-standard-material vertexColors [roughness]="0.55" [metalness]="0.02" />
				</ngt-mesh>
			}

			@for (blossom of vaseBlossoms; track $index) {
				<ngt-mesh [position]="blossom.position" castShadow>
					<ngt-sphere-geometry *args="[blossom.radius, 18, 14]" />
					<ngt-mesh-standard-material [color]="blossom.color" [roughness]="0.62" [metalness]="0" />
				</ngt-mesh>
			}
		</ngt-group>

		<!-- wide ceramic fruit bowl overflowing with citrus and pears -->
		<ngt-group [position]="[0.98, -0.81, 0.14]">
			<ngt-mesh [geometry]="bowlGeometry" castShadow receiveShadow>
				<ngt-mesh-standard-material
					vertexColors
					[roughness]="0.42"
					[metalness]="0.04"
					[side]="THREE.DoubleSide"
				/>
			</ngt-mesh>

			<!-- bowl oranges -->
			<ngt-mesh [geometry]="orangeGeometry" [position]="[-0.36, 0.44, 0.18]" [rotation.z]="0.3" castShadow>
				<ngt-mesh-standard-material vertexColors [roughness]="0.52" [metalness]="0.02" />
			</ngt-mesh>
			<ngt-mesh
				[geometry]="orangeGeometry"
				[position]="[0.24, 0.46, -0.24]"
				[rotation]="[0.25, 0.8, -0.2]"
				[scale]="0.92"
				castShadow
			>
				<ngt-mesh-standard-material vertexColors [roughness]="0.52" [metalness]="0.02" />
			</ngt-mesh>

			<!-- bowl lemon -->
			<ngt-mesh
				[geometry]="lemonGeometry"
				[position]="[0.34, 0.48, 0.28]"
				[rotation]="[0.18, 0.65, 0.34]"
				castShadow
			>
				<ngt-mesh-standard-material vertexColors [roughness]="0.48" [metalness]="0.02" />
			</ngt-mesh>

			<!-- leaning pear perched atop the fruit pile -->
			<ngt-group [position]="[-0.08, 0.64, -0.05]" [rotation]="[0.28, -0.5, -0.44]">
				<ngt-mesh [geometry]="pearGeometry" [scale]="0.92" castShadow>
					<ngt-mesh-standard-material vertexColors [roughness]="0.56" [metalness]="0.02" />
				</ngt-mesh>
				<ngt-mesh [geometry]="fruitStemGeometry" [position]="[0.06, 0.56, 0]">
					<ngt-mesh-standard-material color="#4d3524" [roughness]="0.92" [metalness]="0" />
				</ngt-mesh>
			</ngt-group>
		</ngt-group>

		<!-- foreground sculptural fruit and botanical leaves on the plinth -->
		<ngt-group>
			<!-- upright pear in foreground -->
			<ngt-group [position]="[-0.08, -0.28, 0.66]" [rotation.y]="0.45">
				<ngt-mesh [geometry]="pearGeometry" castShadow receiveShadow>
					<ngt-mesh-standard-material vertexColors [roughness]="0.54" [metalness]="0.02" />
				</ngt-mesh>
				<ngt-mesh [geometry]="fruitStemGeometry" [position]="[0.07, 0.62, 0]">
					<ngt-mesh-standard-material color="#4d3524" [roughness]="0.92" [metalness]="0" />
				</ngt-mesh>
			</ngt-group>

			<!-- foreground citrus orange -->
			<ngt-mesh
				[geometry]="orangeGeometry"
				[position]="[-0.86, -0.48, 0.78]"
				[rotation]="[0.2, 1.1, 0.15]"
				[scale]="0.96"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material vertexColors [roughness]="0.5" [metalness]="0.02" />
			</ngt-mesh>

			<!-- foreground Meyer lemon on lower plinth step -->
			<ngt-mesh
				[geometry]="lemonGeometry"
				[position]="[0.54, -0.56, 1.02]"
				[rotation]="[0.06, -0.48, 0.12]"
				castShadow
				receiveShadow
			>
				<ngt-mesh-standard-material vertexColors [roughness]="0.46" [metalness]="0.02" />
			</ngt-mesh>

			@for (leaf of plinthLeaves; track $index) {
				<ngt-mesh
					[geometry]="leafGeometry"
					[position]="leaf.position"
					[rotation]="leaf.rotation"
					[scale]="leaf.scale"
					castShadow
				>
					<ngt-mesh-standard-material vertexColors [roughness]="0.58" [metalness]="0.02" />
				</ngt-mesh>
			}
		</ngt-group>

		<ngts-orbit-controls [options]="orbitOptions()" />

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-effect-group [enabled]="enabled()">
				<ngtp-kuwahara [options]="options()" />
			</ngtp-effect-group>
			<ngtp-tone-mapping [options]="staticToneMapping" />
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		NgtArgs,
		NgtsContactShadows,
		NgtsOrbitControls,
		NgtpEffectComposer,
		NgtpEffectGroup,
		NgtpKuwahara,
		NgtpToneMapping,
	],
})
export class KuwaharaScene {
	enabled = input(true);
	options = input<NgtpKuwaharaOptions>({ radius: 6, sectorCount: 8 });
	mood = input<KuwaharaMood>('golden');
	autoRotate = input(true);

	protected readonly Math = Math;
	protected readonly THREE = THREE;

	protected readonly composerOptions = { multisampling: 0 };
	protected readonly staticToneMapping = { mode: ToneMappingMode.ACES_FILMIC };
	protected readonly contactShadowOptions = {
		position: [0, -1.04, 0] as [number, number, number],
		opacity: 0.45,
		scale: 9,
		blur: 2.2,
		far: 4.5,
		frames: 1,
		resolution: 256,
		color: '#3b2c1e',
	};

	protected readonly vaseLeaves = VASE_LEAVES;
	protected readonly plinthLeaves = PLINTH_LEAVES;
	protected readonly vaseBlossoms = VASE_BLOSSOMS;

	protected readonly vaseGeometry = createStonewareVaseGeometry();
	protected readonly bowlGeometry = createCeramicBowlGeometry();
	protected readonly orangeGeometry = createCitrusGeometry();
	protected readonly lemonGeometry = createLemonGeometry();
	protected readonly pearGeometry = createPearGeometry();
	protected readonly leafGeometry = createBotanicalLeafGeometry();
	protected readonly drapeGeometry = createDrapeGeometry();
	protected readonly stemGeometries = createStemGeometries();
	protected readonly fruitStemGeometry = createFruitStemGeometry();

	protected readonly moodConfig = computed(() => MOOD_CONFIGS[this.mood()]);
	protected readonly orbitOptions = computed(() => ({
		target: [0, 0.45, 0.1] as [number, number, number],
		autoRotate: this.autoRotate(),
		autoRotateSpeed: 0.55,
		enableDamping: this.autoRotate(),
		minDistance: 3.6,
		maxDistance: 11.5,
		maxPolarAngle: Math.PI / 2.04,
	}));

	private readonly store = injectStore();

	constructor() {
		// ensure demand frameloop repaints immediately when uniforms or lighting mood change
		effect(() => {
			this.enabled();
			this.options();
			this.mood();
			this.store.snapshot.invalidate();
		});

		inject(DestroyRef).onDestroy(() => {
			this.vaseGeometry.dispose();
			this.bowlGeometry.dispose();
			this.orangeGeometry.dispose();
			this.lemonGeometry.dispose();
			this.pearGeometry.dispose();
			this.leafGeometry.dispose();
			this.drapeGeometry.dispose();
			this.fruitStemGeometry.dispose();
			for (const stem of this.stemGeometries) {
				stem.dispose();
			}
		});
	}
}
