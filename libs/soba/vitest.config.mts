/// <reference types="vitest" />

import angular from '@analogjs/vite-plugin-angular';

import { defineConfig } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	return {
		plugins: [
			angular(),
			tsconfigPaths(),
			{
				// @pmndrs/vanilla's CameraShake imports SimplexNoise from the three Addons barrel,
				// which eagerly evaluates TTFLoader's remote CDN opentype.js import under Vitest/Node.
				name: 'pmndrs-vanilla-simplex-noise',
				enforce: 'pre',
				resolveId(source, importer) {
					if (source === 'three/examples/jsm/Addons.js' && importer?.includes('@pmndrs/vanilla')) {
						return this.resolve('three/examples/jsm/math/SimplexNoise.js', importer, { skipSelf: true });
					}
					return null;
				},
			},
		],
		resolve: {
			mainFields: ['module', 'main'],
			// @analogjs/vite-plugin-angular@3.0.1 invokes Vite 8's createIdResolver while Vitest 4 runs Vite 7,
			// whose resolved config omits resolve.tsconfigPaths and crashes rolldown's viteResolvePlugin on styleUrl imports.
			tsconfigPaths: false,
		},
		test: {
			globals: true,
			environment: 'jsdom',
			setupFiles: ['src/test-setup.ts'],
			include: ['**/*.spec.ts'],
			reporters: ['default'],
			hideSkippedTests: true,
			passWithNoTests: true,
			server: {
				deps: {
					inline: ['@pmndrs/vanilla'],
				},
			},
		},
		define: {
			'import.meta.vitest': mode !== 'production',
		},
	};
});
