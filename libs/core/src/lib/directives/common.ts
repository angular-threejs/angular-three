import {
	DestroyRef,
	Directive,
	effect,
	EmbeddedViewRef,
	inject,
	InjectionToken,
	Injector,
	Renderer2,
	Signal,
	TemplateRef,
	ViewContainerRef,
} from '@angular/core';
import { NGT_RENDERER_CONTEXT_FLAG } from '../renderer/constants';
import { isRendererNode, NgtRendererClassId } from '../renderer/state';
import { is } from '../utils/is';

export const NGT_COMMON_DIRECTIVE = new InjectionToken<NgtCommonDirective<unknown>>('NGT_COMMON_DIRECTIVE');

/** @internal Maps a structural/control-flow comment node to the reference anchor it was inserted before. */
export const commentInsertionAnchor = new WeakMap<object, object>();

const directiveCommentNodes = new WeakSet<object>();

/**
 * Abstract base class for Angular Three structural directives.
 *
 * This class provides common functionality for structural directives like `NgtArgs` and `NgtParent`,
 * including view management, value injection, and change detection.
 *
 * Subclasses must implement:
 * - `validate()`: Returns true if the directive has a valid value to inject
 * - `linkedValue`: A signal containing the current value
 * - `shouldSkipRender`: A signal indicating whether rendering should be skipped
 *
 * @typeParam TValue - The type of value this directive manages
 */
@Directive()
export abstract class NgtCommonDirective<TValue> {
	private vcr = inject(ViewContainerRef);
	private template = inject(TemplateRef);
	private renderer = inject(Renderer2) as Renderer2 & {
		[NGT_RENDERER_CONTEXT_FLAG]?: <T>(injector: Injector, callback: () => T) => T;
	};
	protected injector = inject(Injector);

	protected injected = false;
	protected injectedValue: TValue | null = null;
	private view?: EmbeddedViewRef<unknown>;
	private hostRootNodes: Set<unknown> | null = null;
	private claimedHostDirective: NgtCommonDirective<unknown> | null = null;
	private rejectedHostDirective: NgtCommonDirective<unknown> | null = null;
	private claimedBy: NgtCommonDirective<unknown> | null = null;
	private claimedChain: object[] = [];
	private rejectedSlots = new WeakSet<object>();
	private released = false;

	protected get commentNode() {
		return this.vcr.element.nativeElement;
	}

	abstract validate(): boolean;
	protected abstract linkedValue: Signal<TValue | null>;
	protected abstract shouldSkipRender: Signal<boolean>;

	protected constructor() {
		const commentNode = this.commentNode;
		if (commentNode && typeof commentNode === 'object') {
			directiveCommentNodes.add(commentNode);
		}

		const hostDirective = inject(NGT_COMMON_DIRECTIVE, { optional: true, skipSelf: true });
		if (hostDirective && hostDirective.constructor !== this.constructor) {
			if (hostDirective.claimHost(this)) {
				this.claimedHostDirective = hostDirective;
			} else {
				this.rejectedHostDirective = hostDirective;
			}
		}

		effect(() => {
			const value = this.linkedValue();
			if (this.shouldSkipRender()) {
				if (this.rejectedHostDirective) {
					this.rejectedHostDirective.recordRejectedSlot(this);
					this.rejectedHostDirective = null;
				}
				// clear claim before destroying the view so outgoing child releaseHostClaim no-ops
				this.claimedBy = null;
				this.claimedChain = [];
				this.clearRejectedSlots();
				this.released = false;
				this.view?.destroy();
				this.view = undefined;
				this.hostRootNodes = null;
				this.injected = false;
				this.injectedValue = value;
				return;
			}

			if (is.equ(value, this.injectedValue)) {
				// we have the same value as before, no need to update
				return;
			}

			this.injectedValue = value;
			this.createView();
		});

		inject(DestroyRef).onDestroy(() => {
			this.claimedBy = null;
			this.claimedChain = [];
			this.clearRejectedSlots();
			this.released = false;
			this.view?.destroy();
			this.view = undefined;
			this.hostRootNodes = null;
			this.claimedHostDirective?.releaseHostClaim(this);
			this.claimedHostDirective = null;
			this.rejectedHostDirective = null;
		});
	}

	get value() {
		if (this.validate()) {
			this.injected = true;
			return this.injectedValue;
		}
		return null;
	}

	/** @internal */
	claimHost(consumer: NgtCommonDirective<unknown>): boolean {
		if (this.claimedBy || (!this.released && !this.validate())) return false;
		if (this.hasInterveningParent(consumer)) return false;
		this.claimedBy = consumer;
		this.released = false;
		this.injected = true;
		return true;
	}

	/** @internal */
	recordRejectedSlot(consumer: NgtCommonDirective<unknown>): void {
		if (!this.claimedBy || this.hasInterveningParent(consumer)) return;
		const chain = this.resolveConsumerAnchorChain(consumer);
		if (chain.some((anchor) => this.rejectedSlots.has(anchor))) return;
		if (this.claimedChain.length === 0) {
			this.claimedChain = this.resolveConsumerAnchorChain(this.claimedBy);
		}
		const claimedSet = new Set<object>(this.claimedChain);
		const divergingAnchor = chain.find((anchor) => !claimedSet.has(anchor));
		if (divergingAnchor) {
			this.rejectedSlots.add(divergingAnchor);
		}
	}

	/** @internal */
	resetInjection(consumer: NgtCommonDirective<unknown>): void {
		if (this.claimedBy !== consumer) return;

		const hostParent = this.getStructuralParent(this.commentNode);
		const consumerParent = this.getStructuralParent(consumer.commentNode);
		if (hostParent != null && consumerParent != null && consumerParent !== hostParent) {
			this.revokeMistakenClaim(consumer);
			return;
		}

		const chain = this.resolveConsumerAnchorChain(consumer);
		if (chain.some((anchor) => this.rejectedSlots.has(anchor))) {
			this.revokeMistakenClaim(consumer);
			return;
		}

		this.claimedChain = chain;
		this.injected = false;
	}

	/** @internal */
	sealInjection(consumer: NgtCommonDirective<unknown>): void {
		if (this.claimedBy === consumer) {
			this.injected = true;
		}
	}

	/** @internal */
	releaseHostClaim(consumer: NgtCommonDirective<unknown>): void {
		if (this.claimedBy !== consumer) return;
		this.claimedBy = null;
		this.claimedChain = [];
		this.injected = true;
		this.released = !this.shouldSkipRender() && this.injectedValue != null;
	}

	/** @internal Retire a primitive-only mount without destroying other template roots. */
	destroySingleRootView(root: unknown) {
		const view = this.view;
		if (!view || view.destroyed) return;
		const roots = view.rootNodes;
		if (roots.length !== 1 || roots[0] !== root) return;
		this.claimedBy = null;
		this.claimedChain = [];
		this.clearRejectedSlots();
		this.released = false;
		this.view = undefined;
		this.hostRootNodes = null;
		view.destroy();
	}

	protected beforeCreateView() {
		this.claimedHostDirective?.resetInjection(this);
		if (this.rejectedHostDirective) {
			this.rejectedHostDirective.recordRejectedSlot(this);
			this.rejectedHostDirective = null;
		}
	}

	protected afterCreateView() {
		this.claimedHostDirective?.sealInjection(this);
	}

	private getStructuralParent(node: unknown): unknown {
		if (isRendererNode(node)) {
			return node.__ngt_renderer__[NgtRendererClassId.parent];
		}
		return (node as Node | null)?.parentNode ?? undefined;
	}

	private hasInterveningParent(consumer: NgtCommonDirective<unknown>): boolean {
		const consumerParent = this.getStructuralParent(consumer.commentNode);
		if (!consumerParent) return false;
		const hostParent = this.getStructuralParent(this.commentNode);
		return hostParent != null && consumerParent !== hostParent;
	}

	private clearRejectedSlots() {
		this.rejectedSlots = new WeakSet<object>();
	}

	private scanFallbackSlot(commentNode: object): object | null {
		const parent = this.getStructuralParent(this.commentNode);
		const siblings: unknown[] | null = isRendererNode(parent)
			? parent.__ngt_renderer__[NgtRendererClassId.children]
			: parent && typeof (parent as Node).childNodes === 'object'
				? Array.from((parent as Node).childNodes)
				: null;
		if (!siblings) return null;

		const startIndex = siblings.indexOf(commentNode);
		if (startIndex < 0) return null;
		const hostIndex = siblings.indexOf(this.commentNode);
		const endIndex = hostIndex >= startIndex ? hostIndex : siblings.length;
		for (let i = startIndex + 1; i < endIndex; i++) {
			const candidate = siblings[i];
			if (!candidate || typeof candidate !== 'object' || directiveCommentNodes.has(candidate)) continue;
			const isComment = isRendererNode(candidate)
				? candidate.__ngt_renderer__[NgtRendererClassId.type] === 'comment'
				: (candidate as Node).nodeType === 8;
			if (isComment) return candidate;
		}
		return null;
	}

	private resolveConsumerAnchorChain(consumer: NgtCommonDirective<unknown>): object[] {
		const commentNode = consumer.commentNode;
		if (!commentNode || typeof commentNode !== 'object') return [];
		if (this.hostRootNodes?.has(commentNode)) return [commentNode];

		const chain: object[] = [];
		const seen = new Set<object>();
		let current: object | undefined = commentInsertionAnchor.get(commentNode);
		while (current && current !== this.commentNode && !seen.has(current)) {
			seen.add(current);
			if (!directiveCommentNodes.has(current)) {
				chain.push(current);
			}
			if (this.hostRootNodes?.has(current)) break;
			current = commentInsertionAnchor.get(current);
		}
		if (chain.length > 0) {
			chain.reverse();
			return chain;
		}

		const fallback = this.scanFallbackSlot(commentNode);
		return fallback ? [fallback] : [];
	}

	private revokeMistakenClaim(consumer: NgtCommonDirective<unknown>): void {
		if (this.claimedBy !== consumer) return;
		this.claimedBy = null;
		consumer.claimedHostDirective = null;
		this.injected = true;
		this.released = !this.shouldSkipRender() && this.injectedValue != null;
	}

	private createView() {
		this.claimedBy = null;
		this.claimedChain = [];
		this.clearRejectedSlots();
		this.released = false;
		this.hostRootNodes = null;
		if (this.view && !this.view.destroyed) this.view.destroy();
		this.injected = false;

		this.beforeCreateView();

		const createView = () => {
			const view = this.vcr.createEmbeddedView(this.template);
			this.view = view;
			this.hostRootNodes = new Set<unknown>(view.rootNodes);
			view.detectChanges();
			return view;
		};
		try {
			const view = this.renderer[NGT_RENDERER_CONTEXT_FLAG]
				? this.renderer[NGT_RENDERER_CONTEXT_FLAG](this.injector, createView)
				: createView();
			if (!view.destroyed) this.view = view;
		} finally {
			this.afterCreateView();
		}
	}
}
