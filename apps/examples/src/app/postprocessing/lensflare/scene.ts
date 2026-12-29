import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	effect,
	input,
	untracked,
	viewChild,
} from '@angular/core';
import {
	type LensFlareOptions,
	NgtpBloom,
	NgtpEffectComposer,
	NgtpLensFlare,
	NgtpSMAA,
	NgtpVignette,
} from 'angular-three-postprocessing';
import { NgtsOrbitControls } from 'angular-three-soba/controls';
import { textureResource } from 'angular-three-soba/loaders';
import { NgtsEnvironment } from 'angular-three-soba/staging';
import { GlassSphere } from './glass-sphere';
import { SkyBox } from './sky-box';

export type LensFlareEffectConfig = Partial<
	Omit<LensFlareOptions, 'position' | 'followMouse' | 'smoothTime' | 'opacity' | 'lensDirtTexture'>
>;

@Component({
	selector: 'app-scene-graph',
	template: `
		<app-sky-box />
		<ngts-environment [options]="envOptions" />
		<app-glass-sphere />
		<ngts-orbit-controls [options]="orbitOptions" />
		<ngt-directional-light [intensity]="3 * Math.PI" [position]="[-25, 60, -60]" />

		<ngtp-effect-composer [options]="composerOptions">
			<ngtp-lens-flare [options]="lensFlareOptions()" />
			<ngtp-vignette />
			<ngtp-bloom [options]="bloomOptions" />
			<ngtp-smaa />
		</ngtp-effect-composer>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [
		SkyBox,
		NgtsEnvironment,
		GlassSphere,
		NgtsOrbitControls,
		NgtpEffectComposer,
		NgtpLensFlare,
		NgtpVignette,
		NgtpBloom,
		NgtpSMAA,
	],
})
export class SceneGraph {
	position = input<[number, number, number]>([-25, 6, -60]);
	followMouse = input(false);
	smoothTime = input(0.7);
	flareConfig = input<LensFlareEffectConfig>({});

	protected readonly Math = Math;
	protected readonly envOptions = { files: './lensflare/background.hdr', background: true };
	protected readonly orbitOptions = { zoomSpeed: 4, maxDistance: 45, enablePan: false };
	protected readonly composerOptions = { multisampling: 0 };
	protected readonly bloomOptions = {
		mipmapBlur: true,
		radius: 0.9,
		luminanceThreshold: 0.966,
		intensity: 2,
		levels: 4,
	};

	private readonly lensDirtTexture = textureResource(() => './lensflare/lensDirtTexture.png');
	private readonly lensFlareRef = viewChild(NgtpLensFlare);
	private lastEffectTime = 0;

	// split effect-rebuilding options from runtime tracking inputs so position/mouse tweaks never rebuild the effect
	private readonly effectConfig = computed(() => {
		const prevUniforms = untracked(() => this.lensFlareRef()?.effect().uniforms);
		if (prevUniforms) {
			this.lastEffectTime = prevUniforms.get('time')?.value ?? this.lastEffectTime;
		}
		return {
			...this.flareConfig(),
			opacity: prevUniforms?.get('opacity')?.value ?? 0,
			lensDirtTexture: this.lensDirtTexture.value() ?? null,
		};
	});

	protected readonly lensFlareOptions = computed<Partial<LensFlareOptions>>(() => ({
		...this.effectConfig(),
		position: this.position(),
		followMouse: this.followMouse(),
		smoothTime: this.smoothTime(),
	}));

	constructor() {
		// carry forward animation time when appearance controls recreate LensFlareEffect
		effect(() => {
			const flareEffect = this.lensFlareRef()?.effect();
			const timeUniform = flareEffect?.uniforms.get('time');
			if (timeUniform && timeUniform.value === 0 && this.lastEffectTime > 0) {
				timeUniform.value = this.lastEffectTime;
			}
		});
	}
}
