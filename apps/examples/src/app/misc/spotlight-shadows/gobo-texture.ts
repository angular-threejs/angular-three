import * as THREE from 'three';

interface Point2D {
	x: number;
	y: number;
}

interface BranchNode {
	x: number;
	y: number;
	angle: number;
	density: number;
}

const TILE_OFFSETS = [-1, 0, 1] as const;

function createRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function drawTiled(ctx: CanvasRenderingContext2D, size: number, draw: () => void): void {
	for (const ox of TILE_OFFSETS) {
		for (const oy of TILE_OFFSETS) {
			ctx.save();
			ctx.translate(ox * size, oy * size);
			draw();
			ctx.restore();
		}
	}
}

function sampleQuadratic(p0: Point2D, p1: Point2D, p2: Point2D, t: number): { x: number; y: number; angle: number } {
	const inv = 1 - t;
	const x = inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x;
	const y = inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y;
	const dx = 2 * inv * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
	const dy = 2 * inv * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
	return { x, y, angle: Math.atan2(dy, dx) };
}

function drawLeaf(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	angle: number,
	length: number,
	width: number,
	fillStyle: string,
): void {
	ctx.save();
	ctx.translate(x, y);
	ctx.rotate(angle);
	ctx.fillStyle = fillStyle;
	ctx.beginPath();
	ctx.moveTo(0, 0);
	ctx.quadraticCurveTo(length * 0.42, -width * 0.55, length, 0);
	ctx.quadraticCurveTo(length * 0.42, width * 0.55, 0, 0);
	ctx.closePath();
	ctx.fill();
	ctx.restore();
}

export function createCanopyGoboTexture(size = 512): THREE.CanvasTexture {
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;

	const ctx = canvas.getContext('2d');
	if (ctx) {
		const random = createRandom(4207);

		// black = open sky (passes light); white/bright gray = foliage (casts shadow via .g / .xyz)
		ctx.fillStyle = '#000000';
		ctx.fillRect(0, 0, size, size);

		const nodes: BranchNode[] = [];
		const primaryBranches: Array<{ p0: Point2D; p1: Point2D; p2: Point2D; width: number }> = [
			{
				p0: { x: size * 0.04, y: size * 0.14 },
				p1: { x: size * 0.36, y: size * 0.24 },
				p2: { x: size * 0.78, y: size * 0.12 },
				width: size * 0.015,
			},
			{
				p0: { x: size * 0.92, y: size * 0.28 },
				p1: { x: size * 0.58, y: size * 0.42 },
				p2: { x: size * 0.18, y: size * 0.54 },
				width: size * 0.014,
			},
			{
				p0: { x: size * 0.12, y: size * 0.78 },
				p1: { x: size * 0.48, y: size * 0.72 },
				p2: { x: size * 0.88, y: size * 0.86 },
				width: size * 0.014,
			},
			{
				p0: { x: size * 0.74, y: size * 0.02 },
				p1: { x: size * 0.84, y: size * 0.38 },
				p2: { x: size * 0.68, y: size * 0.76 },
				width: size * 0.012,
			},
			{
				p0: { x: size * 0.24, y: size * 0.96 },
				p1: { x: size * 0.16, y: size * 0.62 },
				p2: { x: size * 0.34, y: size * 0.3 },
				width: size * 0.011,
			},
		];

		// soft grayscale edge halo keeps alphaTest responsive across the slider range
		ctx.shadowColor = '#c8c8c8';
		ctx.shadowBlur = size * 0.007;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';

		// draw primary boughs and collect twig/leaf attachment nodes
		for (const branch of primaryBranches) {
			drawTiled(ctx, size, () => {
				ctx.strokeStyle = '#ffffff';
				ctx.lineWidth = branch.width;
				ctx.beginPath();
				ctx.moveTo(branch.p0.x, branch.p0.y);
				ctx.quadraticCurveTo(branch.p1.x, branch.p1.y, branch.p2.x, branch.p2.y);
				ctx.stroke();
			});

			for (const t of [0.16, 0.38, 0.62, 0.84]) {
				const sample = sampleQuadratic(branch.p0, branch.p1, branch.p2, t);
				nodes.push({ x: sample.x, y: sample.y, angle: sample.angle, density: 1 });

				// spawn lateral twig off the bough
				const side = random() < 0.5 ? -1 : 1;
				const twigAngle = sample.angle + side * (0.45 + random() * 0.5);
				const twigLength = size * (0.1 + random() * 0.09);
				const midAngle = twigAngle + side * (0.12 - random() * 0.24);
				const p1: Point2D = {
					x: sample.x + Math.cos(midAngle) * twigLength * 0.55,
					y: sample.y + Math.sin(midAngle) * twigLength * 0.55,
				};
				const p2: Point2D = {
					x: sample.x + Math.cos(twigAngle) * twigLength,
					y: sample.y + Math.sin(twigAngle) * twigLength,
				};

				drawTiled(ctx, size, () => {
					ctx.strokeStyle = '#ececec';
					ctx.lineWidth = branch.width * 0.52;
					ctx.beginPath();
					ctx.moveTo(sample.x, sample.y);
					ctx.quadraticCurveTo(p1.x, p1.y, p2.x, p2.y);
					ctx.stroke();
				});

				const tip = sampleQuadratic(sample, p1, p2, 0.9);
				nodes.push({ x: tip.x, y: tip.y, angle: tip.angle, density: 0.85 });
			}
		}

		// paint layered botanical leaf clusters along boughs and twig tips
		const leafShades = ['#d8d8d8', '#e6e6e6', '#f2f2f2', '#ffffff'] as const;

		for (const node of nodes) {
			const leafCount = Math.round((4 + random() * 3) * node.density);

			for (let i = 0; i < leafCount; i++) {
				const spread = (i / Math.max(leafCount - 1, 1) - 0.5) * 2.4 + (random() - 0.5) * 0.45;
				const leafAngle = node.angle + spread;
				const offsetDist = size * (0.005 + random() * 0.028);
				const lx = node.x + Math.cos(leafAngle) * offsetDist;
				const ly = node.y + Math.sin(leafAngle) * offsetDist;
				const length = size * (0.068 + random() * 0.06);
				const width = length * (0.4 + random() * 0.14);
				const shade = leafShades[Math.floor(random() * leafShades.length)];

				drawTiled(ctx, size, () => {
					drawLeaf(ctx, lx, ly, leafAngle, length, width, shade);
				});
			}
		}
	}

	const texture = new THREE.CanvasTexture(canvas);
	texture.wrapS = THREE.RepeatWrapping;
	texture.wrapT = THREE.RepeatWrapping;
	texture.needsUpdate = true;
	return texture;
}
