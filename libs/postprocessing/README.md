# `angular-three-postprocessing`

This is the main entry point for post-processing effects in Angular Three. It provides a way to apply various visual effects to your 3D scene after it has been rendered. This library relies on `maath`, `three-stdlib`, and `postprocessing` as dependencies.

## Documentation

All public APIs are documented with JSDoc comments. Your IDE will provide inline documentation, parameter hints, and examples as you code.

## Installation

```bash
npm install angular-three-postprocessing three-stdlib maath postprocessing
# yarn add angular-three-postprocessing three-stdlib maath postprocessing
# pnpm add angular-three-postprocessing three-stdlib maath postprocessing
```

## NgtpEffectComposer

This is a wrapper component that manages and applies post-processing effects to your scene. It takes content children of effects and applies them in the order they are provided.

### Usage

```html
<ngtp-effect-composer [options]="{ multisampling: 0 }">
	<ngtp-bloom [options]="{ luminanceThreshold: 0.9, intensity: 0.5 }" />
	<ngtp-vignette [options]="{ darkness: 0.5 }" />
</ngtp-effect-composer>
```

### Options (NgtpEffectComposerOptions)

| Property             | Description                                                                                                                                                | Default Value |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `enabled`            | Whether the effect composer is enabled.                                                                                                                    | true          |
| `depthBuffer`        | Whether to use a depth buffer.                                                                                                                             | undefined     |
| `enableNormalPass`   | Whether to enable the normal pass. This is only used for SSGI currently.                                                                                   | undefined     |
| `stencilBuffer`      | Whether to use a stencil buffer.                                                                                                                           | undefined     |
| `autoClear`          | Whether to automatically clear the output buffer before rendering.                                                                                         | true          |
| `resolutionScale`    | A scaling factor for the resolution of the effect composer.                                                                                                | undefined     |
| `multisampling`      | The number of samples to use for multisample anti-aliasing (MSAA). Set to 0 to disable MSAA.                                                               | 8             |
| `frameBufferType`    | The data type to use for the frame buffer.                                                                                                                 | HalfFloatType |
| `renderPriority`     | The render priority of the effect composer.                                                                                                                | 1             |
| `camera`             | The camera to use for rendering. If not provided, the default camera from the store will be used.                                                          | undefined     |
| `scene`              | The scene to render. If not provided, the default scene from the store will be used.                                                                       | undefined     |
| `autoRenderToScreen` | Whether the last pass automatically renders to screen. Set to `false` when rendering offscreen or managing `renderToScreen` manually.                      | true          |
| `mergeMode`          | How contiguous effects are merged into `EffectPass` instances (`'auto'`, `'all'`, or `'none'`). `'all'` merges unconditionally and may throw on conflicts. | `'auto'`      |
| `renderPass`         | Optional factory `(scene, camera) => Pass` to supply a custom initial render pass instead of the default `RenderPass`.                                     | undefined     |

## NgtpEffectGroup

Groups child effects into dedicated passes whose `enabled` state can be toggled at runtime without recompiling shaders or rebuilding composer passes.

### Usage

```html
<ngtp-effect-composer>
	<ngtp-effect-group [enabled]="effectsEnabled()">
		<ngtp-bloom [options]="{ luminanceThreshold: 0.9, intensity: 0.5 }" />
		<ngtp-vignette [options]="{ darkness: 0.5 }" />
	</ngtp-effect-group>
</ngtp-effect-composer>
```

| Input     | Description                                                          | Default Value |
| --------- | -------------------------------------------------------------------- | ------------- |
| `enabled` | Whether the passes produced by this group are enabled for rendering. | true          |

## NgtpDepthPicking

Mounts a `DepthPickingPass` (`ngtp-depth-picking`) inside `NgtpEffectComposer` for GPU depth readback and world-space unprojection.

### Usage

```html
<ngtp-effect-composer>
	<ngtp-depth-picking #depthPicking [options]="{ mode: DepthCopyMode.SINGLE }" />
</ngtp-effect-composer>
```

```typescript
const depth = await depthPicking.readDepth([ndcX, ndcY]);
const worldPosition = await depthPicking.pickWorldPosition(ndcX, ndcY);
```

### Options (NgtpDepthPickingOptions)

| Property       | Description                                                                      | Default Value            |
| -------------- | -------------------------------------------------------------------------------- | ------------------------ |
| `depthPacking` | Output depth packing strategy (`THREE.RGBADepthPacking` or `BasicDepthPacking`). | `THREE.RGBADepthPacking` |
| `mode`         | Depth copy mode (`DepthCopyMode.SINGLE` or `DepthCopyMode.FULL`).                | `DepthCopyMode.SINGLE`   |

### Methods

| Method                          | Description                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `readDepth(ndc)`                | Reads normalized depth (`[0, 1]`) at the given NDC coordinates on the next frame, or `null` if canceled/invalid.  |
| `pickWorldPosition(ndcX, ndcY)` | Reads depth at `(ndcX, ndcY)` and unprojects into world space (`THREE.Vector3`), or `false` on miss/cancellation. |

## NgtpAutofocus

Automatically focuses a `DepthOfFieldEffect` using an embedded `NgtpDepthPicking` pass (or an explicit `target`), exposing `AutofocusApi` (`hitpoint`, `dofEffect`, and `update(delta?, updateTarget?)`) for manual orchestration. `NgtpAutofocus` applies `MaskFunction.MULTIPLY_RGB_SET_ALPHA` to match `NgtpDepthOfField` and prevent sharp foreground edges from leaking through blur.

### Usage

```html
<ngtp-effect-composer>
	<ngtp-autofocus #autofocus [options]="{ mouse: true, smoothTime: 0.25 }" />
</ngtp-effect-composer>
```

```typescript
// manual mode: sample hitpoint without moving dof.target, or pass updateTarget = true
await autofocus.update(delta, false);
await autofocus.update(delta, true);
```

## Effects

All effects are available from `angular-three-postprocessing`:

| Effect                    | Selector                    | Description                                             |
| ------------------------- | --------------------------- | ------------------------------------------------------- |
| `NgtpAscii`               | `ngtp-ascii`                | ASCII art effect                                        |
| `NgtpAutofocus`           | `ngtp-autofocus`            | Automatic depth-of-field focusing via GPU depth picking |
| `NgtpBloom`               | `ngtp-bloom`                | Bloom/glow effect                                       |
| `NgtpBrightnessContrast`  | `ngtp-brightness-contrast`  | Brightness and contrast adjustment                      |
| `NgtpChromaticAberration` | `ngtp-chromatic-aberration` | Chromatic aberration effect                             |
| `NgtpColorAverage`        | `ngtp-color-average`        | Color averaging effect                                  |
| `NgtpColorDepth`          | `ngtp-color-depth`          | Color depth reduction                                   |
| `NgtpDepth`               | `ngtp-depth`                | Depth visualization                                     |
| `NgtpDepthOfField`        | `ngtp-depth-of-field`       | Depth of field effect                                   |
| `NgtpDotScreen`           | `ngtp-dot-screen`           | Dot screen effect                                       |
| `NgtpFXAA`                | `ngtp-fxaa`                 | Fast approximate anti-aliasing                          |
| `NgtpGlitch`              | `ngtp-glitch`               | Glitch effect                                           |
| `NgtpGodRays`             | `ngtp-god-rays`             | God rays/light shafts                                   |
| `NgtpGrid`                | `ngtp-grid`                 | Grid overlay                                            |
| `NgtpHalftone`            | `ngtp-halftone`             | Stylized RGB halftone print effect                      |
| `NgtpHueSaturation`       | `ngtp-hue-saturation`       | Hue and saturation adjustment                           |
| `NgtpKuwahara`            | `ngtp-kuwahara`             | Anisotropic painterly Kuwahara filter                   |
| `NgtpLensDistortion`      | `ngtp-lens-distortion`      | Radial barrel/pincushion lens distortion                |
| `NgtpLensFlare`           | `ngtp-lens-flare`           | Lens flare effect                                       |
| `NgtpLinocut`             | `ngtp-linocut`              | Stylized monochrome linocut print effect                |
| `NgtpLUT`                 | `ngtp-lut`                  | LUT (Look-Up Table) color grading                       |
| `NgtpNoise`               | `ngtp-noise`                | Noise effect                                            |
| `NgtpOutline`             | `ngtp-outline`              | Outline effect                                          |
| `NgtpPixelation`          | `ngtp-pixelation`           | Pixelation effect                                       |
| `NgtpScanline`            | `ngtp-scanline`             | Scanline effect                                         |
| `NgtpSelectiveBloom`      | `ngtp-selective-bloom`      | Selective bloom on specific objects                     |
| `NgtpSepia`               | `ngtp-sepia`                | Sepia tone effect                                       |
| `NgtpSharpness`           | `ngtp-sharpness`            | Laplacian sharpening convolution filter                 |
| `NgtpShockWave`           | `ngtp-shock-wave`           | Shock wave distortion                                   |
| `NgtpSMAA`                | `ngtp-smaa`                 | Subpixel morphological anti-aliasing                    |
| `NgtpTiltShift`           | `ngtp-tilt-shift`           | Tilt-shift blur                                         |
| `NgtpTiltShift2`          | `ngtp-tilt-shift2`          | Alternative tilt-shift implementation                   |
| `NgtpToneMapping`         | `ngtp-tone-mapping`         | Tone mapping                                            |
| `NgtpVignette`            | `ngtp-vignette`             | Vignette darkening                                      |
| `NgtpWater`               | `ngtp-water`                | Water effect                                            |

### Effect Example

```typescript
import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { NgtpEffectComposer, NgtpBloom, NgtpVignette, NgtpNoise } from 'angular-three-postprocessing';

@Component({
	template: `
		<ngtp-effect-composer>
			<ngtp-bloom [options]="{ luminanceThreshold: 0.9, luminanceSmoothing: 0.025, intensity: 0.5 }" />
			<ngtp-noise [options]="{ opacity: 0.02 }" />
			<ngtp-vignette [options]="{ eskil: false, offset: 0.1, darkness: 1.1 }" />
		</ngtp-effect-composer>
	`,
	imports: [NgtpEffectComposer, NgtpBloom, NgtpVignette, NgtpNoise],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
})
export class PostProcessing {}
```

## N8AO (Ambient Occlusion)

A separate sub-library provides N8 Ambient Occlusion:

```bash
npm install n8ao
```

```typescript
import { NgtpN8AO } from 'angular-three-postprocessing/n8ao';
```

```html
<ngtp-effect-composer [options]="{ enableNormalPass: true }">
	<ngtp-n8ao [options]="{ aoRadius: 0.5, intensity: 1 }" />
</ngtp-effect-composer>
```
