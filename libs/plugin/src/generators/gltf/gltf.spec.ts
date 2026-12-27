import { Group, Mesh } from 'three';
import { vi } from 'vitest';
import { GenerateNGT } from './generate-ngt';
import type { GltfGeneratorSchema } from './gltf';

describe('gltf generator', () => {
	it('exports all runtime functions and classes from @rosskevin/gltfjsx', async () => {
		const gltfjsx = await import('@rosskevin/gltfjsx');
		const expectedExports = [
			'loadGLTF',
			'AnalyzedGLTF',
			'gltfTransform',
			'compareFileSizes',
			'Log',
			'nodeName',
			'isRemoved',
			'isTargetedLight',
			'isInstancedMesh',
			'sanitizeName',
		] as const;

		for (const exportName of expectedExports) {
			expect(gltfjsx).toHaveProperty(exportName);
			expect(typeof (gltfjsx as Record<string, unknown>)[exportName]).toBe('function');
		}
	});

	it('generates Angular template markup and metadata via GenerateNGT', async () => {
		const gltfjsx = await import('@rosskevin/gltfjsx');

		const group = new Group();
		group.name = 'RootGroup';

		const mesh = new Mesh();
		mesh.name = 'Cube';
		group.add(mesh);

		const debug = vi.fn();

		const analyzedGLTF = {
			gltf: {
				scene: { children: [group] },
				animations: [],
				parser: {
					json: {
						asset: {
							extras: {
								author: 'Angular Three',
							},
						},
					},
				},
			},
			options: {
				log: { debug },
			},
			getMeshes: () => [{ name: 'Cube', type: 'Mesh' }],
			getBones: () => [],
			getMaterials: () => [{ name: 'DefaultMaterial', type: 'MeshStandardMaterial' }],
			hasAnimations: () => false,
			calculateProps: (obj: { name: string; type: string }) => {
				if (obj.type === 'Mesh') {
					return {
						name: obj.name,
						geometry: 'nodes.Cube.geometry',
						material: 'materials.DefaultMaterial',
						castShadow: true,
					};
				}

				return { name: obj.name };
			},
		};

		const options = { bones: false } as GltfGeneratorSchema;
		const generateNGT = new GenerateNGT(
			analyzedGLTF as unknown as ConstructorParameters<typeof GenerateNGT>[0],
			gltfjsx as unknown as ConstructorParameters<typeof GenerateNGT>[1],
			options,
		);

		const template = generateNGT.generate();

		expect(template).toContain('<ngt-group name="RootGroup"');
		expect(template).toContain(
			'<ngt-mesh name="Cube" [geometry]="nodes.Cube.geometry" [material]="materials.DefaultMaterial" castShadow />',
		);
		expect(template).toContain('</ngt-group>');

		const generateOptions = generateNGT.getGenerateOptions();

		expect(generateOptions).toEqual({
			animations: [],
			extras: 'Author: Angular Three',
			threeImports: ', Mesh',
			args: false,
			perspective: false,
			orthographic: false,
			meshesTypes: "'Cube': THREE.Mesh",
			bonesTypes: '',
			materialsTypes: "'DefaultMaterial': THREE.MeshStandardMaterial",
			angularImports: [],
		});
		expect(debug).toHaveBeenCalledWith({
			materialsTypes: "'DefaultMaterial': THREE.MeshStandardMaterial",
		});
	});
});
