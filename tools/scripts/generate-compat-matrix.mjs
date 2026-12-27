/**
 * Angular Three Compatibility Matrix Generator
 *
 * Generates a compatibility matrix JSON file that can be fetched by documentation sites
 * to render compatibility tables.
 *
 * Output: dist/release/libs/plugin/compat-matrix.json (also copied to tools/ for git versioning)
 *
 * Two tables are generated:
 * 1. Combined matrix - angular-three core with three.js, angular, ngxtension versions
 * 2. Per-package matrix - each package with its specific peer dependencies
 *
 * Workflow:
 * - First run: Creates initial entries based on current dist/* package.json
 * - Subsequent runs: Diffs current vs existing, adds new entries for breaking changes
 *
 * Breaking change detection:
 * - If new minimum version > old minimum version → breaking change
 * - Old entry gets upper bound added, new entry created
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import semver from 'semver';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============================================================================
// Configuration
// ============================================================================

const releaseDist = 'dist/release/libs';

const CONFIG = {
	// Versioned config file (git tracked)
	matrixPath: resolve(__dirname, '../compat-matrix.config.json'),
	// Output for CDN access
	outputPath: `${releaseDist}/plugin/compat-matrix.json`,

	// Package definitions
	packages: [
		{ name: 'angular-three', distPath: `${releaseDist}/core/package.json`, displayName: 'Core', isCore: true },
		{ name: 'angular-three-soba', distPath: `${releaseDist}/soba/package.json`, displayName: 'Soba' },
		{ name: 'angular-three-cannon', distPath: `${releaseDist}/cannon/package.json`, displayName: 'Cannon' },
		{ name: 'angular-three-rapier', distPath: `${releaseDist}/rapier/package.json`, displayName: 'Rapier' },
		{ name: 'angular-three-ecctrl', distPath: `${releaseDist}/ecctrl/package.json`, displayName: 'Ecctrl' },
		{
			name: 'angular-three-postprocessing',
			distPath: `${releaseDist}/postprocessing/package.json`,
			displayName: 'Postprocessing',
		},
		{ name: 'angular-three-theatre', distPath: `${releaseDist}/theatre/package.json`, displayName: 'Theatre' },
		{ name: 'angular-three-tweakpane', distPath: `${releaseDist}/tweakpane/package.json`, displayName: 'Tweakpane' },
	],

	// Peer deps shown in combined matrix (from core package)
	combinedPeerDeps: {
		angular: '@angular/core',
		three: 'three',
		ngxtension: 'ngxtension',
	},

	// Common peer deps to exclude from per-package display
	commonPeerDeps: ['@angular/common', '@angular/core', 'rxjs', 'three'],
};

// ============================================================================
// Semver Helpers
// ============================================================================

/**
 * Extract the minimum version from a semver range
 * @param {string} range - Semver range like ">=0.174.0" or ">=0.174.0 <0.183.0"
 * @returns {string|null} - Minimum version or null if invalid
 */
function getMinVersion(range) {
	if (!range) return null;
	const min = semver.minVersion(range);
	return min ? min.version : null;
}

/**
 * Detect unversioned placeholder or invalid semver versions (e.g. "0.0.0-replace")
 * Note: semver.valid('0.0.0-replace') is truthy, so prerelease must be checked explicitly.
 * @param {string} version
 * @returns {boolean}
 */
function isPlaceholderVersion(version) {
	if (!version || version === '0.0.0-replace' || !semver.valid(version)) {
		return true;
	}
	const prerelease = semver.prerelease(version);
	return Boolean(prerelease?.includes('replace'));
}

/**
 * Guard against stamping placeholder/invalid versions into new matrix entries
 * @param {string} version
 * @param {string} context
 */
function assertReleaseVersion(version, context) {
	if (isPlaceholderVersion(version)) {
		throw new Error(
			`Cannot create compatibility matrix entry for ${context} with placeholder/invalid version "${version}". Stamp release versions before running generate-compat on breaking changes or new packages.`,
		);
	}
}

/**
 * Check if a peer dep change is breaking (new min > old min)
 * @param {string} oldRange - Previous version range
 * @param {string} newRange - New version range
 * @returns {boolean}
 */
function isBreakingChange(oldRange, newRange) {
	const oldMin = getMinVersion(oldRange);
	const newMin = getMinVersion(newRange);

	if (!oldMin || !newMin) return false;

	return semver.gt(newMin, oldMin);
}

/**
 * Add upper bound to a range based on breaking version
 * @param {string} oldRange - Original range like ">=0.174.0"
 * @param {string} breakingMin - The breaking minimum version like "0.183.0"
 * @returns {string} - Updated range like ">=0.174.0 <0.183.0"
 */
function addUpperBound(oldRange, breakingMin) {
	const oldMin = getMinVersion(oldRange);
	if (!oldMin) return oldRange;

	// If already has upper bound, keep it
	if (oldRange.includes('<')) return oldRange;

	return `>=${oldMin} <${breakingMin}`;
}

/**
 * Normalize a semver range to explicit bounded format
 * Converts ^ and ~ ranges to >=min <max format for consistency
 * @param {string} range - Semver range like "^2.0.0" or "~1.5.0"
 * @returns {string} - Normalized range like ">=2.0.0 <3.0.0"
 */
function normalizeRange(range) {
	if (!range) return range;

	// Already in explicit format
	if (range.startsWith('>=')) return range;

	const min = semver.minVersion(range);
	if (!min) return range;

	// For ^ (caret): allows changes that do not modify the left-most non-zero digit
	// ^1.2.3 := >=1.2.3 <2.0.0
	// ^0.2.3 := >=0.2.3 <0.3.0
	// ^0.0.3 := >=0.0.3 <0.0.4
	if (range.startsWith('^')) {
		const { major, minor, patch } = min;
		let maxVersion;
		if (major !== 0) {
			maxVersion = `${major + 1}.0.0`;
		} else if (minor !== 0) {
			maxVersion = `0.${minor + 1}.0`;
		} else {
			maxVersion = `0.0.${patch + 1}`;
		}
		return `>=${min.version} <${maxVersion}`;
	}

	// For ~ (tilde): allows patch-level changes
	// ~1.2.3 := >=1.2.3 <1.3.0
	// ~0.2.3 := >=0.2.3 <0.3.0
	if (range.startsWith('~')) {
		const { major, minor } = min;
		return `>=${min.version} <${major}.${minor + 1}.0`;
	}

	// Fallback: just use >=min
	return `>=${min.version}`;
}

// ============================================================================
// File Helpers
// ============================================================================

/**
 * Read and parse a JSON file
 */
function readJson(filePath) {
	const absolutePath = filePath.startsWith('/') ? filePath : resolve(__dirname, '../../', filePath);
	if (!existsSync(absolutePath)) {
		return null;
	}
	return JSON.parse(readFileSync(absolutePath, 'utf8'));
}

/**
 * Write JSON file with pretty formatting
 */
function writeJson(filePath, data) {
	const absolutePath = filePath.startsWith('/') ? filePath : resolve(__dirname, '../../', filePath);
	const dir = dirname(absolutePath);
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}
	writeFileSync(absolutePath, JSON.stringify(data, null, '\t') + '\n');
}

// ============================================================================
// Matrix Generation
// ============================================================================

/**
 * Extract peer deps from package.json, excluding common ones and normalizing ranges
 */
function extractPeerDeps(packageJson, excludeCommon = true) {
	if (!packageJson?.peerDependencies) return {};

	const peerDeps = {};

	for (const [dep, range] of Object.entries(packageJson.peerDependencies)) {
		if (excludeCommon && CONFIG.commonPeerDeps.includes(dep)) {
			continue;
		}
		// Normalize all ranges to explicit bounded format
		peerDeps[dep] = normalizeRange(range);
	}

	return peerDeps;
}

/**
 * Process combined matrix - handles breaking changes for core deps
 */
function processCombinedMatrix(existingMatrix, corePackage) {
	const combined = existingMatrix?.combined || [];
	const currentVersion = corePackage.version;
	const currentPeerDeps = corePackage.peerDependencies || {};

	// Build current entry
	const currentEntry = {
		angularThree: `>=${currentVersion}`,
		three: currentPeerDeps.three || null,
		angular: currentPeerDeps['@angular/core'] || null,
		ngxtension: currentPeerDeps.ngxtension || null,
	};

	// First run - no existing entries
	if (combined.length === 0) {
		assertReleaseVersion(currentVersion, 'combined (angular-three)');
		console.log('  First run: Creating initial combined entry');
		return [currentEntry];
	}

	// Get the latest (first) entry
	const latestEntry = combined[0];

	// Check for breaking changes in any core peer dep
	const breakingChanges = [];
	for (const [key, depName] of Object.entries(CONFIG.combinedPeerDeps)) {
		const oldRange = latestEntry[key];
		const newRange = currentPeerDeps[depName];

		if (oldRange && newRange && isBreakingChange(oldRange, newRange)) {
			breakingChanges.push({ key, depName, oldRange, newRange });
		}
	}

	if (breakingChanges.length === 0) {
		// No breaking changes - only update peer dep ranges, keep angularThree version
		console.log('  No breaking changes detected, updating peer dep ranges');
		combined[0] = {
			...latestEntry,
			three: currentPeerDeps.three || latestEntry.three,
			angular: currentPeerDeps['@angular/core'] || latestEntry.angular,
			ngxtension: currentPeerDeps.ngxtension || latestEntry.ngxtension,
		};
		return combined;
	}

	// Breaking changes detected - update old entry and prepend new one
	assertReleaseVersion(currentVersion, 'combined (angular-three)');
	console.log('  Breaking changes detected:');
	for (const { key, oldRange, newRange } of breakingChanges) {
		const newMin = getMinVersion(newRange);
		console.log(`    ${key}: ${oldRange} → ${newRange} (breaking at ${newMin})`);

		// Add upper bound to old entry
		latestEntry[key] = addUpperBound(oldRange, newMin);
	}

	// Update angularThree range on old entry
	const newMin = getMinVersion(currentEntry.angularThree);
	latestEntry.angularThree = addUpperBound(latestEntry.angularThree, newMin);

	// Prepend new entry
	return [currentEntry, ...combined];
}

/**
 * Process per-package matrix - handles breaking changes for each package's specific deps
 */
function processPackagesMatrix(existingMatrix, distPackages) {
	const packages = existingMatrix?.packages || {};

	for (const pkgConfig of CONFIG.packages) {
		const distPkg = distPackages[pkgConfig.name];
		if (!distPkg) continue;

		const currentVersion = distPkg.version;
		const currentPeerDeps = extractPeerDeps(distPkg, true);

		// Skip if no specific peer deps (only common ones)
		if (Object.keys(currentPeerDeps).length === 0) continue;

		const existingPkg = packages[pkgConfig.name];
		const existingEntries = existingPkg?.entries || [];

		// Build current entry
		const currentEntry = {
			version: `>=${currentVersion}`,
			peerDependencies: currentPeerDeps,
		};

		// First run for this package
		if (existingEntries.length === 0) {
			assertReleaseVersion(currentVersion, pkgConfig.name);
			console.log(`  ${pkgConfig.displayName}: Creating initial entry`);
			packages[pkgConfig.name] = {
				displayName: pkgConfig.displayName,
				entries: [currentEntry],
			};
			continue;
		}

		// Check for breaking changes
		const latestEntry = existingEntries[0];
		const latestPeerDeps = latestEntry.peerDependencies || {};
		let hasBreaking = false;

		for (const [depName, newRange] of Object.entries(currentPeerDeps)) {
			const oldRange = latestPeerDeps[depName];
			if (oldRange && isBreakingChange(oldRange, newRange)) {
				const newMin = getMinVersion(newRange);
				console.log(`  ${pkgConfig.displayName}: ${depName} breaking at ${newMin}`);

				// Update old entry with upper bound
				latestPeerDeps[depName] = addUpperBound(oldRange, newMin);
				hasBreaking = true;
			}
		}

		if (hasBreaking) {
			assertReleaseVersion(currentVersion, pkgConfig.name);
			// Update version range on old entry
			const newMin = getMinVersion(currentEntry.version);
			latestEntry.version = addUpperBound(latestEntry.version, newMin);

			// Prepend new entry
			existingEntries.unshift(currentEntry);
		} else {
			// No breaking changes - only update peer dep ranges, keep version
			existingEntries[0] = {
				...latestEntry,
				peerDependencies: currentPeerDeps,
			};
		}

		packages[pkgConfig.name] = {
			displayName: pkgConfig.displayName,
			entries: existingEntries,
		};
	}

	return packages;
}

// ============================================================================
// Main
// ============================================================================

function main() {
	console.log('Angular Three Compatibility Matrix Generator\n');

	// Read existing matrix (if any)
	const existingMatrix = readJson(CONFIG.matrixPath);
	if (existingMatrix) {
		console.log('Found existing matrix config');
	} else {
		console.log('No existing matrix config, will create new one');
	}

	// Read all dist package.json files
	const distPackages = {};
	let corePackage = null;

	console.log('\nReading dist packages:');
	for (const pkgConfig of CONFIG.packages) {
		const pkg = readJson(pkgConfig.distPath);
		if (pkg) {
			console.log(`  ${pkgConfig.displayName}: v${pkg.version}`);
			distPackages[pkgConfig.name] = pkg;
			if (pkgConfig.isCore) {
				corePackage = pkg;
			}
		} else {
			console.warn(`  ${pkgConfig.displayName}: NOT FOUND (${pkgConfig.distPath})`);
		}
	}

	if (!corePackage) {
		throw new Error('Core package (angular-three) not found in dist. Run build first.');
	}

	// Deep clone existing data BEFORE processing (since processing mutates in place)
	const existingDataSnapshot = existingMatrix
		? JSON.stringify({ combined: existingMatrix.combined, packages: existingMatrix.packages })
		: null;

	// Process matrices
	console.log('\nProcessing combined matrix:');
	const combined = processCombinedMatrix(existingMatrix, corePackage);

	console.log('\nProcessing per-package matrix:');
	const packages = processPackagesMatrix(existingMatrix, distPackages);

	// Build output (without updatedAt for comparison)
	const outputData = {
		combined,
		packages,
	};

	// Check if there are actual changes (compare without metadata fields)
	const hasChanges = JSON.stringify(outputData) !== existingDataSnapshot;

	// Build final output with metadata
	const output = {
		$schema: 'https://angular-threejs.github.io/schemas/compat-matrix.schema.json',
		updatedAt: hasChanges ? new Date().toISOString() : existingMatrix?.updatedAt || new Date().toISOString(),
		description: 'Compatibility matrix for angular-three ecosystem packages',
		combined,
		packages,
	};

	if (hasChanges) {
		// Write to both locations
		writeJson(CONFIG.matrixPath, output);
		writeJson(CONFIG.outputPath, output);

		console.log('\nChanges detected, updated files:');
		console.log(`  - ${CONFIG.matrixPath} (git versioned)`);
		console.log(`  - ${CONFIG.outputPath} (CDN access)`);
	} else {
		// Only write to dist (for CDN), don't touch git-versioned file
		writeJson(CONFIG.outputPath, output);

		console.log('\nNo changes detected');
		console.log(`  - ${CONFIG.matrixPath} (unchanged)`);
		console.log(`  - ${CONFIG.outputPath} (copied for CDN)`);
	}

	console.log('\nSummary:');
	console.log(`  - ${combined.length} combined matrix entries`);
	console.log(`  - ${Object.keys(packages).length} packages with entries`);
}

main();
