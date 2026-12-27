import { readJson, Tree, updateJson } from '@nx/devkit';
import { createTreeWithEmptyWorkspace } from '@nx/devkit/testing';
import { prompt } from 'enquirer';
import { vi } from 'vitest';
import { PEER_DEPENDENCIES } from '../../versions';
import auxGenerator, { resolveAuxPackages } from './auxiliary';

vi.mock('enquirer', () => ({
	prompt: vi.fn(),
}));

describe('resolveAuxPackages', () => {
	it('expands angular-three-ecctrl with angular-three-rapier and their peer dependencies', () => {
		const result = resolveAuxPackages(['angular-three-ecctrl'], {}, '^5.0.0');

		expect(result.addedPackages).toEqual(['angular-three-ecctrl', 'angular-three-rapier']);
		expect(result.packagesToAdd).toEqual({
			'angular-three-ecctrl': '^5.0.0',
			'angular-three-rapier': '^5.0.0',
			'@dimforge/rapier3d-compat': '^0.21.0',
			'three-stdlib': '^2.36.1',
		});
	});

	it('expands angular-three-theatre with angular-three-soba and their peer dependencies', () => {
		const result = resolveAuxPackages(['angular-three-theatre'], {}, '^5.0.0');

		expect(result.addedPackages).toEqual(['angular-three-theatre', 'angular-three-soba']);
		expect(result.packagesToAdd).toEqual({
			'angular-three-theatre': '^5.0.0',
			'angular-three-soba': '^5.0.0',
			...PEER_DEPENDENCIES['angular-three-theatre'],
			...PEER_DEPENDENCIES['angular-three-soba'],
		});
	});

	it('preserves already-installed packages and peer dependencies', () => {
		const installed = {
			'angular-three-rapier': '^4.9.0',
			'@dimforge/rapier3d-compat': '^0.19.0',
			'three-stdlib': '^2.30.0',
		};

		const result = resolveAuxPackages(['angular-three-ecctrl'], installed, '^5.0.0');

		expect(result.addedPackages).toEqual(['angular-three-ecctrl']);
		expect(result.packagesToAdd).toEqual({
			'angular-three-ecctrl': '^5.0.0',
		});
	});

	it('does not overwrite already-installed peer dependencies of newly added sibling packages', () => {
		const installed = {
			'three-stdlib': '^2.30.0',
		};

		const result = resolveAuxPackages(['angular-three-ecctrl'], installed, '^5.0.0');

		expect(result.addedPackages).toEqual(['angular-three-ecctrl', 'angular-three-rapier']);
		expect(result.packagesToAdd).toEqual({
			'angular-three-ecctrl': '^5.0.0',
			'angular-three-rapier': '^5.0.0',
			'@dimforge/rapier3d-compat': '^0.21.0',
		});
		expect(result.packagesToAdd).not.toHaveProperty('three-stdlib');
	});

	it('adds missing peer dependencies for already-installed sibling packages and reports version mismatch', () => {
		const installed = {
			'angular-three-soba': '^5.0.0',
			'three-stdlib': '^2.36.1',
		};

		const result = resolveAuxPackages(['angular-three-theatre'], installed, '^5.0.0');

		expect(result.addedPackages).toEqual(['angular-three-theatre']);
		expect(result.existingSiblings).toEqual([{ pkg: 'angular-three-soba', version: '^5.0.0' }]);
		expect(result.packagesToAdd).toHaveProperty('troika-three-text', '^0.54.0');
		expect(result.packagesToAdd).toHaveProperty('three-mesh-bvh', '^0.10.0');
		expect(result.packagesToAdd).toHaveProperty('@pmndrs/vanilla', '^1.25.0');
		expect(result.packagesToAdd).not.toHaveProperty('three-stdlib');
		expect(result.packagesToAdd).not.toHaveProperty('angular-three-soba');
	});
});

describe('auxGenerator', () => {
	let tree: Tree;

	beforeEach(() => {
		vi.clearAllMocks();
		tree = createTreeWithEmptyWorkspace({ layout: 'apps-libs' });
		updateJson(tree, 'package.json', (json) => {
			json.dependencies = {
				...json.dependencies,
				'angular-three': '^5.0.0',
			};
			return json;
		});
	});

	it('installs angular-three-ecctrl, angular-three-rapier, and their peer dependencies', async () => {
		vi.mocked(prompt).mockResolvedValueOnce({ packages: ['angular-three-ecctrl'] });

		await auxGenerator(tree);

		const packageJson = readJson(tree, 'package.json');
		expect(packageJson.dependencies['angular-three-ecctrl']).toBe('^5.0.0');
		expect(packageJson.dependencies['angular-three-rapier']).toBe('^5.0.0');
		expect(packageJson.dependencies['@dimforge/rapier3d-compat']).toBe('^0.21.0');
		expect(packageJson.dependencies['three-stdlib']).toBe('^2.36.1');
	}, 30_000);

	it('installs angular-three-theatre, angular-three-soba, peer dependencies, and soba VSCode metadata', async () => {
		tree.write('.vscode/settings.json', '{}');
		vi.mocked(prompt).mockResolvedValueOnce({ packages: ['angular-three-theatre'] });

		await auxGenerator(tree);

		const packageJson = readJson(tree, 'package.json');
		expect(packageJson.dependencies['angular-three-theatre']).toBe('^5.0.0');
		expect(packageJson.dependencies['angular-three-soba']).toBe('^5.0.0');

		for (const [dep, version] of Object.entries(PEER_DEPENDENCIES['angular-three-theatre'])) {
			expect(packageJson.dependencies[dep]).toBe(version);
		}

		for (const [dep, version] of Object.entries(PEER_DEPENDENCIES['angular-three-soba'])) {
			expect(packageJson.dependencies[dep]).toBe(version);
		}

		const vscodeSettings = readJson(tree, '.vscode/settings.json');
		expect(vscodeSettings['html.customData']).toContain('./node_modules/angular-three-soba/metadata.json');
	}, 30_000);

	it('preserves already-installed packages and peer dependencies in package.json', async () => {
		updateJson(tree, 'package.json', (json) => {
			json.dependencies = {
				...json.dependencies,
				'angular-three-rapier': '^4.9.0',
				'@dimforge/rapier3d-compat': '^0.19.0',
			};
			json.devDependencies = {
				...json.devDependencies,
				'three-stdlib': '^2.30.0',
			};
			return json;
		});

		vi.mocked(prompt).mockResolvedValueOnce({ packages: ['angular-three-ecctrl'] });

		await auxGenerator(tree);

		const packageJson = readJson(tree, 'package.json');
		expect(packageJson.dependencies['angular-three-ecctrl']).toBe('^5.0.0');
		expect(packageJson.dependencies['angular-three-rapier']).toBe('^4.9.0');
		expect(packageJson.dependencies['@dimforge/rapier3d-compat']).toBe('^0.19.0');
		expect(packageJson.devDependencies['three-stdlib']).toBe('^2.30.0');
		expect(packageJson.dependencies['three-stdlib']).toBeUndefined();
	}, 30_000);
});
