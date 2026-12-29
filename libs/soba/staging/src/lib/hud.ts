import { NgTemplateOutlet } from '@angular/common';
import {
	ChangeDetectionStrategy,
	Component,
	computed,
	contentChild,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	Directive,
	inject,
	Injector,
	input,
	numberAttribute,
	TemplateRef,
} from '@angular/core';
import { NgtPortal, NgtPortalAutoRender } from 'angular-three';
import * as THREE from 'three';

let incrementId = 0;

/**
 * Structural directive marking the template content rendered inside an `ngts-hud` virtual scene.
 *
 * @example
 * ```html
 * <ngts-hud>
 *     <ng-template hudContent let-container="container" let-injector="injector">
 *         <ngt-mesh>
 *             <ngt-box-geometry />
 *             <ngt-mesh-basic-material color="orange" />
 *         </ngt-mesh>
 *     </ng-template>
 * </ngts-hud>
 * ```
 */
@Directive({ selector: 'ng-template[hudContent]' })
export class NgtsHUDContent {
	static ngTemplateContextGuard(
		_: NgtsHUDContent,
		_ctx: unknown,
	): _ctx is { container: THREE.Scene; injector: Injector } {
		return true;
	}
}

/**
 * Renders projected 3D content in a dedicated virtual scene overlaid on top of the main scene.
 *
 * Use `renderPriority="1"` (the default) for the primary HUD layer, which clears and renders the
 * parent scene before clearing depth and rendering the HUD scene. Use `2` or higher for additional
 * stacked HUD layers so the parent scene is not rendered multiple times per frame.
 *
 * @example
 * ```html
 * <ngts-hud [renderPriority]="1">
 *     <ng-template hudContent>
 *         <ngts-orthographic-camera [options]="{ makeDefault: true, position: [0, 0, 10] }" />
 *         <ngt-mesh>
 *             <ngt-box-geometry />
 *             <ngt-mesh-normal-material />
 *         </ngt-mesh>
 *     </ng-template>
 * </ngts-hud>
 * ```
 */
@Component({
	selector: 'ngts-hud',
	template: `
		<ngt-portal [container]="virtualScene" [autoRender]="renderPriority()" [state]="portalState()">
			<ng-template portalContent let-injector="injector">
				<ng-container
					[ngTemplateOutlet]="content()"
					[ngTemplateOutletInjector]="injector"
					[ngTemplateOutletContext]="{ container: virtualScene, injector }"
				/>
			</ng-template>
		</ngt-portal>
	`,
	imports: [NgtPortal, NgtPortalAutoRender, NgTemplateOutlet],
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsHUDImpl {
	/** Render priority for this HUD layer (clamped to `>= 1`). Use `1` for the primary layer and `2+` for stacked layers. */
	renderPriority = input(1, { transform: (value: unknown) => Math.max(1, numberAttribute(value, 1)) });

	content = contentChild.required(NgtsHUDContent, { read: TemplateRef });

	/** Virtual scene containing the projected HUD objects. */
	readonly virtualScene = (() => {
		const s = new THREE.Scene();
		s.name = `ngts-hud-virtual-scene-${incrementId++}`;
		return s;
	})();

	// keep events.enabled omitted so parent enablement (e.g. NgtsAdaptiveEvents) is preserved
	protected portalState = computed(() => ({ events: { priority: this.renderPriority() + 1 } }));

	constructor() {
		inject(DestroyRef).onDestroy(() => {
			(this.virtualScene as THREE.Scene & { dispose?: () => void }).dispose?.();
		});
	}
}

/**
 * Tuple of directives required for the HUD feature.
 *
 * @example
 * ```typescript
 * @Component({
 *     imports: [NgtsHUD],
 * })
 * export class MyScene {}
 * ```
 */
export const NgtsHUD = [NgtsHUDImpl, NgtsHUDContent] as const;
