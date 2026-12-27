import { LookupTexture } from 'postprocessing';

type RGB = [number, number, number];
type GradeFn = (rgb: RGB) => RGB;

function clamp(x: number, lo = 0, hi = 1): number {
	return Math.min(hi, Math.max(lo, x));
}

function mix(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function luma([r, g, b]: RGB): number {
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = clamp((x - edge0) / (edge1 - edge0));
	return t * t * (3 - 2 * t);
}

function saturate(rgb: RGB, amount: number): RGB {
	const y = luma(rgb);
	return [mix(y, rgb[0], amount), mix(y, rgb[1], amount), mix(y, rgb[2], amount)];
}

function contrast(rgb: RGB, amount: number): RGB {
	return [(rgb[0] - 0.5) * amount + 0.5, (rgb[1] - 0.5) * amount + 0.5, (rgb[2] - 0.5) * amount + 0.5];
}

function softLightChannel(base: number, blend: number): number {
	const a = clamp(base);
	const b = clamp(blend);
	return (1 - 2 * b) * a * a + 2 * b * a;
}

function softLight(base: RGB, blend: RGB, amount = 1): RGB {
	return [
		mix(base[0], softLightChannel(base[0], blend[0]), amount),
		mix(base[1], softLightChannel(base[1], blend[1]), amount),
		mix(base[2], softLightChannel(base[2], blend[2]), amount),
	];
}

function splitTone(rgb: RGB, shadow: RGB, highlight: RGB, amount: number): RGB {
	const t = smoothstep(0.15, 0.85, luma(rgb));
	const tint: RGB = [
		mix(shadow[0], highlight[0], t),
		mix(shadow[1], highlight[1], t),
		mix(shadow[2], highlight[2], t),
	];
	return softLight(rgb, tint, amount);
}

export const GRADES = {
	'Teal & orange': (rgb: RGB): RGB => {
		let c = contrast(rgb, 1.12);
		c = saturate(c, 1.15);
		return splitTone(c, [0.05, 0.45, 0.58], [1.0, 0.62, 0.25], 0.65);
	},
	Noir: (rgb: RGB): RGB => {
		const y = clamp(luma(rgb));
		const curved = smoothstep(0.04, 0.96, y);
		const c = contrast([curved, curved, curved], 1.25);
		return [c[0] * 0.97, c[1] * 0.99, c[2] * 1.04];
	},
	'Faded film': (rgb: RGB): RGB => {
		let c = saturate(rgb, 0.78);
		c = splitTone(c, [0.35, 0.45, 0.42], [0.95, 0.84, 0.68], 0.45);
		return [0.08 + c[0] * 0.84, 0.075 + c[1] * 0.83, 0.07 + c[2] * 0.78];
	},
	Cyberpunk: (rgb: RGB): RGB => {
		let c = contrast(rgb, 1.2);
		c = saturate(c, 1.35);
		c = splitTone(c, [0.42, 0.06, 0.68], [0.1, 0.95, 1.0], 0.75);
		return [c[0] * 1.08, c[1] * 0.94, c[2] * 1.12];
	},
	'Golden hour': (rgb: RGB): RGB => {
		let c = saturate(rgb, 1.22);
		c = splitTone(c, [0.45, 0.22, 0.16], [1.0, 0.82, 0.42], 0.6);
		return [c[0] * 1.08, c[1] * 1.01, c[2] * 0.86];
	},
	'Night vision': (rgb: RGB): RGB => {
		const y = clamp(luma(rgb));
		const g = clamp(Math.pow(y, 0.75) * 1.15);
		return [g * 0.14, clamp(0.05 + g * 0.95), g * 0.22];
	},
} satisfies Record<string, GradeFn>;

export type Grade = keyof typeof GRADES;

export const GRADE_NAMES = Object.keys(GRADES) as Grade[];

function buildLUT(name: Grade, gradeFn: GradeFn): LookupTexture {
	const lut = LookupTexture.createNeutral(32);
	const data = lut.image.data as Float32Array;

	for (let i = 0; i < data.length; i += 4) {
		const [r, g, b] = gradeFn([data[i], data[i + 1], data[i + 2]]);
		data[i] = clamp(r);
		data[i + 1] = clamp(g);
		data[i + 2] = clamp(b);
	}

	lut.name = name;
	lut.convertToUint8();
	return lut;
}

export function createLUTs(): Record<Grade, LookupTexture> {
	const result = {} as Record<Grade, LookupTexture>;
	for (const name of GRADE_NAMES) {
		result[name] = buildLUT(name, GRADES[name]);
	}
	return result;
}
