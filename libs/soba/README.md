# `angular-three-soba`

`angular-three-soba` provides a comprehensive set of utilities and abstractions for building 3D applications with Angular Three. It offers components, directives, and signal-based helpers for abstractions, cameras, controls, gizmos, loaders, materials, performances, shaders, staging, stats, and more. Many utilities are ported from React Three Fiber's [`drei`](https://github.com/pmndrs/drei) library for idiomatic use in Angular.

## Documentation

All public APIs are documented with JSDoc comments. Your IDE will provide inline documentation, parameter hints, and examples as you code.

## Installation

```bash
npm install angular-three-soba three-stdlib
# yarn add angular-three-soba three-stdlib
# pnpm add angular-three-soba three-stdlib
```

> Some secondary entry points rely on optional peer dependencies (such as `troika-three-text`, `camera-controls`, `maath`, `stats-gl`, `three-mesh-bvh`, `three-custom-shader-material`, or `@pmndrs/vanilla`). Check each secondary entry point's documentation for details.

## Secondary Entry Points

`angular-three-soba` is organized into 12 secondary entry points so you can import only what you need and keep bundles lean.

### `angular-three-soba/abstractions`

Composable 3D primitives and screen-aligned helpers, including `NgtsBillboard`, `NgtsClone`, `NgtsEdges`, `NgtsGradientTexture`, `NgtsGrid`, `NgtsHelper`, `NgtsImage`, `NgtsLine` (plus `NgtsCatmullRomLine`, `NgtsCubicBezierLine`, `NgtsQuadraticBezierLine`), `NgtsOutlines`, `NgtsPrismGeometry`, `NgtsRoundedBox`, `NgtsRoundedBoxGeometry`, `NgtsScreenQuad`, `NgtsScreenSizer`, `NgtsScreenSpace`, `NgtsSpriteAnimator`, `NgtsSVG`, `NgtsText`, and `NgtsText3D`.

[Read more about `angular-three-soba/abstractions`](./abstractions/README.md)

### `angular-three-soba/cameras`

Specialized camera components and render-to-texture helpers, including `NgtsCubeCamera`, `NgtsFisheye`, `NgtsOrthographicCamera`, `NgtsPerspectiveCamera`, and `NgtsCameraContent`.

[Read more about `angular-three-soba/cameras`](./cameras/README.md)

### `angular-three-soba/controls`

Camera and object interaction controls, including `NgtsCameraControls`, `NgtsKeyboardControls`, `NgtsOrbitControls`, `NgtsPointerLockControls`, `NgtsPresentationControls`, `NgtsScrollControls`, and `NgtsTrackballControls`.

[Read more about `angular-three-soba/controls`](./controls/README.md)

### `angular-three-soba/gizmos`

Viewport orientation and manipulation gizmos, including `NgtsGizmoHelper`, `NgtsGizmoViewcube`, `NgtsGizmoViewport`, `NgtsPivotControls`, and `NgtsTransformControls`.

[Read more about `angular-three-soba/gizmos`](./gizmos/README.md)

### `angular-three-soba/loaders`

Reactive Angular resource loaders, asset exporters, and loading indicators for 3D assets, including `gltfResource` / `injectGLTF`, `textureResource` / `injectTexture`, `fbxResource` / `injectFBX`, `fontResource` / `injectFont`, `ktx2Resource`, `videoTextureResource`, `screenVideoTextureResource`, `webcamVideoTextureResource`, `cubeTextureResource`, `svgResource`, `exportGLTF`, `NgtsLoader`, and `injectProgress`.

[Read more about `angular-three-soba/loaders`](./loaders/README.md)

### `angular-three-soba/materials`

Specialized Three.js material components, including `NgtsCustomShaderMaterial`, `NgtsMeshDiscardMaterial`, `NgtsMeshDistortMaterial`, `NgtsMeshPortalMaterial`, `NgtsMeshReflectorMaterial`, `NgtsMeshRefractionMaterial`, `NgtsMeshTransmissionMaterial`, `NgtsMeshWobbleMaterial`, and `NgtsPointMaterial`.

[Read more about `angular-three-soba/materials`](./materials/README.md)

### `angular-three-soba/misc`

General-purpose utilities and helpers, including `animations`, `aspect`, `NgtsBakeShadows`, `NgtsComputedAttribute`, `cursor`, `NgtsDecal`, `depthBuffer`, `fbo`, `NgtsHTML`, `intersect`, `NgtsPreload`, `NgtsSampler`, `calculateScaleFactor`, and `NgtsSoftShadows`.

[Read more about `angular-three-soba/misc`](./misc/README.md)

### `angular-three-soba/performances`

Performance optimization and adaptive quality utilities, including `NgtsAdaptiveDpr`, `NgtsAdaptiveEvents`, `NgtsBVH`, `NgtsDetailed`, `NgtsInstances`, `NgtsLOD`, `meshBounds`, `NgtsPerformanceMonitor`, `injectPerformanceMonitor`, `NgtsPoint`, `NgtsPointsBuffer`, `NgtsPointsInstances`, and `NgtsSegments`.

[Read more about `angular-three-soba/performances`](./performances/README.md)

### `angular-three-soba/shaders`

Custom shader classes and factory utilities, including `shaderMaterial`, `ImageMaterial`, `GridMaterial`, `MeshRefractionMaterial`, and `PointMaterial`.

[Read more about `angular-three-soba/shaders`](./shaders/README.md)

### `angular-three-soba/staging`

Lighting, environment, framing, and scene composition helpers, including `NgtsAccumulativeShadows`, `NgtsBackdrop`, `NgtsBBAnchor`, `NgtsBounds`, `NgtsCameraShake`, `NgtsCaustics`, `NgtsCenter`, `NgtsCloud` / `NgtsClouds`, `NgtsContactShadows`, `NgtsEnvironment`, `NgtsFloat`, `NgtsHUD`, `NgtsLightformer`, `NgtsMask`, `NgtsRandomizedLights`, `NgtsRenderTexture`, `NgtsResize`, `NgtsShadow`, `NgtsSky`, `NgtsSparkles`, `NgtsSpotLight`, `NgtsStage`, `NgtsStars`, and `NgtsTrail`.

[Read more about `angular-three-soba/staging`](./staging/README.md)

### `angular-three-soba/stats`

Real-time GPU and frame performance overlay powered by `stats-gl` via `NgtsStats`.

[Read more about `angular-three-soba/stats`](./stats/README.md)

### `angular-three-soba/vanilla-exports`

Direct re-exports and Angular Three element type definitions for `@pmndrs/vanilla` classes and helpers (`Fisheye`, `MeshDiscardMaterial`, `Outlines`, `SpriteAnimator`, `Stars`, `Trail`, `shaderMaterial`, and more).

[Read more about `angular-three-soba/vanilla-exports`](./vanilla-exports/README.md)
