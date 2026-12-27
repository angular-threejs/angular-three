import { addDependenciesToPackageJson, formatFiles, installPackagesTask, logger, readJson, Tree } from '@nx/devkit';
import { prompt } from 'enquirer';
import { addMetadataJson } from '../../utils';
import { AUX_SIBLING_DEPENDENCIES, PEER_DEPENDENCIES } from '../../versions';

/**
 * Resolves the full set of auxiliary Angular Three packages, their sibling Angular Three
 * dependencies, and their third-party peer dependencies to add to a project.
 *
 * Existing entries in `installed` are never overwritten.
 */
export function resolveAuxPackages(
	selected: string[],
	installed: Record<string, string>,
	ngtVersion: string,
): {
	packagesToAdd: Record<string, string>;
	addedPackages: string[];
	existingSiblings: Array<{ pkg: string; version: string }>;
} {
	const expanded = new Set<string>();

	const visit = (pkg: string) => {
		if (expanded.has(pkg)) return;
		expanded.add(pkg);

		for (const sibling of AUX_SIBLING_DEPENDENCIES[pkg] ?? []) {
			visit(sibling);
		}
	};

	for (const pkg of selected) {
		visit(pkg);
	}

	const packagesToAdd: Record<string, string> = {};
	const addedPackages: string[] = [];
	const existingSiblings: Array<{ pkg: string; version: string }> = [];

	for (const pkg of expanded) {
		if (installed[pkg]) {
			if (!selected.includes(pkg)) {
				existingSiblings.push({ pkg, version: installed[pkg] });
			}
			continue;
		}

		packagesToAdd[pkg] = ngtVersion;
		addedPackages.push(pkg);
	}

	for (const pkg of expanded) {
		const peerDeps = PEER_DEPENDENCIES[pkg];
		if (!peerDeps) continue;

		for (const [depName, depVersion] of Object.entries(peerDeps)) {
			if (!installed[depName] && !packagesToAdd[depName]) {
				packagesToAdd[depName] = depVersion;
			}
		}
	}

	return { packagesToAdd, addedPackages, existingSiblings };
}

/**
 * Adds auxiliary Angular Three packages to an existing Angular Three project.
 *
 * This generator allows you to add optional packages like:
 * - angular-three-soba: Utilities and abstractions for 3D scenes
 * - angular-three-rapier: Rapier physics engine integration
 * - angular-three-ecctrl: Character controller for Rapier physics
 * - angular-three-postprocessing: Post-processing effects
 * - angular-three-cannon: Cannon.js physics engine integration
 * - angular-three-tweakpane: Tweakpane UI controls
 * - angular-three-theatre: Theatre.js animation toolkit
 *
 * Each package is installed with its required peer dependencies.
 *
 * @param tree - The Nx virtual file system tree
 * @returns A function that triggers package installation, or void if no packages selected
 *
 * @example
 * ```bash
 * nx g angular-three-plugin:aux
 * ```
 */
export async function auxGenerator(tree: Tree) {
	logger.info('[NGT] Initialize auxiliary packages');

	const packageJson = readJson(tree, 'package.json');
	if (!packageJson) {
		logger.warn(`[NGT] PackageJson not found in: ${tree.root}`);
		return;
	}

	const ngtVersion =
		packageJson['dependencies']?.['angular-three'] || packageJson['devDependencies']?.['angular-three'];

	if (!ngtVersion) {
		logger.warn(`[NGT] angular-three is not installed.`);
		return;
	}

	const { packages } = await prompt<{ packages: string[] }>({
		type: 'multiselect',
		name: 'packages',
		message: 'Which packages to add?',
		choices: Object.keys(PEER_DEPENDENCIES),
	});

	const installed: Record<string, string> = {
		...packageJson['devDependencies'],
		...packageJson['dependencies'],
	};

	for (const pkg of packages) {
		if (installed[pkg]) {
			logger.warn(`[NGT] ${pkg} is already installed. Skipping`);
		}
	}

	const { packagesToAdd, addedPackages, existingSiblings } = resolveAuxPackages(packages, installed, ngtVersion);

	for (const { pkg, version } of existingSiblings) {
		if (version !== ngtVersion) {
			logger.warn(
				`[NGT] Existing sibling ${pkg}@${version} does not match angular-three@${ngtVersion}; verify major-version compatibility.`,
			);
		}
	}

	if (addedPackages.includes('angular-three-soba')) {
		addMetadataJson(tree, 'angular-three-soba/metadata.json');
	}

	if (Object.keys(packagesToAdd).length === 0) {
		console.warn(`[NGT] No packages to add`);
		return;
	}

	addDependenciesToPackageJson(tree, packagesToAdd, {});

	await formatFiles(tree);

	return () => {
		installPackagesTask(tree);
	};
}

export default auxGenerator;
