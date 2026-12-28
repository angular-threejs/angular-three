/// <reference types="vitest" />

import angular from '@analogjs/vite-plugin-angular';

import { defineConfig } from 'vite';
import tsconfigPaths from 'vite-tsconfig-paths';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	return {
		plugins: [angular(), tsconfigPaths()],
		resolve: {
			mainFields: ['module', 'main'],
		},
		test: {
			globals: true,
			environment: 'jsdom',
			setupFiles: ['src/test-setup.ts'],
			include: ['**/*.spec.ts'],
			reporters: ['default'],
			passWithNoTests: true,
			server: {
				deps: {
					inline: ['maath'],
				},
			},
		},
		define: {
			'import.meta.vitest': mode !== 'production',
		},
	};
});
