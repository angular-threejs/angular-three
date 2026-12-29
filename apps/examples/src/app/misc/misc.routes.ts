import { Routes } from '@angular/router';

const routes: Routes = [
	{
		path: 'basic',
		loadComponent: () => import('./basic/basic'),
	},
	{
		path: 'svg-renderer',
		loadComponent: () => import('./svg-renderer/svg-renderer'),
		data: {
			credits: {
				title: 'SVG Renderer w/ Lines',
				link: 'https://threejs.org/examples/#svg_lines',
				class: 'text-white',
			},
		},
	},
	{
		path: 'pointer-events',
		loadComponent: () => import('./pointer-events/pointer-events'),
		data: {
			credits: {
				title: 'Pointer Events',
				link: 'https://docs.tresjs.org/api/events.html',
				class: 'text-white',
			},
		},
	},
	{
		path: 'webgpu-renderer',
		loadComponent: () => import('./webgpu-renderer/webgpu-renderer'),
		data: {
			credits: {
				title: "Threlte's WebGPU Renderer example",
				link: 'https://threlte.xyz/docs/learn/advanced/webgpu',
			},
		},
	},
	{
		path: 'webgpu-tsl',
		loadComponent: () => import('./webgpu-tsl/webgpu-tsl'),
		data: {
			credits: {
				title: 'THREE.js TSL Angular Slicing',
				link: 'https://threejs.org/examples/?q=tsl#webgpu_tsl_angular_slicing',
			},
		},
	},
	{
		path: 'particle-maxime',
		loadComponent: () => import('./particle-maxime/particle-maxime'),
		data: {
			credits: {
				title: 'The magical world of particles with React Three Fiber and shaders',
				link: 'https://blog.maximeheckel.com/posts/the-magical-world-of-particles-with-react-three-fiber-and-shaders/',
				class: 'text-white',
			},
		},
	},
	{
		path: 'kinetic-bay',
		loadComponent: () => import('./kinetic-bay/kinetic-bay'),
		title: 'Angular Three Demo - Orbital Calibration & Portal Bay',
		data: {
			credits: {
				title: 'Core *parent <-> *args & NgtPortal Ownership Bay',
				link: 'https://angularthree.org',
				class: 'text-white',
			},
		},
	},
	{
		path: 'gpgpu-curl-noise',
		loadComponent: () => import('./gpgpu-curl-noise/gpgpu-curl-noise'),
		data: {
			credits: {
				title: 'pmndrs/examples — GPGPU Curl Noise DOF',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/gpgpu-curl-noise-dof',
				class: 'text-white',
			},
		},
	},
	{
		path: 'diamond-refraction',
		loadComponent: () => import('./diamond-refraction/diamond-refraction'),
		data: {
			credits: {
				title: 'pmndrs/examples — Diamond Refraction',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/diamond-refraction',
				class: 'text-slate-900',
			},
		},
	},
	{
		path: 'spotlight-shadows',
		loadComponent: () => import('./spotlight-shadows/spotlight-shadows'),
		data: {
			credits: {
				title: 'pmndrs/examples — Spotlight Shadows',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/spotlight-shadows',
				class: 'text-white',
			},
		},
	},
	{
		path: '',
		redirectTo: 'basic',
		pathMatch: 'full',
	},
];

export default routes;
