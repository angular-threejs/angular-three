import { Routes } from '@angular/router';

const routes: Routes = [
	{
		path: 'basic',
		loadComponent: () => import('./basic/basic'),
	},
	{
		path: 'outline',
		loadComponent: () => import('./outline/outline'),
	},
	{
		path: 'n8ao',
		loadComponent: () => import('./n8ao/n8ao'),
		data: {
			credits: {
				title: 'pmndrs/examples — N8AO',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/n8ao',
				class: 'text-slate-900',
			},
		},
	},
	{
		path: 'selective-bloom',
		loadComponent: () => import('./selective-bloom/selective-bloom'),
		data: {
			credits: {
				title: 'pmndrs/examples — Selective Bloom',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/selective-bloom',
				class: 'text-white',
			},
		},
	},
	{
		path: 'tilt-shift',
		loadComponent: () => import('./tilt-shift/tilt-shift'),
		data: {
			credits: {
				title: 'pmndrs/examples — Tilt Shift',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/tilt-shift',
				class: 'text-slate-900',
			},
		},
	},
	{
		path: 'lut',
		loadComponent: () => import('./lut/lut'),
		data: {
			credits: {
				title: 'pmndrs/examples — 3D LUT',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/lut',
				class: 'text-white',
			},
		},
	},
	{
		path: 'effect-group-lab',
		loadComponent: () => import('./effect-group-lab/effect-group-lab'),
		data: {
			credits: {
				title: 'pmndrs/examples — Effect Group & Composer Lab',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/shockwave',
				class: 'text-white',
			},
		},
	},
	{
		path: 'depth-picking-lab',
		loadComponent: () => import('./depth-picking-lab/depth-picking-lab'),
		data: {
			credits: {
				title: 'pmndrs/react-postprocessing — Depth Picking & Stylized Lab',
				link: 'https://github.com/pmndrs/react-postprocessing',
				class: 'text-white',
			},
		},
	},
	{
		path: 'lensflare',
		loadComponent: () => import('./lensflare/lensflare'),
		data: {
			credits: {
				title: 'pmndrs/examples — Lens Flare',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/lensflare',
				class: 'text-white',
			},
		},
	},
	{
		path: 'shockwave',
		loadComponent: () => import('./shockwave/shockwave'),
		data: {
			credits: {
				title: 'pmndrs/examples — ShockWave',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/shockwave',
				class: 'text-white',
			},
		},
	},
	{
		path: 'kuwahara',
		loadComponent: () => import('./kuwahara/kuwahara'),
		data: {
			credits: {
				title: 'pmndrs/examples — Kuwahara',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/kuwahara',
				class: 'text-slate-900',
			},
		},
	},
	{
		path: 'halftone',
		loadComponent: () => import('./halftone/halftone'),
		data: {
			credits: {
				title: 'pmndrs/examples — Halftone',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/halftone',
				class: 'text-white',
			},
		},
	},
	{
		path: 'linocut',
		loadComponent: () => import('./linocut/linocut'),
		data: {
			credits: {
				title: 'pmndrs/examples — Linocut',
				link: 'https://github.com/pmndrs/examples/tree/main/examples/linocut',
				class: 'text-slate-900',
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
