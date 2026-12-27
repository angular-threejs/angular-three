import { ComponentRef, Type } from '@angular/core';
import { NgtTestBed } from 'angular-three/testing';

const WEBGL2_MAX_SAMPLES = 0x8d57;

export interface PostprocessingMockCanvasOptions {
	width?: number;
	height?: number;
	beforeReturn?: (canvas: HTMLCanvasElement) => void;
}

function patchWebGL2Context(ctx: Record<string, unknown>): void {
	const existingGetContextAttributes = ctx['getContextAttributes'];
	if (typeof existingGetContextAttributes !== 'function' || existingGetContextAttributes.call(ctx) === undefined) {
		ctx['getContextAttributes'] = () => ({
			alpha: true,
			antialias: false,
			depth: true,
			stencil: true,
			premultipliedAlpha: true,
			preserveDrawingBuffer: false,
			failIfMajorPerformanceCaveat: false,
			desynchronized: false,
			powerPreference: 'default',
		});
	}

	const originalGetParameter = ctx['getParameter'];
	if (typeof originalGetParameter === 'function') {
		const maxSamplesParam = typeof ctx['MAX_SAMPLES'] === 'number' ? ctx['MAX_SAMPLES'] : WEBGL2_MAX_SAMPLES;
		ctx['getParameter'] = function (this: unknown, paramId: number) {
			if (paramId === maxSamplesParam) {
				return 8;
			}
			return originalGetParameter.call(this, paramId);
		};
	}

	const originalGetExtension = ctx['getExtension'];
	if (typeof originalGetExtension === 'function') {
		ctx['getExtension'] = function (this: unknown, name: string) {
			if (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float') {
				return {};
			}
			return originalGetExtension.call(this, name);
		};
	}
}

/**
 * Returns `mockCanvasOptions` for `NgtTestBed.create(...)` that patches the mock WebGL2 context
 * with `getContextAttributes()` and `getParameter(MAX_SAMPLES)` so `EffectComposer` and
 * postprocessing passes instantiate and render cleanly in jsdom.
 */
export function postprocessingMockCanvasOptions(
	options: PostprocessingMockCanvasOptions = {},
): PostprocessingMockCanvasOptions {
	const { beforeReturn, ...rest } = options;

	return {
		...rest,
		beforeReturn: (canvas: HTMLCanvasElement) => {
			const originalGetContext = canvas.getContext.bind(canvas);
			canvas.getContext = ((contextId: string, contextOptions?: unknown) => {
				const ctx = originalGetContext(contextId, contextOptions);
				if (ctx && contextId.startsWith('webgl')) {
					patchWebGL2Context(ctx as unknown as Record<string, unknown>);
				}
				return ctx;
			}) as HTMLCanvasElement['getContext'];

			beforeReturn?.(canvas);
		},
	};
}

export function createPostprocessingTestBed<T extends Type<unknown>>(
	sceneGraph: T,
	options?: Parameters<typeof NgtTestBed.create<T>>[1],
): Omit<ReturnType<typeof NgtTestBed.create<T>>, 'sceneGraphComponentRef'> & {
	sceneGraphComponentRef: ComponentRef<InstanceType<T>>;
} {
	const result = NgtTestBed.create(sceneGraph, {
		...options,
		mockCanvasOptions: postprocessingMockCanvasOptions(options?.mockCanvasOptions),
	});
	return result as unknown as Omit<ReturnType<typeof NgtTestBed.create<T>>, 'sceneGraphComponentRef'> & {
		sceneGraphComponentRef: ComponentRef<InstanceType<T>>;
	};
}
