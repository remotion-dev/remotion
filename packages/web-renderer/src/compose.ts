import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import {getElementsNeedingIsolation} from './drawing/isolation';
import {withScaffoldVisible} from './drawing/with-scaffold-visible';
import type {InternalState} from './internal-state';
import {createTreeWalkerCleanupAfterChildren} from './tree-walker-cleanup-after-children';
import {walkOverNode} from './walk-over-node';
import {createPaintOrderTraversal} from './walk-tree';

const getFilterFunction = (node: Node) => {
	if (!(node instanceof Element)) {
		// Must be a text node!
		return NodeFilter.FILTER_ACCEPT;
	}

	// SVG does have children, but we process SVG elements in its
	// entirety
	if (node.parentElement instanceof SVGSVGElement) {
		return NodeFilter.FILTER_REJECT;
	}

	// Canvas children are fallback/layout content. The canvas bitmap already
	// contains their rendered output, including any <HtmlInCanvas> effects.
	if (node.parentElement instanceof HTMLCanvasElement) {
		return NodeFilter.FILTER_REJECT;
	}

	const computedStyle = getComputedStyle(node);

	if (computedStyle.display === 'none') {
		return NodeFilter.FILTER_REJECT;
	}

	return NodeFilter.FILTER_ACCEPT;
};

export const compose = async ({
	element,
	context,
	logLevel,
	parentRect,
	internalState,
	onlyBackgroundClipText,
	scale,
	waitForPageResponsiveness,
	onlyRoot,
}: {
	element: HTMLElement | SVGElement;
	context: OffscreenCanvasRenderingContext2D;
	logLevel: LogLevel;
	parentRect: DOMRect;
	internalState: InternalState;
	onlyBackgroundClipText: boolean;
	scale: number;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	onlyRoot: boolean;
}) => {
	const treeWalker = document.createTreeWalker(
		element,
		onlyBackgroundClipText
			? NodeFilter.SHOW_TEXT
			: NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
		getFilterFunction,
	);
	const transformStyleCache: TransformStyleCache = new WeakMap();
	// Read authored visibility once per frame during the isolation walk.
	// Restore the scaffold before any asynchronous drawing. Nested layers
	// reuse the same snapshot, including visibility inherited outside them.
	const inspect = (visibility: WeakMap<Element, boolean> | null) =>
		getElementsNeedingIsolation({
			rootElement: element,
			acceptNode: getFilterFunction,
			visibility,
		});
	const isolatedElements = onlyBackgroundClipText
		? new WeakSet<Element>()
		: element.hasAttribute('data-remotion-scaffold')
			? withScaffoldVisible(element, () => inspect(internalState.visibility))
			: inspect(null);
	if (onlyRoot) {
		await walkOverNode({
			node: element,
			context,
			logLevel,
			parentRect,
			internalState,
			rootElement: element,
			onlyBackgroundClipText,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		});
		return;
	}

	const {nextNode, skipChildren, takeEnteredPlane} = createPaintOrderTraversal({
		treeWalker,
		rootElement: element,
		acceptNode: getFilterFunction,
		onlyBackgroundClipText,
		transformStyleCache,
		isolatedElements,
	});

	// Skip to the first text node
	if (onlyBackgroundClipText) {
		treeWalker.nextNode();
		if (!treeWalker.currentNode) {
			return;
		}
	}

	using treeWalkerClean = createTreeWalkerCleanupAfterChildren(treeWalker);
	const {checkCleanUpAtBeginningOfIteration, cleanUpWithin, addCleanup} =
		treeWalkerClean;

	while (true) {
		const plane = takeEnteredPlane();
		if (plane) cleanUpWithin(plane.root);
		checkCleanUpAtBeginningOfIteration();
		if (plane && plane.clip.length > 0) {
			const transform = context.getTransform();
			context.save();
			context.resetTransform();
			for (const {from, to, inside} of plane.clip) {
				const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
				const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
				const side =
					(inside[0] - from[0]) * -along[1] + (inside[1] - from[1]) * along[0] >
					0
						? 1
						: -1;
				const across = [-along[1] * side, along[0] * side];
				const seamOverlap = 0.5;
				const x = (from[0] - parentRect.x) * scale - across[0] * seamOverlap;
				const y = (from[1] - parentRect.y) * scale - across[1] * seamOverlap;
				const far = 1e5;
				context.beginPath();
				context.moveTo(x - along[0] * far, y - along[1] * far);
				context.lineTo(x + along[0] * far, y + along[1] * far);
				context.lineTo(
					x + (along[0] + across[0]) * far,
					y + (along[1] + across[1]) * far,
				);
				context.lineTo(
					x + (across[0] - along[0]) * far,
					y + (across[1] - along[1]) * far,
				);
				context.clip();
			}

			context.setTransform(transform);
			addCleanup(treeWalker.currentNode, () => context.restore());
		}

		const val = await walkOverNode({
			node: treeWalker.currentNode,
			context,
			logLevel,
			parentRect,
			internalState,
			rootElement: element,
			onlyBackgroundClipText,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		});
		if (val.type === 'skip-children') {
			if (!skipChildren()) {
				break;
			}
		} else {
			if (val.cleanupAfterChildren) {
				addCleanup(treeWalker.currentNode, val.cleanupAfterChildren);
			}

			if (!nextNode()) {
				break;
			}
		}

		if (waitForPageResponsiveness !== null) {
			await waitForPageResponsiveness();
		}
	}
};
