import {
	ChangeDetectionStrategy,
	Component,
	computed,
	CUSTOM_ELEMENTS_SCHEMA,
	DestroyRef,
	DOCUMENT,
	effect,
	ElementRef,
	inject,
	input,
	output,
	signal,
	untracked,
	viewChild,
} from '@angular/core';
import { beforeRender, injectStore, NgtThreeElements, NgtThreeEvent, omit, pick } from 'angular-three';
import { cursor } from 'angular-three-soba/misc';
import { easing } from 'maath';
import { mergeInputs } from 'ngxtension/inject-inputs';
import * as THREE from 'three';

const DAMP_EPS = 1e-4;

interface InlineStyleValue {
	value: string;
	priority: string;
}

interface TouchActionLeaseState {
	original: InlineStyleValue;
	claims: Set<symbol>;
}

const touchActionLeases = new WeakMap<HTMLElement, TouchActionLeaseState>();

function isHTMLElement(value: unknown): value is HTMLElement {
	return typeof HTMLElement !== 'undefined' && value instanceof HTMLElement;
}

function isPrimaryPointer(event: PointerEvent): boolean {
	if (event.isPrimary === false) return false;
	if (event.pointerType === 'mouse' && event.button !== 0) return false;
	return true;
}

function readTouchAction(element: HTMLElement): InlineStyleValue {
	return {
		value: element.style.getPropertyValue('touch-action') || element.style.touchAction || '',
		priority: element.style.getPropertyPriority('touch-action'),
	};
}

function writeTouchAction(element: HTMLElement, value: string, priority = '') {
	if (value) {
		element.style.setProperty('touch-action', value, priority);
		// fallback for DOM implementations like jsdom whose cssstyle ignores setProperty('touch-action', ...)
		if (element.style.getPropertyValue('touch-action') !== value) {
			element.style.touchAction = value;
		}
	} else {
		element.style.removeProperty('touch-action');
		if (element.style.touchAction) {
			element.style.touchAction = '';
		}
	}
}

function acquireTouchActionLease(element: HTMLElement): () => void {
	let state = touchActionLeases.get(element);
	if (!state) {
		state = {
			original: readTouchAction(element),
			claims: new Set(),
		};
		touchActionLeases.set(element, state);
	}

	const token = Symbol('ngts-presentation-touch-action');
	let released = false;
	state.claims.add(token);
	if (readTouchAction(element).value !== 'none') {
		writeTouchAction(element, 'none');
	}

	return () => {
		if (released) return;
		released = true;

		const current = touchActionLeases.get(element);
		if (!current) return;

		current.claims.delete(token);
		if (current.claims.size === 0) {
			const { value, priority } = current.original;
			writeTouchAction(element, value, priority);
			touchActionLeases.delete(element);
		}
	};
}

/**
 * Configuration options for {@link NgtsPresentationControls}.
 */
export interface NgtsPresentationControlsOptions extends Omit<Partial<NgtThreeElements['ngt-group']>, 'rotation'> {
	/**
	 * Whether pointer drag interaction is enabled.
	 * @default true
	 */
	enabled: boolean;
	/**
	 * Snap back to the resting `rotation` on release.
	 * Pass a number to customize the snap-back damping duration in seconds.
	 * @default false
	 */
	snap: boolean | number;
	/**
	 * When `true`, dragging anywhere on the target element rotates the content.
	 * When `false`, dragging only begins when pressing on projected children.
	 * @default false
	 */
	global: boolean;
	/**
	 * Custom DOM element to attach pointer listeners, cursor styles, and `touch-action: none` to.
	 * Defaults to the connected event target or renderer canvas element.
	 */
	domElement?: HTMLElement;
	/**
	 * Whether to apply `grab` / `grabbing` cursor styles to the target element.
	 * @default true
	 */
	cursor: boolean;
	/**
	 * Angular rotation speed multiplier for pointer drags.
	 * @default 1
	 */
	speed: number;
	/**
	 * Uniform scale applied to the inner group while dragging.
	 * Damps back to `1` on release.
	 * @default 1
	 */
	zoom: number;
	/**
	 * Resting Euler rotation `[x, y, z]` in radians.
	 * @default [0, 0, 0]
	 */
	rotation: [number, number, number];
	/**
	 * Vertical (X-axis) rotation bounds `[min, max]` in radians relative to `rotation[0]`.
	 * @default [0, Math.PI / 2]
	 */
	polar: [number, number];
	/**
	 * Horizontal (Y-axis) rotation bounds `[min, max]` in radians relative to `rotation[1]`.
	 * @default [-Infinity, Infinity]
	 */
	azimuth: [number, number];
	/**
	 * Damping duration in seconds for rotation and zoom smoothing.
	 * @default 0.25
	 */
	damping: number;
}

const defaultOptions: NgtsPresentationControlsOptions = {
	enabled: true,
	snap: false,
	global: false,
	cursor: true,
	speed: 1,
	zoom: 1,
	rotation: [0, 0, 0],
	polar: [0, Math.PI / 2],
	azimuth: [-Infinity, Infinity],
	damping: 0.25,
};

/**
 * Interactive wrapper that rotates its projected 3D content via pointer drags
 * with smooth damping, polar/azimuth constraints, optional snap-back, and drag zoom.
 *
 * Unlike camera controls, `NgtsPresentationControls` transforms its own inner group
 * while leaving the scene camera untouched.
 *
 * @example
 * ```html
 * <ngts-presentation-controls
 *     [options]="{ global: true, snap: true, polar: [-0.4, 0.4], azimuth: [-0.8, 0.8] }"
 *     (start)="onDragStart($event)"
 *     (end)="onDragEnd($event)"
 * >
 *     <ngt-mesh>
 *         <ngt-box-geometry />
 *         <ngt-mesh-standard-material />
 *     </ngt-mesh>
 * </ngts-presentation-controls>
 * ```
 */
@Component({
	selector: 'ngts-presentation-controls',
	template: `
		<ngt-group #group [parameters]="parameters()">
			<ngt-group
				#inner
				(pointerdown)="onLocalPointerDown($event)"
				(pointerover)="onLocalPointerOver()"
				(pointerout)="onLocalPointerOut()"
			>
				<ng-content />
			</ngt-group>
		</ngt-group>
	`,
	schemas: [CUSTOM_ELEMENTS_SCHEMA],
	changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NgtsPresentationControls {
	options = input(defaultOptions, { transform: mergeInputs(defaultOptions) });
	protected parameters = omit(this.options, [
		'enabled',
		'snap',
		'global',
		'domElement',
		'cursor',
		'speed',
		'zoom',
		'rotation',
		'polar',
		'azimuth',
		'damping',
	]);

	start = output<PointerEvent>();
	end = output<PointerEvent>();

	groupRef = viewChild.required<ElementRef<THREE.Group>>('group');
	innerRef = viewChild.required<ElementRef<THREE.Group>>('inner');

	private store = injectStore();
	private document = inject(DOCUMENT);
	private destroyRef = inject(DestroyRef);

	private enabled = pick(this.options, 'enabled');
	private snap = pick(this.options, 'snap');
	private global = pick(this.options, 'global');
	private domElement = pick(this.options, 'domElement');
	private cursorEnabled = pick(this.options, 'cursor');
	private speed = pick(this.options, 'speed');
	private zoom = pick(this.options, 'zoom');
	private rotation = pick(this.options, 'rotation', (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
	private polar = pick(this.options, 'polar', (a, b) => a[0] === b[0] && a[1] === b[1]);
	private azimuth = pick(this.options, 'azimuth', (a, b) => a[0] === b[0] && a[1] === b[1]);
	private damping = pick(this.options, 'damping');

	private dragging = signal(false);
	private hovered = signal(false);

	protected targetElement = computed<HTMLElement | null>(() => {
		const dom = this.domElement();
		const connected = this.store.events().connected;
		const glDom = this.store.gl()?.domElement;
		return (
			(isHTMLElement(dom) ? dom : null) ||
			(isHTMLElement(connected) ? connected : null) ||
			(isHTMLElement(glDom) ? glDom : null)
		);
	});

	private targetRotX = 0;
	private targetRotY = 0;
	private targetRotZ = 0;
	private snapping = false;

	private activePointerId: number | null = null;
	private lastClientX = 0;
	private lastClientY = 0;
	private capturedTarget: HTMLElement | null = null;
	private removeDragListeners: (() => void) | null = null;

	constructor() {
		cursor(() => this.enabled() && this.cursorEnabled() && (this.dragging() || this.hovered() || this.global()), {
			pointer: () => (this.dragging() ? 'grabbing' : 'grab'),
			container: this.targetElement,
		});

		let initialized = false;
		effect(() => {
			const [rx, ry, rz] = this.rotation();
			const inner = this.innerRef().nativeElement;

			if (!initialized) {
				initialized = true;
				this.targetRotX = rx;
				this.targetRotY = ry;
				this.targetRotZ = rz;
				inner.rotation.set(rx, ry, rz);
				return;
			}

			if (!untracked(this.dragging)) {
				this.targetRotX = rx;
				this.targetRotY = ry;
				this.targetRotZ = rz;
				this.store.snapshot.invalidate();
			} else {
				this.targetRotZ = rz;
			}
		});

		effect((onCleanup) => {
			const enabled = this.enabled();
			const target = this.targetElement();

			if (!enabled || !target) {
				this.endDrag();
				return;
			}

			const releaseTouchAction = acquireTouchActionLease(target);

			onCleanup(() => {
				releaseTouchAction();
				if (this.capturedTarget === target) {
					this.endDrag();
				}
			});
		});

		effect((onCleanup) => {
			const enabled = this.enabled();
			const global = this.global();
			const target = this.targetElement();

			if (!enabled || !global || !target) return;

			const onGlobalPointerDown = (event: PointerEvent) => {
				if (this.dragging() || !isPrimaryPointer(event)) return;
				this.startDrag(event);
			};

			target.addEventListener('pointerdown', onGlobalPointerDown);
			onCleanup(() => target.removeEventListener('pointerdown', onGlobalPointerDown));
		});

		this.destroyRef.onDestroy(() => {
			this.endDrag();
		});

		beforeRender(({ delta }) => {
			if (delta <= 0) return;

			const inner = this.innerRef().nativeElement;
			const snap = this.snap();
			const smoothTime = !this.dragging() && this.snapping && typeof snap === 'number' ? snap : this.damping();
			const targetScale = this.dragging() ? this.zoom() : 1;

			// damp each euler axis independently to avoid shortest-path wrap-around spins past pi
			const movingX = easing.damp(
				inner.rotation,
				'x',
				this.targetRotX,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);
			const movingY = easing.damp(
				inner.rotation,
				'y',
				this.targetRotY,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);
			const movingZ = easing.damp(
				inner.rotation,
				'z',
				this.targetRotZ,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);
			const scalingX = easing.damp(
				inner.scale,
				'x',
				targetScale,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);
			const scalingY = easing.damp(
				inner.scale,
				'y',
				targetScale,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);
			const scalingZ = easing.damp(
				inner.scale,
				'z',
				targetScale,
				smoothTime,
				delta,
				Infinity,
				undefined,
				DAMP_EPS,
			);

			if (movingX || movingY || movingZ || scalingX || scalingY || scalingZ) {
				this.store.snapshot.invalidate();
			} else if (this.snapping) {
				this.snapping = false;
			}
		});
	}

	protected onLocalPointerDown(event: NgtThreeEvent<PointerEvent>) {
		if (!this.enabled() || this.global() || this.dragging()) return;

		const nativeEvent = event.nativeEvent;
		if (!nativeEvent || !isPrimaryPointer(nativeEvent)) return;

		event.stopPropagation();
		this.startDrag(nativeEvent);
	}

	protected onLocalPointerOver() {
		this.hovered.set(true);
	}

	protected onLocalPointerOut() {
		this.hovered.set(false);
	}

	private startDrag(event: PointerEvent) {
		if (this.activePointerId !== null) return;

		const pointerId = typeof event.pointerId === 'number' ? event.pointerId : 0;
		const target = this.targetElement();
		const win = this.document.defaultView;

		this.activePointerId = pointerId;
		this.lastClientX = event.clientX;
		this.lastClientY = event.clientY;
		this.snapping = false;
		this.capturedTarget = target;
		this.dragging.set(true);

		if (target) {
			try {
				target.setPointerCapture?.(pointerId);
			} catch {
				// synthetic pointer events without an active browser pointer throw NotFoundError
			}
		}

		win?.addEventListener('pointermove', this.onWindowPointerMove);
		win?.addEventListener('pointerup', this.onWindowPointerEnd);
		win?.addEventListener('pointercancel', this.onWindowPointerEnd);
		target?.addEventListener('lostpointercapture', this.onTargetLostPointerCapture);
		this.document.addEventListener('lostpointercapture', this.onTargetLostPointerCapture);
		win?.addEventListener('lostpointercapture', this.onTargetLostPointerCapture);

		this.removeDragListeners = () => {
			win?.removeEventListener('pointermove', this.onWindowPointerMove);
			win?.removeEventListener('pointerup', this.onWindowPointerEnd);
			win?.removeEventListener('pointercancel', this.onWindowPointerEnd);
			target?.removeEventListener('lostpointercapture', this.onTargetLostPointerCapture);
			this.document.removeEventListener('lostpointercapture', this.onTargetLostPointerCapture);
			win?.removeEventListener('lostpointercapture', this.onTargetLostPointerCapture);
		};

		this.start.emit(event);
		this.store.snapshot.invalidate();
	}

	private onWindowPointerMove = (event: PointerEvent) => {
		if (this.activePointerId === null) return;
		const pointerId = typeof event.pointerId === 'number' ? event.pointerId : 0;
		if (pointerId !== this.activePointerId) return;

		const dx = event.clientX - this.lastClientX;
		const dy = event.clientY - this.lastClientY;
		this.lastClientX = event.clientX;
		this.lastClientY = event.clientY;

		const target = this.capturedTarget ?? this.targetElement();
		const size = this.store.snapshot.size;
		const width = target?.clientWidth || size.width;
		const height = target?.clientHeight || size.height;
		if (width <= 0 || height <= 0) return;

		const speed = this.speed();
		const deltaX = (dy / height) * Math.PI * speed;
		const deltaY = (dx / width) * Math.PI * 2 * speed;

		const baseRot = this.rotation();
		const polar = this.polar();
		const azimuth = this.azimuth();

		this.targetRotX = THREE.MathUtils.clamp(this.targetRotX + deltaX, baseRot[0] + polar[0], baseRot[0] + polar[1]);
		this.targetRotY = THREE.MathUtils.clamp(
			this.targetRotY + deltaY,
			baseRot[1] + azimuth[0],
			baseRot[1] + azimuth[1],
		);
		this.targetRotZ = baseRot[2];

		this.store.snapshot.invalidate();
	};

	private onWindowPointerEnd = (event: PointerEvent) => {
		if (this.activePointerId === null) return;
		const pointerId = typeof event.pointerId === 'number' ? event.pointerId : 0;
		if (pointerId !== this.activePointerId) return;
		this.endDrag(event);
	};

	private onTargetLostPointerCapture = (event: PointerEvent) => {
		if (this.activePointerId === null) return;
		const pointerId = typeof event.pointerId === 'number' ? event.pointerId : 0;
		if (pointerId !== this.activePointerId) return;
		this.endDrag(event);
	};

	private endDrag(event?: PointerEvent) {
		if (this.activePointerId === null) return;

		const pointerId = this.activePointerId;
		const target = this.capturedTarget;

		this.activePointerId = null;
		this.capturedTarget = null;
		this.removeDragListeners?.();
		this.removeDragListeners = null;

		if (target) {
			try {
				target.releasePointerCapture?.(pointerId);
			} catch {
				// ignore when pointer capture was not active on target
			}
		}

		this.dragging.set(false);

		const snap = this.snap();
		if (snap !== false) {
			const [rx, ry, rz] = this.rotation();
			this.targetRotX = rx;
			this.targetRotY = ry;
			this.targetRotZ = rz;
			this.snapping = true;
		}

		if (event) {
			this.end.emit(event);
		}
		this.store.snapshot.invalidate();
	}
}
