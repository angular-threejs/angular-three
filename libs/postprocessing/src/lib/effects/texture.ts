import {
	CUSTOM_ELEMENTS_SCHEMA,
	ChangeDetectionStrategy,
	Component,
	computed,
	effect,
	input,
	untracked,
} from '@angular/core';
import { NgtArgs, injectStore, loaderResource, omit, pick } from 'angular-three';
import { TextureEffect } from 'postprocessing';
import * as THREE from 'three';

export type TextureOptions = Omit<ConstructorParameters<typeof TextureEffect>[0], 'texture'> & {
	texture?: THREE.Texture;
	textureSrc?: string;
	opacity?: number;
};

@Component({
	selector: 'ngtp-texture',
	template: `
		<ngt-primitive *args="[effect()]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtpTexture {
	options = input({} as TextureOptions);

	private textureSrc = pick(this.options, 'textureSrc');
	private texture = pick(this.options, 'texture');
	private opacity = pick(this.options, 'opacity');
	private ctorOptions = omit(this.options, ['textureSrc', 'texture', 'opacity']);

	private store = injectStore();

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
		return new TextureEffect({ ...this.ctorOptions(), texture: t });
	});

	constructor() {
		effect(() => {
			const effect = this.effect();
			if (!effect) return;

			const nextOpacity = this.opacity() ?? 1;
			if (effect.blendMode.opacity.value !== nextOpacity) {
				const invalidate = this.store.invalidate();
				effect.blendMode.opacity.value = nextOpacity;
				invalidate();
			}
		});

		effect(() => {
			const effect = this.effect();
			if (!effect) return;

			const t = this.resolvedTexture();
			if (!t || effect.texture === t) return;

			const invalidate = this.store.invalidate();
			effect.texture = t;
			invalidate();
		});

		effect((onCleanup) => {
			const effect = this.effect();
			if (!effect) return;
			onCleanup(() => effect.dispose());
		});
	}
}
