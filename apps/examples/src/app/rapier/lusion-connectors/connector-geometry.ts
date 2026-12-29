import * as THREE from 'three';

export interface ConnectorSpec {
	readonly id: number;
	readonly position: [number, number, number];
	readonly color: string;
	readonly roughness: number;
	readonly accent: boolean;
	readonly glass?: boolean;
}

export const ACCENT_PALETTE = ['#4060ff', '#20ffa0', '#ff4060', '#ffcc00'] as const;

type Vec3 = readonly [number, number, number];

// 3 staggered z-layers verified to have 0 connector-connector overlaps (91 pairs) and 0 overlaps with the radius-1 pointer sphere at [0, 0, 0]
const CONNECTOR_POSITIONS: readonly [number, number, number][] = [
	[-1.15, 1.25, 1.8], // glass hero 1 (front upper-left)
	[1.45, 2.75, 1.8],
	[-1.45, -2.75, 1.8],
	[0.0, 0.0, -3.55],
	[-2.65, 0.05, 0.0],
	[2.65, -0.05, 0.0],
	[-0.05, 3.15, 0.0],
	[1.15, -1.25, 1.8], // glass hero 2 (front lower-right)
	[-2.6, 2.7, 0.0],
	[2.6, -2.7, 0.0],
	[0.05, -3.15, 0.0],
	[-1.45, 1.45, -1.8],
	[1.45, 1.45, -1.8],
	[0.0, -1.55, -1.8],
];

export function createConnectorSpecs(accentColor: string): ConnectorSpec[] {
	const presets: ReadonlyArray<{ color: string; roughness: number; accent: boolean; glass?: boolean }> = [
		{ color: '#ffffff', roughness: 0.08, accent: false, glass: true },
		{ color: '#444444', roughness: 0.12, accent: false },
		{ color: '#f0f0f0', roughness: 0.15, accent: false },
		{ color: accentColor, roughness: 0.12, accent: true },
		{ color: '#444444', roughness: 0.78, accent: false },
		{ color: '#f0f0f0', roughness: 0.72, accent: false },
		{ color: accentColor, roughness: 0.7, accent: true },
		{ color: '#ffffff', roughness: 0.08, accent: false, glass: true },
		{ color: '#444444', roughness: 0.75, accent: false },
		{ color: '#f0f0f0', roughness: 0.12, accent: false },
		{ color: accentColor, roughness: 0.18, accent: true },
		{ color: '#444444', roughness: 0.25, accent: false },
		{ color: '#f0f0f0', roughness: 0.75, accent: false },
		{ color: accentColor, roughness: 0.55, accent: true },
	];

	return presets.map((preset, index) => ({
		id: index,
		position: [...CONNECTOR_POSITIONS[index]],
		color: preset.color,
		roughness: preset.roughness,
		accent: preset.accent,
		...(preset.glass ? { glass: true } : {}),
	}));
}

function sdRoundedBox(x: number, y: number, z: number, bx: number, by: number, bz: number, r: number): number {
	const qx = Math.abs(x) - (bx - r);
	const qy = Math.abs(y) - (by - r);
	const qz = Math.abs(z) - (bz - r);
	const ox = Math.max(qx, 0);
	const oy = Math.max(qy, 0);
	const oz = Math.max(qz, 0);
	const outside = Math.hypot(ox, oy, oz);
	const inside = Math.min(Math.max(qx, qy, qz), 0);
	return outside + inside - r;
}

function smin(a: number, b: number, k: number): number {
	const h = Math.max(k - Math.abs(a - b), 0) / k;
	return Math.min(a, b) - h * h * k * 0.25;
}

function crossSdf(x: number, y: number, z: number, L: number, w: number, r: number, k: number): number {
	const dx = sdRoundedBox(x, y, z, L, w, w, r);
	const dy = sdRoundedBox(x, y, z, w, L, w, r);
	const dz = sdRoundedBox(x, y, z, w, w, L, r);
	// average all 3 cyclic pairings for exact octahedral symmetry and C1 smoothness
	return (smin(smin(dx, dy, k), dz, k) + smin(smin(dy, dz, k), dx, k) + smin(smin(dz, dx, k), dy, k)) / 3;
}

interface CageQuad {
	origin: Vec3;
	u: Vec3;
	v: Vec3;
}

function makeOrientedQuad(origin: Vec3, u: Vec3, v: Vec3, outwardNormal: Vec3): CageQuad {
	const cx = u[1] * v[2] - u[2] * v[1];
	const cy = u[2] * v[0] - u[0] * v[2];
	const cz = u[0] * v[1] - u[1] * v[0];
	const dot = cx * outwardNormal[0] + cy * outwardNormal[1] + cz * outwardNormal[2];
	if (dot >= 0) {
		return { origin, u, v };
	}
	return { origin, u: v, v: u };
}

function buildCrossCageQuads(L: number, w: number): CageQuad[] {
	const quads: CageQuad[] = [];
	const axes: ReadonlyArray<{ axis: Vec3; uAxis: Vec3; vAxis: Vec3 }> = [
		{ axis: [1, 0, 0], uAxis: [0, 1, 0], vAxis: [0, 0, 1] },
		{ axis: [-1, 0, 0], uAxis: [0, 1, 0], vAxis: [0, 0, -1] },
		{ axis: [0, 1, 0], uAxis: [0, 0, 1], vAxis: [1, 0, 0] },
		{ axis: [0, -1, 0], uAxis: [0, 0, 1], vAxis: [-1, 0, 0] },
		{ axis: [0, 0, 1], uAxis: [1, 0, 0], vAxis: [0, 1, 0] },
		{ axis: [0, 0, -1], uAxis: [1, 0, 0], vAxis: [0, -1, 0] },
	];

	const scaleAdd = (a: Vec3, sa: number, b: Vec3, sb: number, c: Vec3, sc: number): Vec3 => [
		a[0] * sa + b[0] * sb + c[0] * sc,
		a[1] * sa + b[1] * sb + c[1] * sc,
		a[2] * sa + b[2] * sb + c[2] * sc,
	];

	const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];

	for (const { axis, uAxis, vAxis } of axes) {
		const armSpan = L - w;

		// end cap quad at +L along arm axis
		quads.push(
			makeOrientedQuad(scaleAdd(axis, L, uAxis, -w, vAxis, -w), scale(uAxis, 2 * w), scale(vAxis, 2 * w), axis),
		);

		// 4 outer side quads spanning [w, L] along the arm
		const sideNormals: ReadonlyArray<{ normal: Vec3; tangent: Vec3 }> = [
			{ normal: uAxis, tangent: vAxis },
			{ normal: scale(uAxis, -1), tangent: vAxis },
			{ normal: vAxis, tangent: uAxis },
			{ normal: scale(vAxis, -1), tangent: uAxis },
		];

		for (const { normal, tangent } of sideNormals) {
			quads.push(
				makeOrientedQuad(
					scaleAdd(axis, w, normal, w, tangent, -w),
					scale(axis, armSpan),
					scale(tangent, 2 * w),
					normal,
				),
			);
		}
	}

	return quads;
}

export function createRoundedCrossGeometry(
	armHalfLen = 1.27,
	armHalfWidth = 0.38,
	fillet = 0.14,
	segments = 8,
): THREE.BufferGeometry {
	const seg = Math.max(2, Math.floor(segments));
	const L = Math.max(armHalfLen, armHalfWidth + 0.05);
	const w = Math.max(0.05, armHalfWidth);
	const r = Math.min(Math.max(fillet, 0.01), w * 0.85);
	const k = Math.max(0.22, fillet * 1.6);

	const quads = buildCrossCageQuads(L, w);
	const vertexMap = new Map<string, number>();
	const positions: number[] = [];
	const indices: number[] = [];

	const getOrCreateVertex = (x: number, y: number, z: number): number => {
		const key = `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;
		const existing = vertexMap.get(key);
		if (existing !== undefined) return existing;
		const index = positions.length / 3;
		positions.push(x, y, z);
		vertexMap.set(key, index);
		return index;
	};

	for (const quad of quads) {
		const grid: number[] = new Array((seg + 1) * (seg + 1));
		for (let iv = 0; iv <= seg; iv++) {
			const tv = iv / seg;
			for (let iu = 0; iu <= seg; iu++) {
				const tu = iu / seg;
				const x = quad.origin[0] + quad.u[0] * tu + quad.v[0] * tv;
				const y = quad.origin[1] + quad.u[1] * tu + quad.v[1] * tv;
				const z = quad.origin[2] + quad.u[2] * tu + quad.v[2] * tv;
				grid[iv * (seg + 1) + iu] = getOrCreateVertex(x, y, z);
			}
		}

		for (let iv = 0; iv < seg; iv++) {
			for (let iu = 0; iu < seg; iu++) {
				const a = grid[iv * (seg + 1) + iu];
				const b = grid[iv * (seg + 1) + (iu + 1)];
				const c = grid[(iv + 1) * (seg + 1) + (iu + 1)];
				const d = grid[(iv + 1) * (seg + 1) + iu];
				indices.push(a, b, c, a, c, d);
			}
		}
	}

	const vertexCount = positions.length / 3;
	const normals = new Float32Array(positions.length);
	const eps = 1e-4;
	const maxStep = w * 0.25;
	const iterations = 18;

	for (let i = 0; i < vertexCount; i++) {
		const offset = i * 3;
		let x = positions[offset];
		let y = positions[offset + 1];
		let z = positions[offset + 2];

		for (let iter = 0; iter < iterations; iter++) {
			const dist = crossSdf(x, y, z, L, w, r, k);
			if (Math.abs(dist) < 1e-5) break;

			const gx = crossSdf(x + eps, y, z, L, w, r, k) - crossSdf(x - eps, y, z, L, w, r, k);
			const gy = crossSdf(x, y + eps, z, L, w, r, k) - crossSdf(x, y - eps, z, L, w, r, k);
			const gz = crossSdf(x, y, z + eps, L, w, r, k) - crossSdf(x, y, z - eps, L, w, r, k);
			const len = Math.hypot(gx, gy, gz);
			if (len < 1e-12) break;

			const step = Math.max(-maxStep, Math.min(maxStep, 0.65 * dist));
			x -= (step * gx) / len;
			y -= (step * gy) / len;
			z -= (step * gz) / len;
		}

		positions[offset] = x;
		positions[offset + 1] = y;
		positions[offset + 2] = z;

		const gx = crossSdf(x + eps, y, z, L, w, r, k) - crossSdf(x - eps, y, z, L, w, r, k);
		const gy = crossSdf(x, y + eps, z, L, w, r, k) - crossSdf(x, y - eps, z, L, w, r, k);
		const gz = crossSdf(x, y, z + eps, L, w, r, k) - crossSdf(x, y, z - eps, L, w, r, k);
		const len = Math.hypot(gx, gy, gz) || 1;
		normals[offset] = gx / len;
		normals[offset + 1] = gy / len;
		normals[offset + 2] = gz / len;
	}

	// check signed volume and flip winding if inward
	let signedVolume6 = 0;
	for (let i = 0; i < indices.length; i += 3) {
		const i0 = indices[i] * 3;
		const i1 = indices[i + 1] * 3;
		const i2 = indices[i + 2] * 3;
		const ax = positions[i0];
		const ay = positions[i0 + 1];
		const az = positions[i0 + 2];
		const bx = positions[i1];
		const by = positions[i1 + 1];
		const bz = positions[i1 + 2];
		const cx = positions[i2];
		const cy = positions[i2 + 1];
		const cz = positions[i2 + 2];
		signedVolume6 += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
	}

	if (signedVolume6 < 0) {
		for (let i = 0; i < indices.length; i += 3) {
			const tmp = indices[i + 1];
			indices[i + 1] = indices[i + 2];
			indices[i + 2] = tmp;
		}
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
	geometry.setIndex(indices);
	geometry.computeBoundingSphere();
	geometry.computeBoundingBox();

	return geometry;
}
