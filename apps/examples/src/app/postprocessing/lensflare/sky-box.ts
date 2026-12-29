import { ChangeDetectionStrategy, Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { NgtArgs } from 'angular-three';
import { textureResource } from 'angular-three-soba/loaders';
import * as THREE from 'three';

@Component({
	selector: 'app-sky-box',
	template: `
		@if (texture.value(); as map) {
			<ngt-mesh [userData]="noOcclusion" [scale.x]="-1">
				<ngt-sphere-geometry *args="[50, 60, 40]" />
				<ngt-mesh-basic-material [toneMapped]="false" [map]="map" [side]="BackSide" />
			</ngt-mesh>
		}
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
	imports: [NgtArgs],
})
export class SkyBox {
	protected readonly BackSide = THREE.BackSide;
	protected readonly noOcclusion = { lensflare: 'no-occlusion' };

	protected readonly texture = textureResource(() => './lensflare/digital_painting_golden_hour_sunset.jpg', {
		onLoad: (tex) => {
			tex.colorSpace = THREE.SRGBColorSpace;
		},
	});
}
