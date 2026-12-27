import { ChangeDetectionStrategy, Component, computed, CUSTOM_ELEMENTS_SCHEMA, input } from '@angular/core';
import { Meta } from '@storybook/angular';
import { extend, NgtArgs } from 'angular-three';
import { NgtsSpriteAnimator, NgtsSpriteAnimatorOptions } from 'angular-three-soba/abstractions';
import { DoubleSide, GridHelper, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { number, storyDecorators, storyObject } from '../setup-canvas';

function createSpriteSheetDataUrl(frameCount = 8, frameSize = 64): string {
	if (typeof document === 'undefined') return '';

	const canvas = document.createElement('canvas');
	canvas.width = frameCount * frameSize;
	canvas.height = frameSize;

	const ctx = canvas.getContext('2d');
	if (!ctx) return '';

	ctx.clearRect(0, 0, canvas.width, canvas.height);

	for (let i = 0; i < frameCount; i++) {
		const cx = i * frameSize + frameSize / 2;
		const cy = frameSize / 2;
		const phase = (i / frameCount) * Math.PI * 2;
		const hue = (i * 45 + 190) % 360;
		const pulse = 0.82 + 0.18 * Math.sin(phase);

		ctx.save();
		ctx.translate(cx, cy);

		// Soft outer aura (visibly affected by alphaTest)
		const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, frameSize * 0.46 * pulse);
		glow.addColorStop(0, `hsla(${hue}, 100%, 75%, 0.95)`);
		glow.addColorStop(0.55, `hsla(${(hue + 35) % 360}, 95%, 55%, 0.45)`);
		glow.addColorStop(1, `hsla(${hue}, 100%, 50%, 0)`);
		ctx.fillStyle = glow;
		ctx.beginPath();
		ctx.arc(0, 0, frameSize * 0.46, 0, Math.PI * 2);
		ctx.fill();

		// Rotating geometric star petals
		ctx.save();
		ctx.rotate(phase * 0.5);
		const points = 6;
		const outerR = frameSize * 0.36 * pulse;
		const innerR = frameSize * 0.16;
		ctx.beginPath();
		for (let p = 0; p < points * 2; p++) {
			const r = p % 2 === 0 ? outerR : innerR;
			const a = (p * Math.PI) / points;
			const x = Math.cos(a) * r;
			const y = Math.sin(a) * r;
			if (p === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.closePath();
		ctx.fillStyle = `hsl(${hue}, 95%, 62%)`;
		ctx.fill();
		ctx.lineWidth = 2;
		ctx.strokeStyle = '#ffffff';
		ctx.stroke();
		ctx.restore();

		// Directional marker notch to make flipX immediately visible
		ctx.fillStyle = `hsl(${(hue + 140) % 360}, 100%, 65%)`;
		ctx.beginPath();
		ctx.arc(frameSize * 0.24, -frameSize * 0.16, 4.5, 0, Math.PI * 2);
		ctx.fill();

		// Bright pulsing inner orb
		ctx.fillStyle = '#ffffff';
		ctx.beginPath();
		ctx.arc(0, 0, 5.5 + 2.5 * Math.cos(phase), 0, Math.PI * 2);
		ctx.fill();

		ctx.restore();
	}

	return canvas.toDataURL('image/png');
}

@Component({
	template: `
		<ngts-sprite-animator [textureImageURL]="spriteUrl" [options]="animatorOptions()" />

		<ngt-mesh [position]="[0, 0.01, 0]" [rotation]="[-Math.PI / 2, 0, 0]">
			<ngt-ring-geometry *args="[0.95, 1.15, 48]" />
			<ngt-mesh-basic-material color="#38bdf8" [side]="DoubleSide" [transparent]="true" [opacity]="0.45" />
		</ngt-mesh>

		<ngt-grid-helper *args="[10, 10, '#334155', '#1e293b']" />
	`,
	imports: [NgtArgs, NgtsSpriteAnimator],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class DefaultSpriteAnimatorStory {
	protected readonly Math = Math;
	protected readonly DoubleSide = DoubleSide;

	options = input({} as NgtsSpriteAnimatorOptions);

	protected spriteUrl = createSpriteSheetDataUrl(8, 64);

	protected animatorOptions = computed<NgtsSpriteAnimatorOptions>(() => ({
		...this.options(),
		numberOfFrames: 8,
		scale: [2.5, 2.5, 1],
		position: [0, 1.35, 0],
	}));

	constructor() {
		extend({ GridHelper, Mesh, MeshBasicMaterial, RingGeometry });
	}
}

export default {
	title: 'Abstractions/SpriteAnimator',
	decorators: storyDecorators(),
} as Meta;

export const Default = storyObject(DefaultSpriteAnimatorStory, {
	background: '#0f172a',
	camera: { position: [3.2, 2.4, 4.8], fov: 50 },
	argsOptions: {
		options: {
			fps: number(12, { min: 1, max: 30, step: 1 }),
			loop: true,
			autoPlay: true,
			asSprite: true,
			flipX: false,
			alphaTest: number(0.01, { min: 0, max: 0.5, step: 0.01 }),
		},
	},
});
