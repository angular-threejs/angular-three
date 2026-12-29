import * as THREE from 'three';
import { GLTF, GLTFExporter, GLTFLoader } from 'three-stdlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportGLTF } from './export-gltf';

describe('exportGLTF', () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('exports a mesh to binary .glb and round-trips through GLTFLoader.parse', async () => {
		const mesh = new THREE.Mesh(
			new THREE.BoxGeometry(1, 2, 3),
			new THREE.MeshStandardMaterial({ color: '#00ff00' }),
		);
		mesh.name = 'TestBox';

		const file = await exportGLTF(mesh);

		expect(file).toBeInstanceOf(File);
		expect(file.name).toBe('scene.glb');
		expect(file.type).toBe('model/gltf-binary');

		const buffer = await file.arrayBuffer();
		expect(buffer.byteLength).toBeGreaterThan(12);

		// glTF binary header magic is 0x46546c67 ('glTF' little-endian)
		const header = new DataView(buffer);
		expect(header.getUint32(0, true)).toBe(0x46546c67);

		// round-trip through real GLTFLoader.parse to recover the exported mesh
		const parsed = await new Promise<GLTF>((resolve, reject) => {
			new GLTFLoader().parse(buffer, '', resolve, reject);
		});

		const recovered = parsed.scene.getObjectByName('TestBox');
		expect(recovered).toBeInstanceOf(THREE.Mesh);
		expect((recovered as THREE.Mesh).geometry.attributes['position'].count).toBeGreaterThan(0);

		mesh.geometry.dispose();
		mesh.material.dispose();
	});

	it('exports to JSON .gltf when binary is false and respects custom name', async () => {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
		mesh.name = 'JsonBox';

		const file = await exportGLTF(mesh, { binary: false, name: 'model' });

		expect(file).toBeInstanceOf(File);
		expect(file.name).toBe('model.gltf');
		expect(file.type).toBe('model/gltf+json');

		const json = JSON.parse(await file.text()) as {
			asset: { version: string };
			meshes: Array<{ name?: string }>;
		};

		expect(json.asset.version).toBe('2.0');
		expect(json.meshes.length).toBe(1);

		mesh.geometry.dispose();
		mesh.material.dispose();
	});

	it('normalizes file extensions cleanly for binary and json exports', async () => {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());

		const sameExtGlb = await exportGLTF(mesh, { name: 'showroom.glb' });
		expect(sameExtGlb.name).toBe('showroom.glb');

		const mismatchedGlb = await exportGLTF(mesh, { name: 'showroom.gltf', binary: true });
		expect(mismatchedGlb.name).toBe('showroom.glb');

		const mismatchedGltf = await exportGLTF(mesh, { name: 'showroom.glb', binary: false });
		expect(mismatchedGltf.name).toBe('showroom.gltf');

		mesh.geometry.dispose();
		mesh.material.dispose();
	});

	it('invokes extensions callback to register GLTFExporter plugins and strips helper options', async () => {
		const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
		const beforeParse = vi.fn();
		const afterParse = vi.fn();
		const parseAsyncSpy = vi.spyOn(GLTFExporter.prototype, 'parseAsync');

		await exportGLTF(mesh, {
			name: 'plugin-test',
			onlyVisible: true,
			extensions: (exporter) => {
				exporter.register(() => ({
					beforeParse,
					afterParse,
				}));
			},
		});

		expect(beforeParse).toHaveBeenCalledTimes(1);
		expect(beforeParse).toHaveBeenCalledWith([mesh]);
		expect(afterParse).toHaveBeenCalledTimes(1);
		expect(afterParse).toHaveBeenCalledWith([mesh]);

		expect(parseAsyncSpy).toHaveBeenCalledWith(mesh, {
			binary: true,
			onlyVisible: true,
		});

		mesh.geometry.dispose();
		mesh.material.dispose();
	});

	it('rejects deterministically when exporting a texture with no valid image data', async () => {
		const invalidTexture = new THREE.Texture<unknown>(null);
		const material = new THREE.MeshBasicMaterial({ map: invalidTexture });
		const geometry = new THREE.BoxGeometry();
		const mesh = new THREE.Mesh(geometry, material);

		await expect(exportGLTF(mesh)).rejects.toThrow('No valid image data found');

		invalidTexture.dispose();
		material.dispose();
		geometry.dispose();
	});
});
