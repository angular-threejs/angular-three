import { computed, DestroyRef, DOCUMENT, effect, inject, Injector } from '@angular/core';
import { injectStore } from 'angular-three';
import { assertInjector } from 'ngxtension/assert-injector';

/**
 * Configuration options for {@link cursor}.
 */
export interface NgtsCursorOptions {
	/**
	 * Cursor value while hovered. Accepts a static CSS cursor string or a reactive getter.
	 * @default 'pointer'
	 */
	pointer?: string | (() => string);
	/**
	 * Explicit fallback cursor applied when the final hover claim releases.
	 * When omitted, the element's original inline cursor style is restored.
	 */
	auto?: string;
	/**
	 * Target element to style. Defaults to the connected event target, canvas element, or document body.
	 */
	container?: HTMLElement | (() => HTMLElement | null | undefined);
	/**
	 * Custom injector for dependency injection context.
	 */
	injector?: Injector;
}

interface InlineCursorValue {
	value: string;
	priority: string;
}

interface CursorEntry {
	token: symbol;
	cursor: string;
}

interface CursorStackState {
	original: InlineCursorValue;
	stack: CursorEntry[];
}

const cursorStacks = new WeakMap<HTMLElement, CursorStackState>();

function isHTMLElement(value: unknown): value is HTMLElement {
	return typeof HTMLElement !== 'undefined' && value instanceof HTMLElement;
}

function captureInlineCursor(element: HTMLElement): InlineCursorValue {
	return {
		value: element.style.getPropertyValue('cursor'),
		priority: element.style.getPropertyPriority('cursor'),
	};
}

function restoreInlineCursor(element: HTMLElement, original: InlineCursorValue) {
	if (original.value) element.style.setProperty('cursor', original.value, original.priority);
	else element.style.removeProperty('cursor');
}

function upsertCursor(element: HTMLElement, token: symbol, activeCursor: string) {
	let state = cursorStacks.get(element);
	if (!state) {
		state = {
			original: captureInlineCursor(element),
			stack: [],
		};
		cursorStacks.set(element, state);
	}

	const existingIndex = state.stack.findIndex((entry) => entry.token === token);
	if (existingIndex !== -1) {
		// update in place to preserve LIFO ownership order
		state.stack[existingIndex].cursor = activeCursor;
		if (existingIndex === state.stack.length - 1) {
			element.style.cursor = activeCursor;
		}
		return;
	}

	state.stack.push({ token, cursor: activeCursor });
	element.style.cursor = activeCursor;
}

function releaseCursor(element: HTMLElement, token: symbol, auto?: string) {
	const state = cursorStacks.get(element);
	if (!state) return;

	const index = state.stack.findIndex((entry) => entry.token === token);
	if (index === -1) return;

	state.stack.splice(index, 1);

	if (state.stack.length > 0) {
		element.style.cursor = state.stack[state.stack.length - 1].cursor;
		return;
	}

	if (auto !== undefined) {
		element.style.cursor = auto;
	} else {
		restoreInlineCursor(element, state.original);
	}
	cursorStacks.delete(element);
}

/**
 * Reactively applies a CSS cursor to the canvas or target element while hovered,
 * restoring prior cursor ownership in LIFO order when multiple consumers overlap.
 *
 * @param hovered - Reactive predicate indicating whether this consumer is hovered
 * @param options - Optional cursor values, target container, and injector
 *
 * @example
 * ```typescript
 * hovered = signal(false);
 *
 * constructor() {
 *     cursor(this.hovered, { pointer: 'grab' });
 * }
 * ```
 */
export function cursor(hovered: () => boolean, options?: NgtsCursorOptions): void {
	assertInjector(cursor, options?.injector, () => {
		const store = injectStore({ optional: true });
		const doc = inject(DOCUMENT, { optional: true });
		const destroyRef = inject(DestroyRef);

		const target = computed(() => {
			const container = options?.container;
			const resolvedContainer = typeof container === 'function' ? container() : container;
			const connected = store?.events().connected;
			const domElement = store?.gl()?.domElement;

			return (
				(isHTMLElement(resolvedContainer) ? resolvedContainer : null) ||
				(isHTMLElement(connected) ? connected : null) ||
				(isHTMLElement(domElement) ? domElement : null) ||
				(isHTMLElement(doc?.body) ? doc.body : null)
			);
		});

		const token = Symbol('ngts-cursor');
		let activeTarget: HTMLElement | null = null;

		const releaseActive = () => {
			if (!activeTarget) return;
			releaseCursor(activeTarget, token, options?.auto);
			activeTarget = null;
		};

		effect(() => {
			if (!hovered()) {
				releaseActive();
				return;
			}

			const nextTarget = target();
			if (activeTarget && activeTarget !== nextTarget) {
				releaseActive();
			}

			if (!nextTarget) return;

			const pointer = options?.pointer;
			const activeCursor = typeof pointer === 'function' ? pointer() : (pointer ?? 'pointer');
			upsertCursor(nextTarget, token, activeCursor);
			activeTarget = nextTarget;
		});

		destroyRef.onDestroy(releaseActive);
	});
}
