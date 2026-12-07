import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const releaseOutput = join(root, 'dist/release/libs');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const { namedInputs, release, targetDefaults } = readJson(join(root, 'nx.json'));
const pnpm = process.env.npm_execpath;
if (!pnpm) throw new Error('Run this script with pnpm package.');
const stage = mkdtempSync(join(tmpdir(), 'angular-three-release-'));

try {
	rmSync(releaseOutput, { recursive: true, force: true });
	// Deploy from the shared lockfile: linking the release toolchain into a temporary
	// directory can still let a build tool resolve the Angular 22 compiler from the workspace.
	const deployArgs = ['--filter', '@internal/angular-three-release', 'deploy', stage];
	const pnpmIsScript = /\.[cm]?js$/.test(pnpm);
	execFileSync(pnpmIsScript ? process.execPath : pnpm, pnpmIsScript ? [pnpm, ...deployArgs] : deployArgs, {
		cwd: root,
		stdio: 'inherit',
	});
	const requireFromStage = createRequire(join(stage, 'package.json'));
	const { version: compilerVersion } = requireFromStage('@angular/compiler-cli/package.json');
	if (!compilerVersion.startsWith('20.')) {
		throw new Error(`Release packages must be compiled with Angular 20; found ${compilerVersion}`);
	}
	const nxManifest = requireFromStage.resolve('nx/package.json');
	const nx = resolve(dirname(nxManifest), readJson(nxManifest).bin.nx);
	for (const path of ['libs', 'tsconfig.base.json', 'LICENSE', 'tools/scripts']) {
		cpSync(join(root, path), join(stage, path), { recursive: true });
	}
	// Use the real library targets, without loading the dev-only test and lint plugins.
	writeFileSync(join(stage, 'nx.json'), JSON.stringify({ namedInputs, targetDefaults }));
	const run = (file, args = []) =>
		execFileSync(process.execPath, [file, ...args], {
			cwd: stage,
			env: { ...process.env, NX_WORKSPACE_ROOT_PATH: stage, NX_DAEMON: 'false', NX_NO_CLOUD: 'true' },
			stdio: 'inherit',
		});
	console.log(`Building release packages with Angular ${compilerVersion}`);
	run(nx, ['run-many', '-t', 'build', '-p', release.projects.join(','), '--skip-nx-cache']);
	run('tools/scripts/generate-json.mjs');
	run('tools/scripts/generate-soba-json.mjs');
	const built = join(stage, 'dist/libs');
	for (const project of release.projects) {
		const library = join(built, project);
		const { peerDependencies } = readJson(join(library, 'package.json'));
		if (!peerDependencies?.['@angular/core']) continue;
		const bundles = join(library, 'fesm2022');
		let hasAngularDeclarations = false;
		for (const file of readdirSync(bundles).filter((name) => name.endsWith('.mjs'))) {
			const source = readFileSync(join(bundles, file), 'utf8');
			for (const [, version] of source.matchAll(
				/ɵɵngDeclare\w+\(\{\s*minVersion: ['"][^'"]+['"],\s*version: ['"]([^'"]+)/g,
			)) {
				hasAngularDeclarations = true;
				if (version !== compilerVersion) throw new Error(`${project}: bundle ${file} uses Angular ${version}`);
			}
		}
		if (!hasAngularDeclarations) throw new Error(`${project}: Angular partial declarations not found`);
	}
	cpSync(built, releaseOutput, { recursive: true });
} catch (error) {
	rmSync(releaseOutput, { recursive: true, force: true });
	throw error;
} finally {
	rmSync(stage, { recursive: true, force: true });
}
