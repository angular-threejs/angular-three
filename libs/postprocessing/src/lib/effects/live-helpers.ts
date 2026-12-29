import { BloomEffect, BloomEffectOptions, DepthOfFieldEffect, MaskFunction, Resolution } from 'postprocessing';

export interface ResolutionOptions {
	resolutionScale?: number;
	resolutionX?: number;
	resolutionY?: number;
	width?: number;
	height?: number;
}

export function applyResolution(resolution: Resolution, options: ResolutionOptions, defaultScale: number): boolean {
	const prevScale = resolution.scale;
	const prevWidth = resolution.preferredWidth;
	const prevHeight = resolution.preferredHeight;

	// set scale before preferred dimensions because Resolution.scale setter resets preferredSize to AUTO_SIZE
	resolution.scale = options.resolutionScale ?? defaultScale;
	resolution.preferredWidth = options.resolutionX ?? options.width ?? Resolution.AUTO_SIZE;
	resolution.preferredHeight = options.resolutionY ?? options.height ?? Resolution.AUTO_SIZE;

	return (
		resolution.scale !== prevScale ||
		resolution.preferredWidth !== prevWidth ||
		resolution.preferredHeight !== prevHeight
	);
}

export function syncBloomLuminance(
	bloom: BloomEffect,
	options: { luminanceThreshold?: number; luminanceSmoothing?: number },
): boolean {
	const threshold = options.luminanceThreshold ?? 1;
	const smoothing = options.luminanceSmoothing ?? 0.03;
	const mat = bloom.luminanceMaterial;
	const prevThreshold = mat.threshold;
	const prevSmoothing = mat.smoothing;
	const hadDefine = 'THRESHOLD' in mat.defines;

	mat.threshold = threshold;
	mat.smoothing = smoothing;

	const hasDefine = 'THRESHOLD' in mat.defines;
	if (hadDefine !== hasDefine) {
		mat.needsUpdate = true;
	}

	return mat.threshold !== prevThreshold || mat.smoothing !== prevSmoothing || hadDefine !== hasDefine;
}

export function buildBloomParameters(options: Omit<BloomEffectOptions, 'blendFunction'>): Record<string, unknown> {
	const params: Record<string, unknown> = {};

	if (options.intensity !== undefined) params['intensity'] = options.intensity;
	if (options.radius !== undefined) params['mipmapBlurPass.radius'] = options.radius;
	if (options.levels !== undefined) params['mipmapBlurPass.levels'] = options.levels;
	if (options.kernelSize !== undefined) params['blurPass.kernelSize'] = options.kernelSize;

	return params;
}

const appliedMaskFunctions = new WeakMap<DepthOfFieldEffect, MaskFunction>();

export function syncDofMaskFunction(dof: DepthOfFieldEffect, maskFunction: MaskFunction | undefined): boolean {
	const next = maskFunction ?? MaskFunction.MULTIPLY_RGB_SET_ALPHA;
	const prev = appliedMaskFunctions.get(dof) ?? MaskFunction.MULTIPLY_RGB_SET_ALPHA;
	if (next === prev) return false;
	dof.maskFunction = next;
	appliedMaskFunctions.set(dof, next);
	return true;
}

export function buildDofParameters(
	options: Partial<Omit<NonNullable<ConstructorParameters<typeof DepthOfFieldEffect>[1]>, 'target'>> & {
		opacity?: number;
		maskFunction?: MaskFunction;
	},
): Record<string, unknown> {
	const params: Record<string, unknown> = {};

	if (options.bokehScale !== undefined) params['bokehScale'] = options.bokehScale;

	const focusRange = options.focusRange ?? options.worldFocusRange ?? options.focalLength;
	if (focusRange !== undefined) params['cocMaterial.focusRange'] = focusRange;

	if (options.blendFunction !== undefined) params['blendMode.blendFunction'] = options.blendFunction;
	if (options.opacity !== undefined) params['blendMode.opacity.value'] = options.opacity;

	return params;
}
