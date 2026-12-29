import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	input,
	untracked,
} from '@angular/core';
import { NgtArgs, loaderResource, pick } from 'angular-three';
import { TextureEffect } from 'postprocessing';
import * as THREE from 'three';

export type TextureOptions = Omit<NonNullable<ConstructorParameters<typeof TextureEffect>[0]>, 'texture'> & {
	texture?: THREE.Texture;
	textureSrc?: string;
	opacity?: number;
};

@Component({
	selector: 'ngtp-texture',
	template: `
		<ngt-primitive *args="[effect()]" [parameters]="parameters()" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpTexture {
	options = input({} as TextureOptions);

	private textureSrc = pick(this.options, 'textureSrc');
	private texture = pick(this.options, 'texture');

	private loadedTexture = loaderResource(
		() => THREE.TextureLoader,
		() => this.textureSrc() || '',
		{
			onLoad: (texture) => {
				if (!texture) return;
				texture.colorSpace = THREE.SRGBColorSpace;
				texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
			},
		},
	);

	private resolvedTexture = computed(() => this.loadedTexture.value() || this.texture());
	private hasTexture = computed(() => Boolean(this.resolvedTexture()));

	effect = computed(() => {
		if (!this.hasTexture()) return null;
		const t = untracked(this.resolvedTexture);
		if (!t) return null;
		return new TextureEffect({ texture: t });
	});

	protected parameters = computed(() => {
		const opts = this.options();
		const params: Record<string, unknown> = {};

		const t = this.resolvedTexture();
		if (t) params['texture'] = t;
		if (opts.aspectCorrection !== undefined) params['aspectCorrection'] = opts.aspectCorrection;
		if (opts.blendFunction !== undefined) params['blendMode.blendFunction'] = opts.blendFunction;
		if (opts.opacity !== undefined) params['blendMode.opacity.value'] = opts.opacity;

		return params;
	});

	constructor() {
		effect((onCleanup) => {
			const eff = this.effect();
			if (!eff) return;
			onCleanup(() => eff.dispose());
		});
	}
}
