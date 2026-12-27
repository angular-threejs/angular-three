/** Default version of angular-three to install */
export const ANGULAR_THREE_VERSION = '^5.0.0';
/** Default version of three to install */
export const THREE_VERSION = '^0.187.0';
/** Default version of @types/three to install */
export const THREE_TYPE_VERSION = '^0.187.0';
/** Default version of ngxtension to install */
export const NGXTENSION_VERSION = '^7.0.0';

/**
 * Peer dependencies for each auxiliary Angular Three package.
 * These are installed alongside the main package when using the aux generator.
 */
export const PEER_DEPENDENCIES: Record<string, Record<string, string>> = {
	'angular-three-soba': {
		'three-stdlib': '^2.36.1',
		'@pmndrs/vanilla': '^1.25.0',
		'@monogrid/gainmap-js': '^3.4.0',
		'camera-controls': '^3.1.2',
		maath: '^0.10.8',
		'stats-gl': '^4.1.0',
		'three-custom-shader-material': '~6.4.0',
		'three-mesh-bvh': '^0.10.0',
		'troika-three-text': '^0.54.0',
	},
	'angular-three-rapier': {
		'@dimforge/rapier3d-compat': '^0.21.0',
		'three-stdlib': '^2.36.1',
	},
	'angular-three-ecctrl': {
		'@dimforge/rapier3d-compat': '^0.21.0',
	},
	'angular-three-postprocessing': {
		maath: '^0.10.8',
		n8ao: '^2.1.2',
		postprocessing: '^6.39.6',
		'three-stdlib': '^2.36.1',
	},
	'angular-three-cannon': {
		'@pmndrs/cannon-worker-api': '^2.4.0',
		'cannon-es': '^0.20.0',
		'cannon-es-debugger': '^1.0.0',
	},
	'angular-three-tweakpane': {
		'@tweakpane/core': '^2.0.5',
		tweakpane: '^4.0.5',
	},
	'angular-three-theatre': {
		'@theatre/core': '^0.7.2',
		'@theatre/studio': '^0.7.2',
	},
};

/**
 * Sibling Angular Three packages required by certain auxiliary packages.
 * These are auto-installed alongside the selected package when using the aux generator.
 */
export const AUX_SIBLING_DEPENDENCIES: Record<string, string[]> = {
	'angular-three-ecctrl': ['angular-three-rapier'],
	'angular-three-theatre': ['angular-three-soba'],
};
