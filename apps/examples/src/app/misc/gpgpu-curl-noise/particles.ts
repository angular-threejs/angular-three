import {
	ChangeDetectionStrategy,
	Component,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	ElementRef,
	inject,
	input,
	viewChild,
} from '@angular/core';
import { beforeRender, injectStore, NgtPortal } from 'angular-three';
import { fbo } from 'angular-three-soba/misc';
import * as THREE from 'three';
import dofFrag from './dof.frag.glsl' with { loader: 'text' };
import dofVert from './dof.vert.glsl' with { loader: 'text' };
import { createCurlSeedTexture } from './seed';
import simFrag from './simulation.frag.glsl' with { loader: 'text' };
import simVert from './simulation.vert.glsl' with { loader: 'text' };

const SIMULATION_SIZE = 512;

function createParticleUVPositions(size: number): Float32Array {
	const length = size * size;
	const particles = new Float32Array(length * 3);
	for (let i = 0; i < length; i++) {
		const i3 = i * 3;
		particles[i3 + 0] = (i % size) / size;
		particles[i3 + 1] = Math.floor(i / size) / size;
		particles[i3 + 2] = 0;
	}
	return particles;
}

@Component({
	selector: 'app-curl-particles',
	template: `
		<ngt-portal [container]="simScene">
			<ngt-mesh *portalContent>
				<ngt-shader-material
					#simMat
					[uniforms]="simUniforms"
					[vertexShader]="simVert"
					[fragmentShader]="simFrag"
				/>
				<ngt-buffer-geometry>
					<ngt-buffer-attribute
						attach="attributes.position"
						[count]="positions.length / 3"
						[array]="positions"
						[itemSize]="3"
					/>
					<ngt-buffer-attribute
						attach="attributes.uv"
						[count]="uvs.length / 2"
						[array]="uvs"
						[itemSize]="2"
					/>
				</ngt-buffer-geometry>
			</ngt-mesh>
		</ngt-portal>

		<ngt-points [frustumCulled]="false">
			<ngt-shader-material
				#dofMat
				transparent
				[depthWrite]="false"
				[blending]="NormalBlending"
				[uniforms]="dofUniforms"
				[vertexShader]="dofVert"
				[fragmentShader]="dofFrag"
			/>
			<ngt-buffer-geometry>
				<ngt-buffer-attribute
					attach="attributes.position"
					[count]="particlePositions.length / 3"
					[array]="particlePositions"
					[itemSize]="3"
				/>
			</ngt-buffer-geometry>
		</ngt-points>
	`,
	imports: [NgtPortal],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CurlParticles {
	focus = input(5.1);
	speed = input(100);
	aperture = input(1.8);
	fov = input(20);
	curl = input(0.25);

	protected readonly simVert = simVert;
	protected readonly simFrag = simFrag;
	protected readonly dofVert = dofVert;
	protected readonly dofFrag = dofFrag;
	protected readonly NormalBlending = THREE.NormalBlending;

	protected readonly simScene = new THREE.Scene();
	private readonly simCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1 / Math.pow(2, 53), 1);

	protected readonly positions = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, 1, 1, 0, -1, 1, 0]);
	protected readonly uvs = new Float32Array([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0]);
	protected readonly particlePositions = createParticleUVPositions(SIMULATION_SIZE);

	private readonly store = injectStore();
	private readonly seedTexture = createCurlSeedTexture(SIMULATION_SIZE);
	private simTime = 0;

	private readonly renderTarget = fbo(() => {
		const gl = this.store.snapshot.gl;
		const type =
			gl.capabilities.isWebGL2 && gl.extensions.has('EXT_color_buffer_float')
				? THREE.FloatType
				: THREE.HalfFloatType;

		return {
			width: SIMULATION_SIZE,
			height: SIMULATION_SIZE,
			settings: {
				minFilter: THREE.NearestFilter,
				magFilter: THREE.NearestFilter,
				format: THREE.RGBAFormat,
				stencilBuffer: false,
				type,
			},
		};
	});

	protected readonly simUniforms: Record<string, THREE.IUniform> = {
		positions: { value: this.seedTexture },
		uTime: { value: 0 },
		uCurlFreq: { value: 0.25 },
	};

	protected readonly dofUniforms: Record<string, THREE.IUniform> = {
		positions: { value: null },
		uTime: { value: 0 },
		uFocus: { value: 5.1 },
		uFov: { value: 50 },
		uBlur: { value: 30 },
	};

	private readonly simMatRef = viewChild<ElementRef<THREE.ShaderMaterial>>('simMat');
	private readonly dofMatRef = viewChild<ElementRef<THREE.ShaderMaterial>>('dofMat');

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			this.seedTexture.dispose();
		});

		beforeRender(({ gl, clock, delta }) => {
			const simMat = this.simMatRef()?.nativeElement;
			const dofMat = this.dofMatRef()?.nativeElement;
			if (!simMat || !dofMat) return;

			// accumulate simulation phase with clamped delta so changing speed never jumps the cloud
			this.simTime += Math.min(delta, 0.05) * this.speed();

			const prev = gl.getRenderTarget();
			try {
				gl.setRenderTarget(this.renderTarget);
				gl.clear();
				gl.render(this.simScene, this.simCamera);
			} finally {
				gl.setRenderTarget(prev);
			}

			dofMat.uniforms['positions'].value = this.renderTarget.texture;
			dofMat.uniforms['uTime'].value = clock.elapsedTime;
			dofMat.uniforms['uFocus'].value = THREE.MathUtils.lerp(dofMat.uniforms['uFocus'].value, this.focus(), 0.1);
			dofMat.uniforms['uFov'].value = THREE.MathUtils.lerp(dofMat.uniforms['uFov'].value, this.fov(), 0.1);
			dofMat.uniforms['uBlur'].value = THREE.MathUtils.lerp(
				dofMat.uniforms['uBlur'].value,
				(5.6 - this.aperture()) * 9,
				0.1,
			);

			simMat.uniforms['uTime'].value = this.simTime;
			simMat.uniforms['uCurlFreq'].value = THREE.MathUtils.lerp(
				simMat.uniforms['uCurlFreq'].value,
				this.curl(),
				0.1,
			);
		});
	}
}
