import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const releaseOutput = join(root, 'dist/release/libs');
const { projects } = JSON.parse(readFileSync(join(root, 'nx.json'), 'utf8')).release;
const require = createRequire(import.meta.url);
const nxManifest = require.resolve('nx/package.json');
const nx = resolve(dirname(nxManifest), JSON.parse(readFileSync(nxManifest, 'utf8')).bin.nx);
const run = (script, args = []) => execFileSync(process.execPath, [script, ...args], { cwd: root, stdio: 'inherit' });

rmSync(releaseOutput, { recursive: true, force: true });
try {
	// Publish production builds from the same library targets we use in the workspace.
	run(nx, ['run-many', '-t', 'build', '-p', projects.join(','), '--configuration=production']);
	run('tools/scripts/generate-json.mjs');
	run('tools/scripts/generate-soba-json.mjs');
	mkdirSync(releaseOutput, { recursive: true });
	for (const project of projects) {
		cpSync(join(root, 'dist/libs', project), join(releaseOutput, project), { recursive: true });
	}
} catch (error) {
	rmSync(releaseOutput, { recursive: true, force: true });
	throw error;
}
