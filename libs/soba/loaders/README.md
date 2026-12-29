# `angular-three-soba/loaders`

This secondary entry point includes various loaders for files such as GLTF, FBX, textures, and fonts.

## TOC

- [Resource-based APIs (recommended)](#resource-based-apis-recommended)
    - [`fontResource`](#fontresource)
    - [`gltfResource`](#gltfresource)
    - [`textureResource`](#textureresource)
    - [`fbxResource`](#fbxresource)
    - [`ktx2Resource`](#ktx2resource)
    - [`videoTextureResource`](#videotextureresource)
    - [`screenVideoTextureResource` & `webcamVideoTextureResource`](#screenvideotextureresource--webcamvideotextureresource)
    - [`cubeTextureResource`](#cubetextureresource)
    - [`svgResource`](#svgresource)
- [Exporters](#exporters)
    - [`exportGLTF`](#exportgltf)
- [Progress Tracking](#progress-tracking)
    - [`progress`](#progress)
    - [`NgtsLoader`](#ngtsloader)
- [Legacy APIs (deprecated)](#legacy-apis-deprecated)
    - [`injectFont`](#injectfont)
    - [`injectGLTF`](#injectgltf)
    - [`injectTexture`](#injecttexture)
    - [`injectFBX`](#injectfbx)
    - [`injectProgress`](#injectprogress)

## Resource-based APIs (recommended)

These functions use Angular's resource API and are the recommended approach for loading assets.

### `fontResource`

Creates a resource for loading font files for use with Three.js TextGeometry. Supports loading from URLs (typeface.js JSON format) or pre-loaded font data. Results are cached for efficient reuse.

```ts
import { fontResource } from 'angular-three-soba/loaders';

@Component({...})
class MyComponent {
  font = fontResource(() => '/fonts/helvetiker_regular.typeface.json');

  // Use in template or effect
  constructor() {
    effect(() => {
      const f = this.font.value();
      if (f) {
        const geometry = new TextGeometry('Hello', { font: f, size: 1 });
      }
    });
  }
}
```

Static methods:

- `fontResource.preload(input: NgtsFontInput): void`: Preloads a font into the cache.
- `fontResource.clear(input?: NgtsFontInput): void`: Clears a specific font or all fonts from the cache.

### `gltfResource`

Creates a resource for loading GLTF/GLB 3D models. Supports Draco compression and Meshopt optimization out of the box. Returns a resource with a `scene` computed signal for direct access to the loaded scene(s).

```ts
import { gltfResource } from 'angular-three-soba/loaders';

@Component({
	selector: 'app-suzi',
	template: `
		@if (gltf.value(); as gltf) {
			<ngt-primitive *args="[gltf.scene]" [rotation]="[-0.63, 0, 0]" [scale]="2" />
		}
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class Suzi {
	gltf = gltfResource(() => './suzanne-high-poly.gltf');

	// Or access scene directly via computed signal
	scene = this.gltf.scene;
}
```

Options:

| Option       | Type                           | Default | Description                                            |
| ------------ | ------------------------------ | ------- | ------------------------------------------------------ |
| `useDraco`   | `boolean \| string`            | `true`  | Enable Draco compression. Pass string for custom path. |
| `useMeshOpt` | `boolean`                      | `true`  | Enable Meshopt optimization.                           |
| `extensions` | `(loader: GLTFLoader) => void` | -       | Custom extensions callback for GLTFLoader.             |
| `onLoad`     | `(data) => void`               | -       | Callback fired when loading completes.                 |
| `injector`   | `Injector`                     | -       | Optional injector for DI context.                      |

Static methods:

- `gltfResource.preload(input, options?): void`: Preloads a GLTF model into the cache.
- `gltfResource.setDecoderPath(path: string): void`: Sets the global Draco decoder path.

### `textureResource`

Creates a resource for loading texture images. Loaded textures are automatically initialized with the WebGL renderer for optimal performance.

```ts
import { textureResource } from 'angular-three-soba/loaders';

@Component({
	template: `
		@if (textures.value(); as textures) {
			<ngt-mesh>
				<ngt-mesh-physical-material [normalMap]="textures.normalMap" [roughnessMap]="textures.roughnessMap" />
			</ngt-mesh>
		}
	`,
})
export class MyCmp {
	textures = textureResource(() => ({
		roughnessMap: 'roughness_floor.jpeg',
		normalMap: 'NORM.jpg',
	}));
}
```

Static methods:

- `textureResource.preload(input): void`: Preloads textures into the cache.

### `fbxResource`

Creates a resource for loading FBX 3D models. Supports loading single files, arrays of files, or record objects mapping keys to URLs.

```ts
import { fbxResource } from 'angular-three-soba/loaders';

@Component({...})
class MyComponent {
  // Single file
  fbx = fbxResource(() => '/models/character.fbx');

  // Multiple files
  fbxs = fbxResource(() => ['/models/a.fbx', '/models/b.fbx']);

  // Named files
  models = fbxResource(() => ({ hero: '/models/hero.fbx', enemy: '/models/enemy.fbx' }));
}
```

Static methods:

- `fbxResource.preload(input): void`: Preloads FBX models into the cache.

### `ktx2Resource`

Creates a resource for loading GPU-compressed `.ktx2` (Basis Universal) textures using `KTX2Loader`. Automatically detects supported GPU formats against the active `WebGLRenderer`, caches per renderer/configuration, and initializes loaded textures with the renderer.

By default, `ktx2Resource` loads the Apache-2.0 Basis Universal transcoder files (`basis_transcoder.js` and `basis_transcoder.wasm`) from jsDelivr (`https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/`). To self-host the transcoder binaries, call `ktx2Resource.setBasisPath('/basis/')` once at startup or pass `basisPath` per call.

```ts
import { ktx2Resource } from 'angular-three-soba/loaders';

// Optional: self-host Apache-2.0 basis_transcoder.js + basis_transcoder.wasm
ktx2Resource.setBasisPath('/basis/');

@Component({
	template: `
		@if (albedo.value(); as map) {
			<ngt-mesh>
				<ngt-mesh-standard-material [map]="map" />
			</ngt-mesh>
		}
	`,
})
class MyComponent {
	albedo = ktx2Resource(() => '/textures/albedo.ktx2');
}
```

Options:

| Option        | Type                            | Default         | Description                                                                   |
| ------------- | ------------------------------- | --------------- | ----------------------------------------------------------------------------- |
| `basisPath`   | `string`                        | jsDelivr CDN    | Path to directory containing `basis_transcoder.js` and `basis_transcoder.wasm`. |
| `workerLimit` | `number`                        | `4`             | Maximum Web Workers per transcoder pool.                                      |
| `extensions`  | `(loader: KTX2Loader) => void`  | -               | Custom callback invoked on the `KTX2Loader` before loading.                   |
| `onLoad`      | `(data) => void`                | -               | Callback fired when texture(s) finish loading.                                |
| `injector`    | `Injector`                      | -               | Optional injector for DI context.                                             |

Static methods:

- `ktx2Resource.setBasisPath(path: string): void`: Sets the global default path for `basis_transcoder.js` and `basis_transcoder.wasm`.
- `ktx2Resource.preload(input, gl: THREE.WebGLRenderer, options?): void`: Preloads KTX2 texture(s) into the renderer-scoped cache. **Requires an active `gl: THREE.WebGLRenderer`** so `KTX2Loader.detectSupport(gl)` can select the target GPU format.
- `ktx2Resource.clear(input, gl: THREE.WebGLRenderer, options?): void`: Evicts cached KTX2 promise(s) for a renderer/configuration and clears `THREE.Cache`.

### `videoTextureResource`

Creates a resource that turns a video URL or `MediaStream` into a `THREE.VideoTexture` with automatic element/texture/HLS cleanup.

For `.m3u8` HLS streams in browsers without native HLS playback, install the optional peer dependency `hls.js` (`^1.5.17`) and pass a lazy loader callback via `loadHls: () => import('hls.js')` so `hls.js` is only bundled when used.

```ts
import { videoTextureResource } from 'angular-three-soba/loaders';

@Component({
	template: `
		@if (video.value(); as map) {
			<ngt-mesh>
				<ngt-plane-geometry *args="[16, 9]" />
				<ngt-mesh-basic-material [map]="map" [toneMapped]="false" />
			</ngt-mesh>
		}
	`,
})
class VideoScreen {
	video = videoTextureResource(() => '/videos/stream.m3u8', {
		muted: true,
		loop: true,
		loadHls: () => import('hls.js'),
	});
}
```

Options (`NgtsVideoTextureOptions`):

| Option        | Type                                                              | Default            | Description                                                                   |
| ------------- | ----------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------- |
| `unsuspended` | `'canplay' \| 'canplaythrough' \| 'loadedmetadata' \| 'loadeddata'` | `'loadedmetadata'` | Video readiness event that resolves the resource.                             |
| `start`       | `boolean`                                                         | `true`             | Start playback automatically once ready (autoplay rejections are non-fatal).  |
| `muted`       | `boolean`                                                         | `true`             | Mute the underlying `<video>` element.                                        |
| `loop`        | `boolean`                                                         | `true`             | Loop playback.                                                                |
| `playsInline` | `boolean`                                                         | `true`             | Set `playsInline` on the `<video>` element.                                   |
| `crossOrigin` | `string \| null`                                                  | `'anonymous'`      | CORS attribute (`null` omits setting `crossOrigin`).                          |
| `hls`         | `Record<string, unknown>`                                         | -                  | Optional configuration object passed to the `hls.js` constructor.             |
| `loadHls`     | `() => Promise<NgtsHlsModule>`                                    | -                  | Consumer-owned lazy factory for optional peer `hls.js` (`^1.5.17`).           |
| `onVideo`     | `(video: HTMLVideoElement) => void`                               | -                  | Callback invoked with the created `<video>` element before attaching source.  |
| `injector`    | `Injector`                                                        | -                  | Optional injector for DI context.                                             |

### `screenVideoTextureResource` & `webcamVideoTextureResource`

Create gesture-gated capture resources that turn `getDisplayMedia()` (screen sharing) or `getUserMedia()` (webcam) streams into a `THREE.VideoTexture`. Both stay `'idle'` on mount until `start()` is invoked from a user interaction handler, and expose `stop()` and `destroy()` to deterministically stop owned media tracks and dispose the texture.

```ts
import { screenVideoTextureResource, webcamVideoTextureResource } from 'angular-three-soba/loaders';

@Component({...})
class CaptureComponent {
	screen = screenVideoTextureResource({
		constraints: () => ({ video: true, audio: false }),
	});

	webcam = webcamVideoTextureResource({
		constraints: () => ({ video: { facingMode: 'user' } }),
	});

	startScreen() {
		this.screen.start();
	}

	stopScreen() {
		this.screen.stop();
	}
}
```

### `cubeTextureResource`

Creates a resource for loading six-face `THREE.CubeTexture` cubemaps (`[px, nx, py, ny, pz, nz]`). Applies `colorSpace` synchronously on resolution and initializes the texture with the active WebGL renderer.

```ts
import { cubeTextureResource } from 'angular-three-soba/loaders';

@Component({...})
class SkyboxComponent {
	skybox = cubeTextureResource(
		() => ['px.png', 'nx.png', 'py.png', 'ny.png', 'pz.png', 'nz.png'],
		{ path: '/textures/cube/' },
	);
}
```

Static methods:

- `cubeTextureResource.preload(files, options?): void`: Preloads a six-face cube texture into the cache.
- `cubeTextureResource.clear(files): void`: Clears a cached cube texture.

### `svgResource`

Creates a resource for loading and parsing SVG URLs or inline `{ svg: string }` markup using `SVGLoader`. URL sources are cached across consumers, while inline `{ svg }` sources are parsed directly without caching.

```ts
import { svgResource } from 'angular-three-soba/loaders';

@Component({...})
class LogoComponent {
	// From URL
	logo = svgResource(() => '/assets/logo.svg');

	// From inline SVG markup
	badge = svgResource(() => ({
		svg: '<svg viewBox="0 0 10 10"><rect width="10" height="10" fill="#ff0000" /></svg>',
	}));
}
```

Static methods:

- `svgResource.preload(url: string): void`: Preloads an SVG URL into the cache.
- `svgResource.clear(url?: string): void`: Evicts a cached SVG URL or clears the entire cache.

## Exporters

### `exportGLTF`

Exports a Three.js `Object3D` (or array of `Object3D`s) to a binary `.glb` (`'model/gltf-binary'`) or JSON `.gltf` (`'model/gltf+json'`) `File` using `GLTFExporter`. Produces no DOM mutations or automatic downloads so callers can download, upload, or inspect the returned `File`.

```ts
import { exportGLTF } from 'angular-three-soba/loaders';

// Export as binary GLB ('scene.glb')
const glbFile = await exportGLTF(mesh);

// Export as JSON glTF with custom name and plugin
const gltfFile = await exportGLTF(scene, {
	name: 'showroom',
	binary: false,
	extensions: (exporter) => {
		exporter.register((writer) => ({ beforeParse: () => console.log('exporting', writer) }));
	},
});
```

## Progress Tracking

### `progress`

Creates a reactive state object that tracks Three.js asset loading progress. Hooks into `THREE.DefaultLoadingManager` to monitor all asset loading operations.

```ts
import { progress } from 'angular-three-soba/loaders';

@Component({...})
class MyComponent {
  loadingState = progress();

  constructor() {
    effect(() => {
      if (this.loadingState.active()) {
        console.log(`Loading: ${this.loadingState.progress()}%`);
      }
    });

    // Check for errors
    effect(() => {
      const errors = this.loadingState.errors();
      if (errors.length > 0) {
        console.error('Failed to load:', errors);
      }
    });
  }
}
```

Returns a signal state object with the following properties:

| Property   | Type       | Description                         |
| ---------- | ---------- | ----------------------------------- |
| `errors`   | `string[]` | Array of URLs that failed to load   |
| `active`   | `boolean`  | Whether loading is in progress      |
| `progress` | `number`   | Loading progress percentage (0-100) |
| `item`     | `string`   | URL of the currently loading item   |
| `loaded`   | `number`   | Number of items loaded              |
| `total`    | `number`   | Total number of items to load       |

### `NgtsLoader`

A component that renders a loading screen while THREE.js assets are being loaded.

#### Object Inputs (`NgtsLoaderOptions`)

| Property            | Description                                                              | Default value                                       |
| ------------------- | ------------------------------------------------------------------------ | --------------------------------------------------- |
| `containerClass`    | Additional CSS classes for the loader's container.                       | `''`                                                |
| `innerClass`        | Additional CSS classes for the inner loader element.                     | `''`                                                |
| `barClass`          | Additional CSS classes for the loader bar element.                       | `''`                                                |
| `dataClass`         | Additional CSS classes for the text element displaying loading progress. | `''`                                                |
| `dataInterpolation` | A function that formats the displayed loading progress.                  | `(value: number) => 'Loading ${value.toFixed(2)}%'` |
| `initialState`      | A function that determines the initial visibility of the loader.         | `(value: boolean) => value`                         |

`NgtsLoader` is a normal Angular component that renders HTML so it must be put on the same level of `ngt-canvas`, not within.

```html
<ngt-canvas />
<ngts-loader [options]="loaderOptions" />
```

## Legacy APIs (deprecated)

> **Note**: These functions are deprecated and will be removed in v6.0.0. Use the resource-based APIs instead.

### `injectFont`

> **Deprecated**: Use `fontResource` instead.

Provides a way to inject and load fonts into your Angular component. Returns a signal that holds the loaded `Font` object or null if not yet loaded.

Static methods:

- `injectFont.preload(input: () => NgtsFontInput): void`: Preloads a font into the cache.
- `injectFont.clear(input?: () => NgtsFontInput): void`: Clears a specific font or all fonts from the cache.

### `injectGLTF`

> **Deprecated**: Use `gltfResource` instead.

Injects and loads GLTF models into your Angular component. Supports Draco and Meshopt compression.

```ts
@Component({
	selector: 'app-suzi',
	template: `
		<ngt-primitive *args="[scene()]" [rotation]="[-0.63, 0, 0]" [scale]="2" [position]="[0, -1.175, 0]" />
	`,
	imports: [NgtArgs],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
class Suzi {
	gltf = injectGLTF(() => './suzanne-high-poly.gltf');

	scene = computed(() => {
		const gltf = this.gltf();
		if (!gltf) return null;
		return gltf.scene;
	});
}
```

Static methods:

- `injectGLTF.preload(path: () => TUrl, options): void`: Preloads a GLTF model into the cache.
- `injectGLTF.setDecoderPath(path: string): void`: Sets the decoder path for Draco.

### `injectTexture`

> **Deprecated**: Use `textureResource` instead.

Injects and loads textures into your Angular component. Returns a signal that holds the loading results.

```ts
@Component({
	template: `
		<ngt-mesh>
			<ngt-mesh-physical-material [normalMap]="normalMap()" [roughnessMap]="roughnessMap()" />
		</ngt-mesh>
	`,
})
export class MyCmp {
	private textures = injectTexture(() => ({
		roughnessMap: 'roughness_floor.jpeg',
		normalMap: 'NORM.jpg',
	}));
	roughnessMap = computed(() => this.textures()?.roughnessMap || null);
	normalMap = computed(() => this.textures()?.normalMap || null);
}
```

Static methods:

- `injectTexture.preload(input: () => TInput): void`: Preloads a texture into the cache.

### `injectFBX`

> **Deprecated**: Use `fbxResource` instead.

Injects and loads FBX models into your Angular component.

```ts
// Single file
const fbx = injectFBX(() => '/models/character.fbx');

// Multiple files
const fbxs = injectFBX(() => ['/models/a.fbx', '/models/b.fbx']);

// Preload
injectFBX.preload(() => '/models/character.fbx');
```

### `injectProgress`

> **Deprecated**: Use `progress` instead.

Alias for the `progress` function.

```ts
function injectProgress(injector?: Injector): Signal<{
	errors: string[];
	active: boolean;
	progress: number;
	item: string;
	loaded: number;
	total: number;
}>;
```
