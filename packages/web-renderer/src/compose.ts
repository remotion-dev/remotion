import type {LogLevel} from 'remotion';
import {scalePixelLengths} from './drawing/background-image-rect';
import {parseBorderRadius} from './drawing/border-radius';
import {
	calculateTransforms,
	type TransformStyleCache,
} from './drawing/calculate-transforms';
import {drawProjectedGroup} from './drawing/draw-perspective-fill';
import {hasHardImageEdges} from './drawing/has-hard-image-edges';
import {getElementsNeedingIsolation} from './drawing/isolation';
import {setOverflow, type SplitOverflow} from './drawing/overflow';
import type {ClipLine} from './drawing/sort-planes';
import {setTransform} from './drawing/transform';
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

const clipPlane = (
	context: OffscreenCanvasRenderingContext2D,
	{from, to, inside}: ClipLine,
	parentRect: DOMRect,
	scale: number,
) => {
	const {width, height} = context.canvas;
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const x = (from[0] - parentRect.x) * scale;
	const y = (from[1] - parentRect.y) * scale;
	const tolerance = Math.hypot(dx, dy) * 1e-10;
	context.beginPath();
	if (Math.abs(dx) < tolerance) {
		const edge = Math.min(width, Math.max(0, snapSplit(x)));
		const outside = inside[0] > from[0] ? width : 0;
		context.rect(edge, 0, outside - edge, height);
	} else if (Math.abs(dy) < tolerance) {
		const edge = Math.min(height, Math.max(0, snapSplit(y)));
		const outside = inside[1] > from[1] ? height : 0;
		context.rect(0, edge, width, outside - edge);
	} else {
		// Canvas antialiases diagonal clips. Follow the boundary at pixel
		// centers so the two fragments never paint the same pixel.
		// Accelerated Chromium snaps the endpoints to its subpixel grid
		// before rasterizing. Snapping each row independently changes which
		// translucent face owns a pixel at shallow diagonal intersections.
		const snap = (v: number) => Math.round(v * 256) / 256;
		const x0 = snap(x);
		const y0 = snap(y);
		const deltaX = snap((to[0] - parentRect.x) * scale) - x0;
		const deltaY = snap((to[1] - parentRect.y) * scale) - y0;
		const useGrid = deltaY !== 0 && !hasHardImageEdges();
		const slope = dx / dy;
		const right = inside[0] - from[0] > (inside[1] - from[1]) * slope;
		const outside = right ? width : 0;
		context.moveTo(outside, 0);
		let previous = outside;
		for (let row = 0; row < height; row++) {
			const cut = useGrid
				? Math.ceil(x0 + ((row + 0.5 - y0) * deltaX) / deltaY - 0.5)
				: snapSplit(x + (row + 0.5 - y) * slope);
			const edge = Math.min(width, Math.max(0, cut));
			if (edge === previous) continue;
			context.lineTo(previous, row);
			context.lineTo(edge, row);
			previous = edge;
		}

		context.lineTo(previous, height);
		context.lineTo(outside, height);
	}

	context.clip();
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
	internalState.overflowSurfaces.set(context, {parentRect, scale});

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
		// A skipped subtree (for example display:none) never enters isolation.
		// Keep markers for nested layers, but never inherit a previous frame's paint.
		internalState.visibility.visibleInstances = new WeakSet<Element>();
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
			splitOverflow: null,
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

	const {nextNode, skipChildren, takeEnteredPlane, splitClips, restoreClips} =
		createPaintOrderTraversal({
			projectedOrigin:
				internalState.projectedOrigin?.root === element
					? internalState.projectedOrigin
					: null,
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

	// A negative layer can precede its wrapper's background. Measure the
	// plain clipping box without painting it or advancing the traversal.
	const measureClip = (splitOverflow: SplitOverflow) => {
		const {element: wrapper} = splitOverflow;
		using transforms = calculateTransforms({
			layoutTranslation: null,
			filterHandled: null,
			textMeasurement: null,
			element: wrapper,
			rootElement: element,
			transformStyleCache,
			isolated: false,
		});
		const {dimensions, totalMatrix, computedStyle} = transforms;
		const {width, height} = dimensions;
		const previous = context.getTransform();
		setTransform({ctx: context, transform: totalMatrix, parentRect, scale});
		try {
			return setOverflow({
				splitOverflow,
				fillClips: internalState.fillClips,
				overflowSurfaces: internalState.overflowSurfaces,
				overflowClips: internalState.overflowClips,
				ctx: context,
				rect: new DOMRect(
					dimensions.x - parentRect.x,
					dimensions.y - parentRect.y,
					width,
					height,
				),
				borderRadius: parseBorderRadius({
					borderRadius: scalePixelLengths(
						computedStyle.borderRadius,
						wrapper.currentCSSZoom ?? 1,
					),
					width,
					height,
				}),
				element: wrapper,
				computedStyle,
			});
		} finally {
			context.setTransform(previous);
		}
	};

	while (true) {
		const plane = takeEnteredPlane();
		if (plane) cleanUpWithin(plane.root);
		checkCleanUpAtBeginningOfIteration();
		if (plane && plane.clip.length > 0) {
			const transform = context.getTransform();
			context.save();
			context.resetTransform();
			for (const line of plane.clip) {
				clipPlane(context, line, parentRect, scale);
			}

			context.setTransform(transform);
			addCleanup(treeWalker.currentNode, () => context.restore());
		}

		restoreClips(treeWalker.currentNode, addCleanup, measureClip);
		if (internalState.overflowClips.size) {
			for (const clip of internalState.overflowClips) {
				const restore = clip(context, treeWalker.currentNode, 'subtree');
				if (restore) addCleanup(treeWalker.currentNode, restore);
			}
		}

		const val = await walkOverNode({
			splitOverflow: splitClips.get(treeWalker.currentNode) ?? null,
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
