import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import {drawProjectedGroup} from './drawing/draw-perspective-fill';
import {hasHardImageEdges} from './drawing/has-hard-image-edges';
import {getElementsNeedingIsolation} from './drawing/isolation';
import {withScaffoldVisible} from './drawing/with-scaffold-visible';
import type {VisibilitySnapshot} from './internal-state';
import type {InternalState} from './internal-state';
import {createTreeWalkerCleanupAfterChildren} from './tree-walker-cleanup-after-children';
import {walkOverNode} from './walk-over-node';
import {createPaintOrderTraversal} from './walk-tree';

// Straight splits use opposite tie rules for hard and blended edges.
const snapSplit = (coordinate: number) => {
	if (hasHardImageEdges()) return Math.round(coordinate);
	// Chrome's accelerated rasterizer snaps nearby edges to a 1/256px
	// grid. Only snap to a tie when it survives float32 projection roundoff.
	const center = Math.floor(coordinate) + 0.5;
	const roundoff = Math.abs(coordinate) * 2 ** -23;
	if (Math.abs(coordinate - center) + roundoff < 0.5 / 256) {
		return Math.floor(coordinate);
	}

	return Math.ceil(Math.fround(coordinate) - 0.5);
};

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
	const precedingFloats = new WeakMap<Element, boolean>();
	// Read authored visibility once per frame during the isolation walk.
	// Restore the scaffold before any asynchronous drawing. Nested layers
	// reuse the same snapshot, including visibility inherited outside them.
	const interleavedGroups = new WeakSet<Element>();
	const inspect = (visibility: VisibilitySnapshot | null) =>
		getElementsNeedingIsolation({
			interleavedGroups,
			rootElement: element,
			acceptNode: getFilterFunction,
			visibility,
		});
	let isolatedElements: WeakSet<Element>;
	if (onlyBackgroundClipText) {
		isolatedElements = new WeakSet<Element>();
	} else if (element.hasAttribute('data-remotion-scaffold')) {
		// A delayed transition can keep a visible child hidden during the
		// synchronous read. Cancel only transitions caused by our own toggle.
		const authored = new Set(element.getAnimations({subtree: true}));
		const cancelVisibilityTransitions = () => {
			for (const animation of element.getAnimations({subtree: true})) {
				if (
					animation instanceof CSSTransition &&
					animation.transitionProperty === 'visibility' &&
					!authored.has(animation)
				)
					animation.cancel();
			}
		};

		try {
			isolatedElements = withScaffoldVisible(element, () => {
				cancelVisibilityTransitions();
				return inspect(internalState.visibility);
			});
		} finally {
			cancelVisibilityTransitions();
		}
	} else {
		isolatedElements = inspect(null);
	}

	if (onlyRoot) {
		await walkOverNode({
			precedingFloats,
			node: element,
			splitAcrossPaint: false,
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
		interleavedGroups,
		visibility: internalState.visibility,
		treeWalker,
		parentRect,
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
				const splitX = (from[0] - parentRect.x) * scale;
				const splitY = (from[1] - parentRect.y) * scale;
				const x =
					Math.abs(along[0]) < 1e-10
						? snapSplit(splitX)
						: splitX - across[0] * 0.5;
				const y =
					Math.abs(along[1]) < 1e-10
						? snapSplit(splitY)
						: splitY - across[1] * 0.5;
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

		if (internalState.overflowClips.size) {
			for (const clip of internalState.overflowClips) {
				const restore = clip(context, treeWalker.currentNode, 'subtree');
				if (restore) addCleanup(treeWalker.currentNode, restore);
			}
		}

		const val = await walkOverNode({
			precedingFloats,
			node: treeWalker.currentNode,
			splitAcrossPaint: Boolean(
				plane?.paintedBackdrop && plane.clip.length > 0,
			),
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
		if (
			plane?.faces &&
			val.type === 'continue' &&
			!val.cleanupAfterChildren &&
			(await drawProjectedGroup({
				faces: plane.faces,
				context,
				parentRect,
				scale,
				projectedFill: internalState.projectedFill,
			}))
		) {
			if (!skipChildren(true)) break;
		} else if (
			val.type === 'skip-children' ||
			val.type === 'captured-subtree'
		) {
			if (!skipChildren(val.type === 'captured-subtree')) {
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
