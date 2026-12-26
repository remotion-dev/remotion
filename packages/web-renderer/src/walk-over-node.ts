import type {LogLevel} from 'remotion';
import type {TransformStyleCache} from './drawing/calculate-transforms';
import type {ProcessNodeReturnValue} from './drawing/process-node';
import {processNode} from './drawing/process-node';
import {cjk} from './drawing/text/cjk';
import {
	drawTextWithSvg,
	hasUnderlineGaps,
	hasTextAnnotations,
} from './drawing/text/draw-text-with-svg';
import {handleTextNode} from './drawing/text/handle-text-node';
import {mayHaveClampedLines} from './drawing/text/has-clamped-lines';
import {setTransform} from './drawing/transform';
import type {InternalState} from './internal-state';

// Measuring shorter strings can shrink an ancestor flex item, and even
// a fixed-width block can differ at the truncation point. Let the
// browser lay out the full line and generate the ellipsis at its original width.
const hasTruncatedLine = (node: HTMLElement, style: CSSStyleDeclaration) =>
	style.textOverflow === 'ellipsis' &&
	style.whiteSpace === 'nowrap' &&
	['hidden', 'clip'].includes(style.overflowX) &&
	style.writingMode === 'horizontal-tb' &&
	['block', 'inline-block'].includes(style.display) &&
	style.webkitLineClamp === 'none' &&
	/Chrome\/|Chromium\//.test(
		node.ownerDocument.defaultView?.navigator.userAgent ?? '',
	) &&
	node.scrollLeft === 0 &&
	node.scrollTop === 0 &&
	node.scrollWidth > node.clientWidth;

// Measuring and painting one word at a time loses the browser's fractional
// glyph positions and justification across soft wraps. Keep the text in one
// layout when there are no nested runs to reconstruct.
const isWrappedText = (node: HTMLElement, style: CSSStyleDeclaration) => {
	if (mayHaveClampedLines(node, style)) return true;

	if (
		style.display !== 'block' ||
		style.webkitLineClamp !== 'none' ||
		style.columnCount !== 'auto' ||
		style.columnWidth !== 'auto'
	)
		return false;
	if (!(node.firstChild instanceof Text) || node.firstChild !== node.lastChild)
		return false;
	// Firefox already matches ordinary wrapped words with fillText. Going
	// through SVG can introduce rounding in antialiased edge pixels.
	if (
		/Firefox\//.test(
			node.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		style.textAlign !== 'justify' &&
		style.textAlignLast !== 'justify' &&
		!cjk.test(node.firstChild.data)
	)
		return false;

	const range = node.ownerDocument.createRange();
	range.selectNodeContents(node.firstChild);
	const rects = range.getClientRects();
	return rects.length > 1 && rects[0].top !== rects[rects.length - 1].top;
};

export const walkOverNode = async ({
	node,
	context,
	logLevel,
	parentRect,
	internalState,
	rootElement,
	onlyBackgroundClipText,
	scale,
	waitForPageResponsiveness,
	transformStyleCache,
	precedingFloats,
	isolatedElements,
	splitAcrossPaint,
}: {
	node: Node;
	context: OffscreenCanvasRenderingContext2D;
	logLevel: LogLevel;
	parentRect: DOMRect;
	internalState: InternalState;
	rootElement: HTMLElement | SVGElement;
	onlyBackgroundClipText: boolean;
	scale: number;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	transformStyleCache: TransformStyleCache;
	precedingFloats: WeakMap<Element, boolean>;
	isolatedElements: WeakSet<Element>;
	splitAcrossPaint: boolean;
}): Promise<ProcessNodeReturnValue> => {
	if (node instanceof HTMLElement || node instanceof SVGElement) {
		const options = {
			element: node,
			splitAcrossPaint,
			context,
			draw: null,
			logLevel,
			parentRect,
			internalState,
			rootElement,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		};
		if (
			!(node instanceof HTMLElement) ||
			!node.hasChildNodes() ||
			onlyBackgroundClipText
		) {
			return processNode({
				textMeasurement: null,
				...options,
				drawContent: null,
			});
		}

		let paintedText = false;
		const result = await processNode({
			textMeasurement: null,
			...options,
			drawContent: async (args) => {
				if (paintedText) return;
				if (args.backdrop) {
					const bounds = node.getBoundingClientRect();
					bounds.x += args.backdrop.dx;
					bounds.y += args.backdrop.dy;
					paintedText = await drawTextWithSvg({
						layerOrigin: null,
						snapTranslation: null,
						block: node,
						precedingFloats,
						rootElement: internalState.layoutRoot ?? rootElement,
						parentRect: bounds,
						contextToDraw: args.contextToDraw,
						overflow: {...args.backdrop, context},
					});
					return;
				}

				if (
					args.computedStyle.backgroundClip !== 'text' &&
					!node.matches('canvas,video,audio,iframe,object,select,textarea') &&
					(['block', 'inline-block', 'flow-root'].includes(
						args.computedStyle.display,
					) ||
						(['flex', 'inline-flex'].includes(args.computedStyle.display) &&
							Array.from(node.children).every(
								(child) => getComputedStyle(child).display === 'none',
							))) &&
					(args.computedStyle.writingMode !== 'horizontal-tb' ||
						hasTruncatedLine(node, args.computedStyle) ||
						isWrappedText(node, args.computedStyle) ||
						hasUnderlineGaps(node, args.computedStyle) ||
						hasTextAnnotations(node, args.computedStyle))
				) {
					const transform =
						args.computedStyle.writingMode === 'horizontal-tb'
							? args.getTextMatrix()
							: null;
					// Rotated backdrop captures remove the enclosing transform. Apply
					// the missing text offset inside the SVG before rasterizing it.
					let textRect = parentRect;
					if (
						internalState.backdropRoot?.rotated &&
						!internalState.disableTextSnap &&
						args.computedStyle.writingMode === 'horizontal-tb'
					) {
						const {textPivotOffsetX: x, textPivotOffsetY: y} = internalState;
						if (
							transform &&
							(transform.a !== 1 ||
								transform.d !== 1 ||
								transform.b ||
								transform.c)
						) {
							transform.e += x;
							transform.f += y;
							// A quarter turn maps the pixel grid onto itself. Split the local
							// translation into whole pixels and an inverse-rotated remainder
							// inside the SVG so canvas never resamples the glyphs.
							if (
								scale === 1 &&
								transform.a === 0 &&
								transform.d === 0 &&
								Math.abs(transform.b) === 1 &&
								transform.c === -transform.b
							) {
								const e =
									transform.e - parentRect.x - transform.b * parentRect.y;
								const f =
									transform.f - parentRect.y + transform.b * parentRect.x;
								const dx = e - Math.round(e);
								const dy = f - Math.round(f);
								transform.e -= dx;
								transform.f -= dy;
								textRect = new DOMRect(
									parentRect.x - transform.b * dy,
									parentRect.y + transform.b * dx,
									parentRect.width,
									parentRect.height,
								);
							}
						} else {
							textRect = new DOMRect(
								parentRect.x - x,
								parentRect.y - y,
								parentRect.width,
								parentRect.height,
							);
						}
					}

					const previous = transform ? context.getTransform() : null;
					using _restore = previous
						? {[Symbol.dispose]: () => context.setTransform(previous)}
						: null;
					if (transform)
						setTransform({ctx: context, transform, parentRect, scale});
					paintedText = await drawTextWithSvg({
						block: node,
						precedingFloats,
						rootElement: internalState.layoutRoot ?? rootElement,
						parentRect: textRect,
						contextToDraw: args.contextToDraw,
						layerOrigin: internalState.layoutRoot
							? internalState.layoutTranslation
							: null,
						snapTranslation:
							scale === 1 &&
							args.computedStyle.writingMode !== 'horizontal-tb' &&
							/Firefox\//.test(navigator.userAgent)
								? args.getVerticalTextTranslation()
								: null,
						overflow: null,
					});
				}
			},
		});
		if (paintedText && result.type === 'continue') {
			result.cleanupAfterChildren?.();
			return {type: 'captured-subtree'};
		}

		return result;
	}

	if (node instanceof Text) {
		return handleTextNode({
			node,
			context,
			logLevel,
			parentRect,
			internalState,
			rootElement,
			onlyBackgroundClipText,
			scale,
			waitForPageResponsiveness,
			transformStyleCache,
			isolatedElements,
		});
	}

	throw new Error('Unknown node type');
};
