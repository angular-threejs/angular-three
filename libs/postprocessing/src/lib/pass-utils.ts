import { Renderer2 } from '@angular/core';
import { Effect, EffectAttribute, EffectPass, Pass } from 'postprocessing';
import * as THREE from 'three';

/**
 * Strategy for merging contiguous effects into {@link EffectPass} instances.
 *
 * - `'auto'` (default): merges contiguous effects into one pass with at most one convolution
 *   effect and never mixing a convolution effect with an effect whose shader uses `mainUv`.
 * - `'all'`: merges all contiguous effects into a single pass unconditionally
 *   (incompatible combinations may throw in `postprocessing`).
 * - `'none'`: creates a dedicated {@link EffectPass} for each effect.
 */
export type NgtpEffectComposerMergeMode = 'auto' | 'all' | 'none';

export interface PassEntry {
	pass: Pass;
	owned: boolean;
	groupSlot?: EffectGroupSlot;
}

/**
 * Internal {@link EffectPass} subclass created by the composer and effect groups.
 * Detaches effect change listeners before disposing the pass so child {@link Effect}
 * instances are never disposed when a pass is rebuilt or removed.
 */
export class GeneratedEffectPass extends EffectPass {
	private disposed = false;

	override dispose(): void {
		if (this.disposed) return;
		this.disposed = true;
		this.setEffects([]);
		super.dispose();
	}
}

/**
 * Internal marker mounted by {@link NgtpEffectGroup} via `<ngt-primitive *args="[groupSlot]" />`
 * so the composer expands the group's passes in exact template position.
 */
export class EffectGroupSlot {
	passes: readonly Pass[] = [];
	needsRebuild = false;
	requestRebuild: (() => void) | null = null;
}

const composerRebuildNotifiers = new WeakMap<object, () => void>();

export function registerComposerRebuildNotifier(composer: object, notify: () => void): void {
	composerRebuildNotifiers.set(composer, notify);
}

export function notifyComposerPassesChanged(composer: object): void {
	const notify = composerRebuildNotifiers.get(composer);
	if (notify) {
		notify();
	} else {
		(composer as { requestRebuild?: () => void }).requestRebuild?.();
	}
}

export function isEffectGroupSlot(node: unknown): node is EffectGroupSlot {
	return node instanceof EffectGroupSlot;
}

export function isConvolution(effect: Effect): boolean {
	return (effect.getAttributes() & EffectAttribute.CONVOLUTION) === EffectAttribute.CONVOLUTION;
}

export function hasMainUv(effect: Effect): boolean {
	return /mainUv/.test(effect.getFragmentShader() ?? '');
}

export function partitionEffects(
	camera: THREE.Camera,
	children: readonly unknown[],
	mergeMode: NgtpEffectComposerMergeMode,
): PassEntry[] {
	const entries: PassEntry[] = [];
	let currentRun: Effect[] = [];
	let runHasConvolution = false;
	let runHasMainUv = false;

	const flush = () => {
		if (currentRun.length === 0) return;
		entries.push({ pass: new GeneratedEffectPass(camera, ...currentRun), owned: true });
		currentRun = [];
		runHasConvolution = false;
		runHasMainUv = false;
	};

	try {
		for (const child of children) {
			if (isEffectGroupSlot(child)) {
				flush();
				for (const pass of child.passes) {
					entries.push({ pass, owned: false, groupSlot: child });
				}
			} else if (child instanceof Pass) {
				flush();
				entries.push({ pass: child, owned: false });
			} else if (child instanceof Effect) {
				if (mergeMode === 'none') {
					flush();
					entries.push({ pass: new GeneratedEffectPass(camera, child), owned: true });
				} else if (mergeMode === 'all') {
					currentRun.push(child);
				} else {
					const conv = isConvolution(child);
					const mainUv = hasMainUv(child);
					if (
						currentRun.length > 0 &&
						((conv && (runHasConvolution || runHasMainUv)) || (mainUv && runHasConvolution))
					) {
						flush();
					}
					currentRun.push(child);
					runHasConvolution ||= conv;
					runHasMainUv ||= mainUv;
				}
			}
		}

		flush();
		return entries;
	} catch (err) {
		for (const entry of entries) {
			if (entry.owned) {
				entry.pass.dispose();
			}
		}
		throw err;
	}
}

interface SiblingChainInfo {
	tail: unknown;
	dist: number;
}

function buildAncestorPath(group: THREE.Group, node: unknown, renderer: Renderer2): unknown[] | null {
	const chain: unknown[] = [];
	const visited = new Set<unknown>();
	let cur: unknown = node;

	while (cur != null && !visited.has(cur)) {
		visited.add(cur);
		chain.push(cur);
		if (cur === group) {
			chain.reverse();
			return chain;
		}
		cur = renderer.parentNode(cur);
	}

	return null;
}

/**
 * Sorts `nodes` into exact Angular template order using only public
 * {@link Renderer2.parentNode} and {@link Renderer2.nextSibling}.
 */
export function orderedNodes(group: THREE.Group, nodes: readonly unknown[], renderer: Renderer2): unknown[] {
	if (nodes.length <= 1) return [...nodes];

	const items = nodes.map((node, index) => ({
		node,
		index,
		path: buildAncestorPath(group, node, renderer),
	}));

	const siblingInfo = new Map<unknown, SiblingChainInfo | null>();

	const getSiblingInfo = (start: unknown): SiblingChainInfo | null => {
		if (siblingInfo.has(start)) {
			return siblingInfo.get(start) ?? null;
		}

		const walk: unknown[] = [];
		const inWalk = new Set<unknown>();
		let cur: unknown = start;
		let tail: unknown = start;
		let baseDist = 0;

		while (cur != null) {
			if (siblingInfo.has(cur)) {
				const cached = siblingInfo.get(cur);
				if (!cached) {
					for (const n of walk) siblingInfo.set(n, null);
					return null;
				}
				tail = cached.tail;
				baseDist = cached.dist + 1;
				break;
			}
			if (inWalk.has(cur)) {
				for (const n of walk) siblingInfo.set(n, null);
				return null;
			}
			inWalk.add(cur);
			walk.push(cur);
			tail = cur;
			cur = renderer.nextSibling(cur);
		}

		for (let i = walk.length - 1; i >= 0; i--) {
			siblingInfo.set(walk[i], { tail, dist: baseDist + (walk.length - 1 - i) });
		}

		return siblingInfo.get(start) ?? null;
	};

	items.sort((a, b) => {
		if (!a.path && !b.path) return a.index - b.index;
		if (!a.path) return 1;
		if (!b.path) return -1;

		const minLen = Math.min(a.path.length, b.path.length);
		let diverge = 0;
		while (diverge < minLen && a.path[diverge] === b.path[diverge]) {
			diverge++;
		}

		if (diverge === minLen) {
			if (a.path.length === b.path.length) return a.index - b.index;
			return a.path.length - b.path.length;
		}

		const branchA = a.path[diverge];
		const branchB = b.path[diverge];
		const infoA = getSiblingInfo(branchA);
		const infoB = getSiblingInfo(branchB);

		if (infoA && infoB && infoA.tail === infoB.tail) {
			return infoB.dist - infoA.dist;
		}

		return a.index - b.index;
	});

	return items.map((item) => item.node);
}

export function areNodeListsEqual(a: readonly unknown[], b: readonly unknown[]): boolean {
	return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

export function areOptionsEqual<T extends Record<string, unknown>>(a: T, b: T): boolean {
	if (a === b) return true;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	for (const key of keys) {
		const va = a[key];
		const vb = b[key];
		if (Object.is(va, vb)) continue;
		if (Array.isArray(va) && Array.isArray(vb)) {
			if (va.length === vb.length && va.every((item, idx) => Object.is(item, vb[idx]))) continue;
		}
		return false;
	}
	return true;
}
