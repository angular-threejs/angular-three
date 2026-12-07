import { Component, viewChild } from '@angular/core';
import { NgtTestBed } from 'angular-three/testing';
import { createRequire } from 'node:module';
import { Texture, WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { NgtsAccumulativeShadows } from './accumulative-shadows';

// Use the real lightmap implementation without loading unrelated browser-only exports.
vi.mock('angular-three-soba/vanilla-exports', () =>
	createRequire(import.meta.url)('@pmndrs/vanilla/core/AccumulativeShadows.cjs.js'),
);

@Component({
	template: `
		<ngts-accumulative-shadows [options]="{ temporal: true }" />
	`,
	imports: [NgtsAccumulativeShadows],
})
class SceneGraph {
	shadows = viewChild.required(NgtsAccumulativeShadows);
}

describe(NgtsAccumulativeShadows.name, () => {
	it.each([false, true])('restores the environment after baking (render throws: %s)', (throws) => {
		const { scene, sceneGraphComponentRef, store } = NgtTestBed.create(SceneGraph, {
			canvasConfiguration: {
				gl: (options) => {
					const renderer = new WebGLRenderer(options);
					vi.spyOn(renderer, 'setRenderTarget').mockImplementation(() => undefined);
					return renderer;
				},
			},
		});
		const shadows = sceneGraphComponentRef.instance.shadows();
		const environment = new Texture();
		scene.environment = environment;
		const render = vi.spyOn(store.snapshot.gl, 'render').mockImplementation(() => {
			expect(scene.environment).toBeNull();
			if (throws) throw new Error('bake failed');
		});

		try {
			if (throws) expect(() => shadows.update(2)).toThrow('bake failed');
			else shadows.update(2);
			expect(render).toHaveBeenCalledTimes(throws ? 1 : 2);
			expect(scene.environment).toBe(environment);
			expect(shadows.lightsRef().nativeElement.visible).toBe(false);
		} finally {
			render.mockRestore();
			environment.dispose();
		}
	});
});
