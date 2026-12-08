import { ɵViewRef, ɵɵgetCurrentView } from '@angular/core';
import type { NgtRendererNode, NgtRendererState } from './state';

type DestroyNode = (node: NgtRendererNode) => void;
type ViewMounts = Map<NgtRendererState, () => void>;

const mountsByView = new WeakMap<NonNullable<ReturnType<typeof ɵɵgetCurrentView>>, ViewMounts>();
const viewByMount = new WeakMap<NgtRendererState, ViewMounts>();
const pendingHosts = new WeakMap<NgtRendererState, DestroyNode>();

export function deferRendererHostTracking(node: NgtRendererNode, destroy: DestroyNode) {
	pendingHosts.set(node.__ngt_renderer__, destroy);
}

export function trackPendingRendererHost(node: NgtRendererNode) {
	const state = node.__ngt_renderer__;
	const destroy = pendingHosts.get(state);
	if (destroy) {
		pendingHosts.delete(state);
		trackRendererViewNode(node, destroy);
	}
}

export function trackRendererViewNode(node: NgtRendererNode, destroy: DestroyNode) {
	// Renderer2.destroyNode can be called by a view that only receives a projection.
	// Capture the actual declaring view during creation, including embedded views.
	// Angular has no public renderer hook for this; quarantine the Ivy bridge here.
	const view = ɵɵgetCurrentView();
	if (!view) return;
	let mounts = mountsByView.get(view);
	if (!mounts) {
		const viewRef = new ɵViewRef(view as unknown as ConstructorParameters<typeof ɵViewRef>[0]);
		if (viewRef.destroyed) return;
		mounts = new Map();
		mountsByView.set(view, mounts);
		const viewMounts = mounts;
		viewRef.onDestroy(() => {
			mountsByView.delete(view);
			for (const destroyMount of viewMounts.values()) destroyMount();
		});
	}

	const state = node.__ngt_renderer__;
	viewByMount.set(state, mounts);
	mounts.set(state, () => {
		untrackRendererViewNode(state);
		// The same external Three object can be mounted with new renderer state.
		if (node.__ngt_renderer__ === state) destroy(node);
	});
}

export function isRendererViewNode(state: NgtRendererState) {
	return viewByMount.has(state);
}

export function untrackRendererViewNode(state: NgtRendererState) {
	viewByMount.get(state)?.delete(state);
	viewByMount.delete(state);
}
