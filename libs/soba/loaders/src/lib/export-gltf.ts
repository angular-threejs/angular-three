import * as THREE from 'three';
import { GLTFExporter, GLTFExporterOptions } from 'three-stdlib';

/**
 * Configuration options for exporting Three.js objects to glTF / GLB files.
 */
export interface NgtsExportGLTFOptions extends GLTFExporterOptions {
	/** Output file name (auto-appends `.glb` or `.gltf`). @default 'scene' */
	name?: string;
	/** Register custom GLTFExporter plugins before parsing. */
	extensions?: (exporter: GLTFExporter) => void;
}

function resolveFileName(name: string | undefined, binary: boolean): string {
	const extension = binary ? '.glb' : '.gltf';
	const baseName = (name?.trim() || 'scene').replace(/\.(glb|gltf)$/i, '');
	return `${baseName || 'scene'}${extension}`;
}

/**
 * Exports a Three.js `Object3D` (or array of `Object3D`s) to a binary `.glb` or JSON `.gltf` `File`
 * using `GLTFExporter`.
 *
 * Defaults to binary `.glb` (`binary: true`, `name: 'scene'`). Produces no DOM mutations or
 * download side effects so callers can download, upload, or inspect the returned `File` directly.
 *
 * @param input - A Three.js `Object3D` or array of `Object3D`s to export
 * @param options - Export options forwarded to `GLTFExporter.parseAsync`, plus `name` and `extensions`
 * @returns A `Promise` resolving to a `File` with MIME `'model/gltf-binary'` or `'model/gltf+json'`
 *
 * @example
 * ```typescript
 * // Export a mesh as binary GLB ('scene.glb')
 * const glbFile = await exportGLTF(mesh);
 *
 * // Export as JSON glTF with custom name and plugin
 * const gltfFile = await exportGLTF(scene, {
 *     name: 'showroom',
 *     binary: false,
 *     extensions: (exporter) => {
 *         exporter.register((writer) => ({ beforeParse: () => console.log('exporting', writer) }));
 *     },
 * });
 * ```
 */
export async function exportGLTF(
	input: THREE.Object3D | THREE.Object3D[],
	options: NgtsExportGLTFOptions = {},
): Promise<File> {
	const { name, extensions, binary = true, ...rest } = options;
	const exporter = new GLTFExporter();
	extensions?.(exporter);

	const result = await exporter.parseAsync(input, { ...rest, binary });
	const fileName = resolveFileName(name, binary);

	if (result instanceof ArrayBuffer) {
		return new File([result], fileName, { type: 'model/gltf-binary' });
	}

	return new File([JSON.stringify(result)], fileName, { type: 'model/gltf+json' });
}
