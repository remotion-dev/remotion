import type {LogLevel} from 'remotion';
import {HtmlInCanvas, Internals} from 'remotion';
import {compose} from './compose';
import {splitAtTopLevel} from './drawing/background-image-rect';
import {
	canApplyCssTransforms,
	is2dMatrix,
} from './drawing/calculate-transforms';
import {parseBoxShadow} from './drawing/draw-box-shadow';
import {parseOutlineOffset, parseOutlineWidth} from './drawing/draw-outline';
import {makeDOMMatrix} from './drawing/make-dom-matrix';
import {containsUrlMaskImage} from './drawing/mask-image';
import {isHiddenInComposition} from './drawing/process-node';
import type {HtmlInCanvasContext} from './html-in-canvas';
import {
	containsLayoutSubtreeCanvas,
	drawWithHtmlInCanvas,
} from './html-in-canvas';
import type {InternalState} from './internal-state';

export type HtmlInCanvasLayerOutcome =
	| {native: true}
	| {native: false; reason: string; shouldWarn: boolean; paintTimedOut?: true};

const hasNode3dTransform = (
	node: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
) => {
	if (!canApplyCssTransforms({element: node, computedStyle: style})) {
		return false;
	}

	if (
		style.transform &&
		style.transform !== 'none' &&
		!is2dMatrix(makeDOMMatrix(style.transform))
	) {
		return true;
	}

	if (
		style.rotate &&
		style.rotate !== 'none' &&
		!is2dMatrix(makeDOMMatrix(`rotate(${style.rotate})`))
	) {
		return true;
	}

	if (style.translate && style.translate !== 'none') {
		const translateParts = splitAtTopLevel(style.translate.trim(), ' ').filter(
			Boolean,
		);
		if (
			translateParts.length === 3 &&
			(parseFloat(translateParts[2]) || 0) !== 0
		) {
			return true;
		}
	}

	if (
		style.scale &&
		style.scale !== 'none' &&
		!is2dMatrix(makeDOMMatrix(`scale(${style.scale})`))
	) {
		return true;
	}

	return false;
};

const nonRenderedSvgTags = new Set([
	'clipPath',
	'defs',
	'desc',
	'marker',
	'mask',
	'metadata',
	'pattern',
	'script',
	'style',
	'symbol',
	'title',
]);

const contains3dTransform = (element: HTMLElement) => {
	const styles = new WeakMap<Element, CSSStyleDeclaration>();
	const readStyle = (node: Element) => {
		const cached = styles.get(node);
		if (cached) {
			return cached;
		}

		const computed = getComputedStyle(node);
		styles.set(node, computed);
		return computed;
	};

	const isSuppressedBox = (style: CSSStyleDeclaration) =>
		style.display === 'none' ||
		(style.display !== 'contents' && parseFloat(style.opacity) === 0);

	if (isSuppressedBox(readStyle(element))) {
		return false;
	}

	const inheritsHiddenScaffold =
		element.parentElement !== null &&
		readStyle(element.parentElement).visibility !== 'visible';
	const isTargetVisible = (target: HTMLElement | SVGElement) => {
		const targetStyle = readStyle(target);
		return inheritsHiddenScaffold
			? !isHiddenInComposition(target, element, targetStyle)
			: targetStyle.visibility === 'visible';
	};

	const isSkippedSubtreeParent = (node: Element) => {
		if (
			node instanceof HTMLCanvasElement ||
			node instanceof HTMLVideoElement ||
			node instanceof HTMLAudioElement ||
			node instanceof HTMLIFrameElement ||
			node instanceof HTMLEmbedElement
		) {
			return true;
		}

		const style = readStyle(node);
		return style.display !== 'contents' && style.contentVisibility === 'hidden';
	};

	const isHiddenInClosedDetails = (candidate: Element) => {
		const parent = candidate.parentElement;
		if (!(parent instanceof HTMLDetailsElement) || parent.open) {
			return false;
		}

		return (
			candidate.tagName.toLowerCase() !== 'summary' ||
			parent.querySelector(':scope > summary') !== candidate
		);
	};

	let textRange: Range | null = null;
	const hasRenderedDirectText = (node: Element) => {
		for (const child of node.childNodes) {
			if (!(child instanceof Text) || child.data.length === 0) {
				continue;
			}

			textRange ??= document.createRange();
			textRange.selectNodeContents(child);
			for (const rect of textRange.getClientRects()) {
				if (rect.width > 0 && rect.height > 0) {
					return true;
				}
			}
		}

		return false;
	};

	const clipsDescendantsToZero = (
		rects: DOMRectList,
		style: CSSStyleDeclaration,
	) => {
		let maxWidth = 0;
		let maxHeight = 0;
		for (const rect of rects) {
			maxWidth = Math.max(maxWidth, rect.width);
			maxHeight = Math.max(maxHeight, rect.height);
		}

		return (
			(maxWidth <= 0 && style.overflowX !== 'visible') ||
			(maxHeight <= 0 && style.overflowY !== 'visible')
		);
	};

	const hasOwnPaintedContent = (
		node: HTMLElement | SVGElement,
		style: CSSStyleDeclaration,
	) => {
		if (style.display === 'contents') {
			return hasRenderedDirectText(node);
		}

		const rects = node.getClientRects();
		if (rects.length === 0) {
			return false;
		}

		let maxWidth = 0;
		let maxHeight = 0;
		for (const rect of rects) {
			if (rect.width > 0 && rect.height > 0) {
				return true;
			}

			maxWidth = Math.max(maxWidth, rect.width);
			maxHeight = Math.max(maxHeight, rect.height);
		}

		const outlineWidth = parseOutlineWidth(style.outlineWidth);
		const outlineOutset =
			outlineWidth + parseOutlineOffset(style.outlineOffset);
		if (
			outlineWidth > 0 &&
			style.outlineStyle !== 'none' &&
			style.outlineStyle !== 'hidden' &&
			maxWidth + outlineOutset * 2 > 0 &&
			maxHeight + outlineOutset * 2 > 0
		) {
			return true;
		}

		if (
			parseBoxShadow(style.boxShadow).some(
				(shadow) =>
					!shadow.inset &&
					maxWidth + shadow.spreadRadius * 2 > 0 &&
					maxHeight + shadow.spreadRadius * 2 > 0,
			)
		) {
			return true;
		}

		if (
			node instanceof SVGElement &&
			!(node instanceof SVGSVGElement) &&
			style.stroke !== 'none' &&
			(parseFloat(style.strokeWidth) || 0) > 0 &&
			(maxWidth > 0 || maxHeight > 0)
		) {
			return true;
		}

		return !clipsDescendantsToZero(rects, style) && hasRenderedDirectText(node);
	};

	const hasVisibleRenderedSubtree = (root: HTMLElement | SVGElement) => {
		const rootStyle = readStyle(root);
		const rootRects = root.getClientRects();
		if (rootRects.length === 0) {
			return false;
		}

		if (isTargetVisible(root) && hasOwnPaintedContent(root, rootStyle)) {
			return true;
		}

		if (
			isSkippedSubtreeParent(root) ||
			clipsDescendantsToZero(rootRects, rootStyle)
		) {
			return false;
		}

		const subtreeWalker = document.createTreeWalker(
			root,
			NodeFilter.SHOW_ELEMENT,
			(candidate) => {
				if (!(candidate instanceof Element)) {
					return NodeFilter.FILTER_REJECT;
				}

				if (
					(candidate.parentElement !== null &&
						isSkippedSubtreeParent(candidate.parentElement)) ||
					isHiddenInClosedDetails(candidate) ||
					(candidate instanceof SVGElement &&
						nonRenderedSvgTags.has(candidate.tagName))
				) {
					return NodeFilter.FILTER_REJECT;
				}

				if (isSuppressedBox(readStyle(candidate))) {
					return NodeFilter.FILTER_REJECT;
				}

				return NodeFilter.FILTER_ACCEPT;
			},
		);

		while (subtreeWalker.nextNode()) {
			const descendant = subtreeWalker.currentNode;
			if (
				(descendant instanceof HTMLElement ||
					descendant instanceof SVGElement) &&
				isTargetVisible(descendant) &&
				hasOwnPaintedContent(descendant, readStyle(descendant))
			) {
				return true;
			}
		}

		return false;
	};

	const checkCandidate = (node: Node) =>
		(node instanceof HTMLElement || node instanceof SVGElement) &&
		hasNode3dTransform(node, readStyle(node)) &&
		hasVisibleRenderedSubtree(node);

	if (checkCandidate(element)) {
		return true;
	}

	const treeWalker = document.createTreeWalker(
		element,
		NodeFilter.SHOW_ELEMENT,
		(candidate) => {
			if (!(candidate instanceof Element)) {
				return NodeFilter.FILTER_REJECT;
			}

			if (
				candidate.parentElement instanceof SVGSVGElement ||
				(candidate.parentElement !== null &&
					isSkippedSubtreeParent(candidate.parentElement)) ||
				isHiddenInClosedDetails(candidate)
			) {
				return NodeFilter.FILTER_REJECT;
			}

			if (isSuppressedBox(readStyle(candidate))) {
				return NodeFilter.FILTER_REJECT;
			}

			return NodeFilter.FILTER_ACCEPT;
		},
	);

	while (treeWalker.nextNode()) {
		if (checkCandidate(treeWalker.currentNode)) {
			return true;
		}
	}

	return false;
};

export const createLayer = async ({
	element,
	scale,
	logLevel,
	internalState,
	onlyBackgroundClipText,
	cutout,
	transparent,
	htmlInCanvasContext,
	onHtmlInCanvasLayerOutcome,
	waitForPageResponsiveness,
	onlyRoot,
}: {
	element: HTMLElement | SVGElement;
	scale: number;
	logLevel: LogLevel;
	internalState: InternalState;
	onlyBackgroundClipText: boolean;
	cutout: DOMRect;
	transparent: boolean;
	htmlInCanvasContext?: HtmlInCanvasContext | null;
	onHtmlInCanvasLayerOutcome?: (outcome: HtmlInCanvasLayerOutcome) => void;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	onlyRoot: boolean;
}) => {
	const scaledWidth = Math.ceil(cutout.width * scale);
	const scaledHeight = Math.ceil(cutout.height * scale);

	if (
		!onlyBackgroundClipText &&
		element instanceof HTMLElement &&
		htmlInCanvasContext &&
		!htmlInCanvasContext.paintTimedOut &&
		onHtmlInCanvasLayerOutcome
	) {
		if (containsUrlMaskImage(element)) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'URL masks are loaded by the built-in DOM composer to guarantee deterministic rendering.',
				shouldWarn: false,
			});
		} else if (contains3dTransform(element)) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'The composition contains a CSS 3D transform. The built-in DOM composer is used to preserve perspective and plane depth.',
				shouldWarn: false,
			});
		} else if (
			containsLayoutSubtreeCanvas(element) &&
			!HtmlInCanvas.isNestingSupported()
		) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'The composition contains an <HtmlInCanvas> element. Nested HTML-in-canvas capture requires Chrome 157 or newer, so the built-in DOM composer is used.',
				shouldWarn: false,
			});
		} else {
			try {
				const offCtx = await drawWithHtmlInCanvas({
					htmlInCanvasContext,
					element,
					scaledWidth,
					scaledHeight,
					signal: internalState.rasterImageLoaderState.signal,
					transparent,
					timeoutInMilliseconds:
						internalState.rasterImageLoaderState.timeoutInMilliseconds,
				});
				onHtmlInCanvasLayerOutcome({native: true});
				return offCtx;
			} catch (err) {
				if (internalState.rasterImageLoaderState.signal?.aborted) {
					throw err;
				}

				const detail = err instanceof Error ? err.message : JSON.stringify(err);
				onHtmlInCanvasLayerOutcome({
					native: false,
					reason: `drawElementImage failed (${detail}); falling back to the built-in DOM composer.`,
					shouldWarn: true,
					...(htmlInCanvasContext.paintTimedOut ? {paintTimedOut: true} : {}),
				});
				Internals.Log.verbose(
					{logLevel, tag: '@remotion/web-renderer'},
					'HTML-in-canvas capture failed, falling back to software compose',
					err,
				);
			}
		}
	}

	const canvas = new OffscreenCanvas(scaledWidth, scaledHeight);
	const context = canvas.getContext('2d', {alpha: transparent});

	if (!context) {
		throw new Error('Could not get context');
	}

	// WebKit may retain alpha despite the context option. Initialize the opaque
	// backdrop explicitly; intermediate layers explicitly retain alpha.
	if (!transparent) {
		context.fillRect(0, 0, scaledWidth, scaledHeight);
	}

	await compose({
		element,
		context,
		logLevel,
		parentRect: cutout,
		internalState,
		onlyBackgroundClipText,
		scale,
		waitForPageResponsiveness,
		onlyRoot,
	});

	return context;
};
