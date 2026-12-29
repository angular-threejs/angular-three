import { DestroyRef, inject, type Injector, type Signal, signal } from '@angular/core';
import { assertInjector } from 'ngxtension/assert-injector';

export interface ShowcasePreset<T> {
	readonly id: string;
	readonly label: string;
	readonly options: T;
}

export function reducedMotion({ injector }: { injector?: Injector } = {}): Signal<boolean> {
	return assertInjector(reducedMotion, injector, () => {
		const destroyRef = inject(DestroyRef);
		const reduced = signal(false);

		if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
			return reduced.asReadonly();
		}

		const query = window.matchMedia('(prefers-reduced-motion: reduce)');
		reduced.set(query.matches);

		const onChange = (event: MediaQueryListEvent) => {
			reduced.set(event.matches);
		};

		query.addEventListener('change', onChange);
		destroyRef.onDestroy(() => query.removeEventListener('change', onChange));

		return reduced.asReadonly();
	});
}

const IGNORED_KEYBOARD_SELECTOR = 'button, input, select, textarea, a[href], [contenteditable], .tp-dfwv';

export function isEditableKeyboardTarget(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	if (target.isContentEditable) return true;
	return target.closest(IGNORED_KEYBOARD_SELECTOR) !== null;
}

export function createSeededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
