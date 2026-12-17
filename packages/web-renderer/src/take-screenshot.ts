import type {LogLevel} from 'remotion';
import {HtmlInCanvas, Internals} from 'remotion';
import {compose} from './compose';
import {splitAtTopLevel} from './drawing/background-image-rect';
import {is2dMatrix} from './drawing/calculate-transforms';
import {getCapturePlan} from './drawing/capture-plan';
import {parseBoxShadow} from './drawing/draw-box-shadow';
import {parseOutlineOffset, parseOutlineWidth} from './drawing/draw-outline';
import {canApplyCssTransforms} from './drawing/has-transform';
import {makeDOMMatrix} from './drawing/make-dom-matrix';
import {needsSolidFillSurface, solidFillSurfaces} from './drawing/opacity';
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

const nonOverflowClippingDisplays = new Set([
	'inline',
	'contents',
	'none',
	'table-row',
	'table-row-group',
	'table-header-group',
	'table-footer-group',
	'table-column',
	'table-column-group',
	'ruby',
	'ruby-base',
	'ruby-text',
	'ruby-base-container',
	'ruby-text-container',
]);

const fixedContainingBlockWillChange = new Set([
	'transform',
	'translate',
	'rotate',
	'scale',
	'perspective',
	'filter',
	'backdrop-filter',
	'-webkit-backdrop-filter',
	'contain',
]);

const canApplyOverflowClip = (
	node: Element,
	style: CSSStyleDeclaration,
	overflowValue: string,
) => {
	if (overflowValue === 'visible') {
		return false;
	}

	if (node instanceof SVGElement) {
		return (
			node instanceof SVGSVGElement || node instanceof SVGForeignObjectElement
		);
	}

	if (nonOverflowClippingDisplays.has(style.display)) {
		return false;
	}

	if (
		(style.display === 'table' || style.display === 'inline-table') &&
		overflowValue !== 'clip'
	) {
		return false;
	}

	return true;
};

const establishesFixedContainingBlock = (
	node: Element,
	style: CSSStyleDeclaration,
) => {
	if (
		(node instanceof HTMLElement || node instanceof SVGElement) &&
		canApplyCssTransforms({element: node, computedStyle: style}) &&
		((style.transform && style.transform !== 'none') ||
			(style.translate && style.translate !== 'none') ||
			(style.rotate && style.rotate !== 'none') ||
			(style.scale && style.scale !== 'none') ||
			(style.perspective && style.perspective !== 'none'))
	) {
		return true;
	}

	if (
		(style.filter && style.filter !== 'none') ||
		(style.backdropFilter && style.backdropFilter !== 'none') ||
		/\b(?:paint|layout|strict|content)\b/.test(style.contain) ||
		/\bsize\b/.test(style.containerType)
	) {
		return true;
	}

	if (style.willChange && style.willChange !== 'auto') {
		for (const token of style.willChange.split(',')) {
			if (fixedContainingBlockWillChange.has(token.trim().toLowerCase())) {
				return true;
			}
		}
	}

	return false;
};

const parseOverflowClipAxis = (
	style: CSSStyleDeclaration,
	axis: 'x' | 'y',
	overflowValue: string,
) => {
	let margin = 0;
	let box: 'padding-box' | 'content-box' | 'border-box' = 'padding-box';
	if (overflowValue === 'clip' && style.overflowClipMargin) {
		for (const token of style.overflowClipMargin.trim().split(/\s+/)) {
			if (
				token === 'content-box' ||
				token === 'padding-box' ||
				token === 'border-box'
			) {
				box = token;
			} else if (token.endsWith('px')) {
				margin = Math.max(0, parseFloat(token) || 0);
			}
		}
	}

	const rawSize = axis === 'x' ? style.width : style.height;
	const padStart =
		parseFloat(axis === 'x' ? style.paddingLeft : style.paddingTop) || 0;
	const padEnd =
		parseFloat(axis === 'x' ? style.paddingRight : style.paddingBottom) || 0;
	const borderStart =
		parseFloat(axis === 'x' ? style.borderLeftWidth : style.borderTopWidth) ||
		0;
	const borderEnd =
		parseFloat(
			axis === 'x' ? style.borderRightWidth : style.borderBottomWidth,
		) || 0;

	if (!rawSize.endsWith('px')) {
		return {
			localExtent: null,
			borderBoxSize: null,
			insetStart: 0,
			insetEnd: 0,
			margin,
		};
	}

	const size = parseFloat(rawSize) || 0;
	const pad = padStart + padEnd;
	const border = borderStart + borderEnd;
	const contentSize =
		style.boxSizing === 'border-box' ? size - pad - border : size;
	const borderBoxSize = contentSize + pad + border;
	const baseExtent =
		box === 'content-box'
			? contentSize
			: box === 'border-box'
				? borderBoxSize
				: contentSize + pad;
	const insetStart =
		box === 'border-box'
			? 0
			: box === 'content-box'
				? borderStart + padStart
				: borderStart;
	const insetEnd =
		box === 'border-box'
			? 0
			: box === 'content-box'
				? borderEnd + padEnd
				: borderEnd;

	return {
		localExtent: baseExtent + margin * 2,
		borderBoxSize,
		insetStart,
		insetEnd,
		margin,
	};
};

const isZeroAreaClipOrClipPath = (style: CSSStyleDeclaration) => {
	if (
		(style.position === 'absolute' || style.position === 'fixed') &&
		style.clip &&
		style.clip.startsWith('rect(')
	) {
		const rectMatch =
			/^rect\(([^,]+),\s*([^,]+),\s*([^,]+),\s*([^)]+)\)$/i.exec(
				style.clip.trim(),
			);
		if (rectMatch) {
			const top =
				rectMatch[1].trim() === 'auto' ? 0 : parseFloat(rectMatch[1]) || 0;
			const left =
				rectMatch[4].trim() === 'auto' ? 0 : parseFloat(rectMatch[4]) || 0;
			if (
				(rectMatch[2].trim() !== 'auto' &&
					(parseFloat(rectMatch[2]) || 0) <= left) ||
				(rectMatch[3].trim() !== 'auto' &&
					(parseFloat(rectMatch[3]) || 0) <= top)
			) {
				return true;
			}
		}
	}

	const {clipPath} = style;
	if (!clipPath || clipPath === 'none') {
		return false;
	}

	if (
		/^circle\(\s*0(?:px|%)?(?=[\s)])/i.test(clipPath) ||
		/^ellipse\(\s*(?:0(?:px|%)?(?=[\s)])|\S+\s+0(?:px|%)?(?=[\s)]))/i.test(
			clipPath,
		)
	) {
		return true;
	}

	if (clipPath.startsWith('inset(') && clipPath.endsWith(')')) {
		const insetPart = clipPath
			.slice(6, -1)
			.split(/\bround\b/i)[0]
			.trim();
		const tokens = insetPart ? insetPart.split(/\s+/) : [];
		if (tokens.length >= 1 && tokens.length <= 4) {
			const top = tokens[0];
			const right = tokens[1] ?? top;
			const bottom = tokens[2] ?? top;
			const left = tokens[3] ?? right;
			if (
				(left.endsWith('%') &&
					right.endsWith('%') &&
					parseFloat(left) + parseFloat(right) >= 100) ||
				(top.endsWith('%') &&
					bottom.endsWith('%') &&
					parseFloat(top) + parseFloat(bottom) >= 100)
			) {
				return true;
			}
		}
	}

	return false;
};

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
	const extendWithDirectTextBounds = (
		node: Element,
		bounds: {left: number; top: number; right: number; bottom: number} | null,
	) => {
		let next = bounds;
		for (const child of node.childNodes) {
			if (!(child instanceof Text) || child.data.length === 0) {
				continue;
			}

			textRange ??= document.createRange();
			textRange.selectNodeContents(child);
			for (const rect of textRange.getClientRects()) {
				if (rect.width <= 0 || rect.height <= 0) {
					continue;
				}

				next = next
					? {
							left: Math.min(next.left, rect.left),
							top: Math.min(next.top, rect.top),
							right: Math.max(next.right, rect.right),
							bottom: Math.max(next.bottom, rect.bottom),
						}
					: {
							left: rect.left,
							top: rect.top,
							right: rect.right,
							bottom: rect.bottom,
						};
			}
		}

		return next;
	};

	const getOwnPaintedBounds = (
		node: HTMLElement | SVGElement,
		style: CSSStyleDeclaration,
	) => {
		if (style.display === 'contents') {
			return extendWithDirectTextBounds(node, null);
		}

		const rects = node.getClientRects();
		if (rects.length === 0) {
			return null;
		}

		let minLeft = Infinity;
		let minTop = Infinity;
		let maxRight = -Infinity;
		let maxBottom = -Infinity;
		let maxWidth = 0;
		let maxHeight = 0;
		let hasPositiveBox = false;
		for (const rect of rects) {
			minLeft = Math.min(minLeft, rect.left);
			minTop = Math.min(minTop, rect.top);
			maxRight = Math.max(maxRight, rect.right);
			maxBottom = Math.max(maxBottom, rect.bottom);
			maxWidth = Math.max(maxWidth, rect.width);
			maxHeight = Math.max(maxHeight, rect.height);
			if (rect.width > 0 && rect.height > 0) {
				hasPositiveBox = true;
			}
		}

		let expandLeft = 0;
		let expandTop = 0;
		let expandRight = 0;
		let expandBottom = 0;
		let hasOutsetInk = false;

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
			const expand = Math.max(0, outlineOutset);
			expandLeft = Math.max(expandLeft, expand);
			expandTop = Math.max(expandTop, expand);
			expandRight = Math.max(expandRight, expand);
			expandBottom = Math.max(expandBottom, expand);
			hasOutsetInk = true;
		}

		for (const shadow of parseBoxShadow(style.boxShadow)) {
			if (
				!shadow.inset &&
				maxWidth + shadow.spreadRadius * 2 > 0 &&
				maxHeight + shadow.spreadRadius * 2 > 0
			) {
				expandLeft = Math.max(
					expandLeft,
					-shadow.offsetX + shadow.blurRadius + shadow.spreadRadius,
				);
				expandRight = Math.max(
					expandRight,
					shadow.offsetX + shadow.blurRadius + shadow.spreadRadius,
				);
				expandTop = Math.max(
					expandTop,
					-shadow.offsetY + shadow.blurRadius + shadow.spreadRadius,
				);
				expandBottom = Math.max(
					expandBottom,
					shadow.offsetY + shadow.blurRadius + shadow.spreadRadius,
				);
				hasOutsetInk = true;
			}
		}

		if (
			node instanceof SVGElement &&
			!(node instanceof SVGSVGElement) &&
			style.stroke !== 'none' &&
			(parseFloat(style.strokeWidth) || 0) > 0 &&
			(maxWidth > 0 || maxHeight > 0)
		) {
			const halfStroke = (parseFloat(style.strokeWidth) || 0) / 2;
			expandLeft = Math.max(expandLeft, halfStroke);
			expandTop = Math.max(expandTop, halfStroke);
			expandRight = Math.max(expandRight, halfStroke);
			expandBottom = Math.max(expandBottom, halfStroke);
			hasOutsetInk = true;
		}

		let bounds =
			hasPositiveBox || hasOutsetInk
				? {
						left: minLeft - expandLeft,
						top: minTop - expandTop,
						right: maxRight + expandRight,
						bottom: maxBottom + expandBottom,
					}
				: null;

		const clipX = canApplyOverflowClip(node, style, style.overflowX);
		const clipY = canApplyOverflowClip(node, style, style.overflowY);
		const axisX = clipX
			? parseOverflowClipAxis(style, 'x', style.overflowX)
			: null;
		const axisY = clipY
			? parseOverflowClipAxis(style, 'y', style.overflowY)
			: null;
		const selfClipsTextToZero =
			(axisX !== null &&
				((axisX.localExtent !== null && axisX.localExtent <= 0) ||
					maxWidth + axisX.margin * 2 <= 0)) ||
			(axisY !== null &&
				((axisY.localExtent !== null && axisY.localExtent <= 0) ||
					maxHeight + axisY.margin * 2 <= 0));

		if (!selfClipsTextToZero) {
			const textBounds = extendWithDirectTextBounds(node, null);
			if (textBounds) {
				const clampedText = {...textBounds};
				if (axisX) {
					clampedText.left = Math.max(clampedText.left, minLeft - axisX.margin);
					clampedText.right = Math.min(
						clampedText.right,
						maxRight + axisX.margin,
					);
				}

				if (axisY) {
					clampedText.top = Math.max(clampedText.top, minTop - axisY.margin);
					clampedText.bottom = Math.min(
						clampedText.bottom,
						maxBottom + axisY.margin,
					);
				}

				if (
					clampedText.right > clampedText.left &&
					clampedText.bottom > clampedText.top
				) {
					bounds = bounds
						? {
								left: Math.min(bounds.left, clampedText.left),
								top: Math.min(bounds.top, clampedText.top),
								right: Math.max(bounds.right, clampedText.right),
								bottom: Math.max(bounds.bottom, clampedText.bottom),
							}
						: clampedText;
				}
			}
		}

		return bounds && bounds.right > bounds.left && bounds.bottom > bounds.top
			? bounds
			: null;
	};

	const isClippedBySelfOrAncestors = (
		target: HTMLElement | SVGElement,
		initialBounds: {left: number; top: number; right: number; bottom: number},
	) => {
		let {left, top, right, bottom} = initialBounds;
		const targetStyle = readStyle(target);
		if (isZeroAreaClipOrClipPath(targetStyle)) {
			return true;
		}

		let positioning: 'flow' | 'absolute' | 'fixed' =
			targetStyle.position === 'fixed'
				? 'fixed'
				: targetStyle.position === 'absolute'
					? 'absolute'
					: 'flow';
		let hasFilterBelow = Boolean(
			targetStyle.filter && targetStyle.filter !== 'none',
		);

		let curr: Element | null = target;
		while (curr && curr !== element) {
			curr = curr.parentElement;
			if (!curr) {
				break;
			}

			const currStyle = readStyle(curr);
			if (currStyle.display === 'contents') {
				continue;
			}

			if (isZeroAreaClipOrClipPath(currStyle)) {
				return true;
			}

			const fixedCB = establishesFixedContainingBlock(curr, currStyle);
			const absCB = currStyle.position !== 'static' || fixedCB;
			const isContained =
				positioning === 'flow' ||
				(positioning === 'absolute' && absCB) ||
				(positioning === 'fixed' && fixedCB);

			if (isContained) {
				const clipX = canApplyOverflowClip(
					curr,
					currStyle,
					currStyle.overflowX,
				);
				const clipY = canApplyOverflowClip(
					curr,
					currStyle,
					currStyle.overflowY,
				);
				if (clipX || clipY) {
					const axisX = parseOverflowClipAxis(
						currStyle,
						'x',
						currStyle.overflowX,
					);
					const axisY = parseOverflowClipAxis(
						currStyle,
						'y',
						currStyle.overflowY,
					);
					if (
						(clipX && axisX.localExtent !== null && axisX.localExtent <= 0) ||
						(clipY && axisY.localExtent !== null && axisY.localExtent <= 0)
					) {
						return true;
					}

					const currRect = curr.getBoundingClientRect();
					if (
						(clipX && currRect.width + axisX.margin * 2 <= 0) ||
						(clipY && currRect.height + axisY.margin * 2 <= 0)
					) {
						return true;
					}

					if (!hasFilterBelow) {
						const unrotatedUnitScale =
							axisX.borderBoxSize !== null &&
							axisY.borderBoxSize !== null &&
							Math.abs(currRect.width - axisX.borderBoxSize) < 0.05 &&
							Math.abs(currRect.height - axisY.borderBoxSize) < 0.05;
						if (clipX) {
							const insetL = unrotatedUnitScale ? axisX.insetStart : 0;
							const insetR = unrotatedUnitScale ? axisX.insetEnd : 0;
							left = Math.max(left, currRect.left + insetL - axisX.margin);
							right = Math.min(right, currRect.right - insetR + axisX.margin);
						}

						if (clipY) {
							const insetT = unrotatedUnitScale ? axisY.insetStart : 0;
							const insetB = unrotatedUnitScale ? axisY.insetEnd : 0;
							top = Math.max(top, currRect.top + insetT - axisY.margin);
							bottom = Math.min(
								bottom,
								currRect.bottom - insetB + axisY.margin,
							);
						}

						if (right <= left || bottom <= top) {
							return true;
						}
					}
				}

				positioning =
					currStyle.position === 'fixed'
						? 'fixed'
						: currStyle.position === 'absolute'
							? 'absolute'
							: 'flow';
			}

			hasFilterBelow ||= Boolean(
				currStyle.filter && currStyle.filter !== 'none',
			);
		}

		return false;
	};

	const isVisibleUnclippedTarget = (target: HTMLElement | SVGElement) => {
		if (!isTargetVisible(target)) {
			return false;
		}

		const ownBounds = getOwnPaintedBounds(target, readStyle(target));
		if (!ownBounds) {
			return false;
		}

		return !isClippedBySelfOrAncestors(target, ownBounds);
	};

	const hasVisibleRenderedSubtree = (root: HTMLElement | SVGElement) => {
		if (root.getClientRects().length === 0) {
			return false;
		}

		if (isVisibleUnclippedTarget(root)) {
			return true;
		}

		if (isSkippedSubtreeParent(root)) {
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
				isVisibleUnclippedTarget(descendant)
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
	const drawDom = async (state: InternalState) => {
		const canvas = new OffscreenCanvas(scaledWidth, scaledHeight);
		const willReadFrequently =
			!onlyBackgroundClipText && !onlyRoot && needsSolidFillSurface(element);
		const context = canvas.getContext('2d', {
			alpha: transparent,
			willReadFrequently,
		});
		if (willReadFrequently) solidFillSurfaces.add(canvas);

		if (!context) {
			throw new Error('Could not get context');
		}

		// WebKit may retain alpha despite the context option. Initialize the opaque
		// backdrop explicitly; intermediate layers explicitly retain alpha.
		if (!transparent) {
			context.fillRect(0, 0, scaledWidth, scaledHeight);
		}

		using _composition = htmlInCanvasContext?.beginDomComposition?.();
		await compose({
			element,
			context,
			logLevel,
			parentRect: cutout,
			internalState: state,
			onlyBackgroundClipText,
			scale,
			waitForPageResponsiveness,
			onlyRoot,
		});

		return context;
	};

	if (
		!onlyBackgroundClipText &&
		element instanceof HTMLElement &&
		htmlInCanvasContext &&
		!htmlInCanvasContext.paintTimedOut &&
		onHtmlInCanvasLayerOutcome
	) {
		const plan = getCapturePlan(element, scale);
		if (plan && !plan.retryNative) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason: plan.reason,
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
		} else if (element.parentElement !== htmlInCanvasContext.layoutCanvas) {
			onHtmlInCanvasLayerOutcome({
				native: false,
				reason:
					'The composition contains a hidden backface that can crash Chromium inside a drawable canvas.',
				shouldWarn: false,
			});
		} else {
			let fallback: OffscreenCanvasRenderingContext2D | null = null;
			// A content security policy can block the rounded tint image. Keep
			// the composed frame in case the native retry also fails. Scope the
			// signal to this layer and restore the scaffold before native paint.
			if (plan && !plan.overlay) {
				let failed = false;
				fallback = await drawDom({
					...internalState,
					onBackdropBlurFailure: () => {
						failed = true;
					},
				});
				if (!failed) {
					onHtmlInCanvasLayerOutcome({
						native: false,
						reason: plan.reason,
						shouldWarn: false,
					});
					return fallback;
				}

				internalState.rasterImageLoaderState.signal?.throwIfAborted();
			}

			try {
				const capture = () =>
					drawWithHtmlInCanvas({
						scale,
						htmlInCanvasContext,
						element,
						scaledWidth: cutout.width * scale,
						scaledHeight: cutout.height * scale,
						signal: internalState.rasterImageLoaderState.signal,
						transparent,
						timeoutInMilliseconds:
							internalState.rasterImageLoaderState.timeoutInMilliseconds,
					});
				let offCtx: OffscreenCanvasRenderingContext2D | undefined;
				if (plan?.overlay) {
					using blur = plan.overlay();
					if (!blur.hidden) throw new Error('Cannot isolate the blur panel');
					const background = await capture();
					try {
						await blur.paint(background);
						offCtx = background;
					} catch (err) {
						if (internalState.rasterImageLoaderState.signal?.aborted) throw err;
						Internals.Log.verbose(
							{logLevel, tag: '@remotion/web-renderer'},
							'Backdrop blur failed, retrying native capture with the panel visible',
							err,
						);
					}
				}

				// Dispose the temporary animations before retrying a failed blur.
				offCtx ??= await capture();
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
				if (fallback) return fallback;
			}
		}
	}

	return drawDom(internalState);
};
