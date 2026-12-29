import {
	booleanAttribute,
	computed,
	DestroyRef,
	Directive,
	effect,
	ElementRef,
	inject,
	InjectionToken,
	input,
	isDevMode,
	signal,
	type Signal,
	untracked,
	type WritableSignal,
} from '@angular/core';
import type { Line, Mesh, Object3D, Points } from 'three';
import { getInstanceState } from '../instance';
import { is } from '../utils/is';
import { resolveRef } from '../utils/resolve-ref';

interface NgtSelectionState {
	emptySelection: Array<ElementRef<Object3D> | Object3D>;
	emptyObjects: Object3D[];
	claimsByContext: WeakMap<NgtSelectionApi, WeakMap<Object3D, number>>;
	exclusions: WeakMap<Object3D, Set<Signal<boolean>>>;
	exclusionRegistryVersion: WritableSignal<number>;
}

const NGT_SELECTION_STATE = new InjectionToken<NgtSelectionState>('NGT_SELECTION_STATE', {
	providedIn: 'root',
	factory: () => ({
		emptySelection: Object.freeze([]) as unknown as Array<ElementRef<Object3D> | Object3D>,
		emptyObjects: Object.freeze([]) as unknown as Object3D[],
		claimsByContext: new WeakMap<NgtSelectionApi, WeakMap<Object3D, number>>(),
		exclusions: new WeakMap<Object3D, Set<Signal<boolean>>>(),
		exclusionRegistryVersion: signal(0),
	}),
});

function isSelectable(object: Object3D): boolean {
	return is.three<Mesh>(object, 'isMesh') || is.three<Line>(object, 'isLine') || is.three<Points>(object, 'isPoints');
}

function isExcluded(state: NgtSelectionState, object: Object3D): boolean {
	const signals = state.exclusions.get(object);
	if (!signals) return false;
	for (const excluded of signals) {
		if (excluded()) return true;
	}
	return false;
}

function collectSelectable(state: NgtSelectionState, object: Object3D, out: Object3D[] = []): Object3D[] {
	if (isExcluded(state, object)) return out;
	if (isSelectable(object)) out.push(object);
	for (const child of object.children) {
		collectSelectable(state, child, out);
	}
	return out;
}

function shallowArrayEqual<T>(a: readonly T[], b: readonly T[]): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i] !== b[i]) return false;
	}
	return true;
}

function dedupeSelection(
	state: NgtSelectionState,
	entries: Array<ElementRef<Object3D> | Object3D>,
): Array<ElementRef<Object3D> | Object3D> {
	if (entries.length === 0) return state.emptySelection;
	if (entries.length === 1) return entries;

	const seen = new Set<Object3D>();
	let hasDuplicates = false;
	for (const entry of entries) {
		const obj = resolveRef(entry);
		if (!obj) continue;
		if (seen.has(obj)) {
			hasDuplicates = true;
			break;
		}
		seen.add(obj);
	}

	if (!hasDuplicates) return entries;

	seen.clear();
	const result: Array<ElementRef<Object3D> | Object3D> = [];
	for (const entry of entries) {
		const obj = resolveRef(entry);
		if (!obj) {
			result.push(entry);
			continue;
		}
		if (seen.has(obj)) continue;
		seen.add(obj);
		result.push(entry);
	}

	return result;
}

function syncClaims(state: NgtSelectionState, api: NgtSelectionApi, prev: Object3D[], next: Object3D[]) {
	if (shallowArrayEqual(prev, next)) return;

	let claims = state.claimsByContext.get(api);
	if (!claims) {
		claims = new WeakMap();
		state.claimsByContext.set(api, claims);
	}

	const prevSet = new Set(prev);
	const nextSet = new Set(next);

	const toAdd: Object3D[] = [];
	for (const obj of nextSet) {
		if (prevSet.has(obj)) continue;
		const count = claims.get(obj) ?? 0;
		claims.set(obj, count + 1);
		if (count === 0) toAdd.push(obj);
	}

	const toRemove = new Set<Object3D>();
	for (const obj of prevSet) {
		if (nextSet.has(obj)) continue;
		const prevCount = claims.get(obj) ?? 0;
		if (prevCount <= 1) {
			claims.delete(obj);
			if (prevCount === 1) toRemove.add(obj);
		} else {
			claims.set(obj, prevCount - 1);
		}
	}

	if (toAdd.length === 0 && toRemove.size === 0) return;

	api.update((current) => {
		if (toRemove.size === 0) return [...current, ...toAdd];

		// remove at most one strict match per object so manual entries survive
		const remaining = new Set(toRemove);
		let removed = false;
		const filtered: Array<ElementRef<Object3D> | Object3D> = [];
		for (const entry of current) {
			if (remaining.size > 0 && remaining.has(entry as Object3D)) {
				remaining.delete(entry as Object3D);
				removed = true;
				continue;
			}
			filtered.push(entry);
		}

		if (!removed) return toAdd.length === 0 ? current : [...current, ...toAdd];
		if (toAdd.length > 0) filtered.push(...toAdd);
		return filtered;
	});
}

/**
 * Directive that provides a selection context for descendant `NgtSelect` directives.
 *
 * Exposes the deduplicated selection as a readonly `selected` signal (empty when `enabled` is `false`)
 * and allows programmatic updates via `update()`.
 *
 * @example
 * ```html
 * <ngt-group selection>
 *     <ngt-mesh [select]="isSelected()">
 *         <ngt-box-geometry />
 *     </ngt-mesh>
 * </ngt-group>
 * ```
 */
@Directive({ selector: '[selection]' })
export class NgtSelectionApi {
	enabled = input(true, { alias: 'selection', transform: booleanAttribute });

	private state = inject(NGT_SELECTION_STATE);
	private source = signal<Array<ElementRef<Object3D> | Object3D>>([]);
	selected = computed(() =>
		this.enabled() ? dedupeSelection(this.state, this.source()) : this.state.emptySelection,
	);

	update(...args: Parameters<typeof this.source.update>) {
		this.source.update(...args);
	}
}

/**
 * Directive for selecting or excluding Three.js `Object3D` subtrees within an `NgtSelectionApi` context.
 *
 * When `select` is enabled, collects selectable objects (`Mesh`, `Line`, `Points` and subclasses) from the
 * host and its descendants, pruning any subtree marked with `selectExclude`.
 *
 * Note: imperative `Object3D.add()` / `.remove()` mutations outside Angular's renderer are not tracked reactively.
 *
 * @example
 * ```html
 * <ngt-group selection>
 *     <ngt-group select>
 *         <ngt-mesh>
 *             <ngt-box-geometry />
 *         </ngt-mesh>
 *         <ngt-mesh selectExclude>
 *             <ngt-sphere-geometry />
 *         </ngt-mesh>
 *     </ngt-group>
 * </ngt-group>
 * ```
 */
@Directive({ selector: '[select], [selectExclude]' })
export class NgtSelect {
	enabled = input(false, { transform: booleanAttribute, alias: 'select' });
	exclude = input(false, { transform: booleanAttribute, alias: 'selectExclude' });

	constructor() {
		const elementRef = inject<ElementRef<Object3D>>(ElementRef);
		const selectionApi = inject(NgtSelectionApi, { optional: true });
		const state = inject(NGT_SELECTION_STATE);
		const destroyRef = inject(DestroyRef);
		const host = elementRef.nativeElement;

		if (!is.object3D(host)) {
			if (isDevMode()) {
				let warned = false;
				effect(() => {
					if (!warned && (this.enabled() || this.exclude())) {
						warned = true;
						console.warn(
							'[NGT] NgtSelect ([select] / [selectExclude]) can only be used on Three.js Object3D hosts.',
							host,
						);
					}
				});
			}
			return;
		}

		// register exclusion signal in DI state before checking selectionApi so exclusions work across contexts
		let hostExclusions = state.exclusions.get(host);
		if (!hostExclusions) {
			hostExclusions = new Set();
			state.exclusions.set(host, hostExclusions);
		}
		hostExclusions.add(this.exclude);
		untracked(() => state.exclusionRegistryVersion.update((v) => v + 1));

		const unregisterExclusion = () => {
			const registered = state.exclusions.get(host);
			if (!registered?.delete(this.exclude)) return;
			if (registered.size === 0) state.exclusions.delete(host);
			untracked(() => state.exclusionRegistryVersion.update((v) => v + 1));
		};

		if (!selectionApi) {
			if (isDevMode()) {
				let warned = false;
				effect(() => {
					if (!warned && this.enabled()) {
						warned = true;
						console.warn(
							'[NGT] NgtSelect ([select]) requires an ancestor NgtSelectionApi ([selection] or hostDirectives: [NgtSelectionApi]).',
							host,
						);
					}
				});
			}

			destroyRef.onDestroy(unregisterExclusion);
			return;
		}

		// tracks Three.js 'removed' events when unprepared descendants are reparented outside host
		const subtreeVersion = signal(0);
		const watchedNodes = new Set<Object3D>();
		const onDescendantRemoved = () => {
			untracked(() => subtreeVersion.update((v) => v + 1));
		};
		const syncWatchedNodes = (objects: Object3D[]) => {
			const nextWatched = new Set<Object3D>();
			for (const obj of objects) {
				let current: Object3D | null = obj;
				while (current && current !== host) {
					nextWatched.add(current);
					current = current.parent;
				}
			}

			for (const node of watchedNodes) {
				if (!nextWatched.has(node)) {
					node.removeEventListener('removed', onDescendantRemoved);
					watchedNodes.delete(node);
				}
			}
			for (const node of nextWatched) {
				if (!watchedNodes.has(node)) {
					node.addEventListener('removed', onDescendantRemoved);
					watchedNodes.add(node);
				}
			}
		};

		const candidates = computed(
			() => {
				if (!this.enabled()) return state.emptyObjects;
				state.exclusionRegistryVersion();
				subtreeVersion();
				getInstanceState(host)?.objects?.();
				return collectSelectable(state, host);
			},
			{ equal: shallowArrayEqual },
		);

		let claimed: Object3D[] = state.emptyObjects;

		effect(() => {
			subtreeVersion();
			const next = candidates();
			untracked(() => {
				syncWatchedNodes(next);
				syncClaims(state, selectionApi, claimed, next);
			});
			claimed = next;
		});

		destroyRef.onDestroy(() => {
			syncWatchedNodes(state.emptyObjects);
			syncClaims(state, selectionApi, claimed, state.emptyObjects);
			claimed = state.emptyObjects;
			unregisterExclusion();
		});
	}
}

/**
 * Array containing `NgtSelectionApi` and `NgtSelect` directives for convenient importing.
 *
 * @example
 * ```typescript
 * @Component({
 *     imports: [NgtSelection],
 * })
 * export class MyComponent {}
 * ```
 */
export const NgtSelection = [NgtSelectionApi, NgtSelect] as const;
