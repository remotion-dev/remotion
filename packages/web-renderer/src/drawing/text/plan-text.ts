import {cjk} from './cjk';
import {
	hasVisibleColumnRule,
	hasUnderlineGaps,
	hasTextAnnotations,
} from './draw-text-with-svg';
import {mayHaveClampedLines} from './has-clamped-lines';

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

	// Individual words cannot paint the rule between columns. Let the
	// browser lay out the whole paragraph when that rule is visible.
	if (style.columnCount !== 'auto' || style.columnWidth !== 'auto')
		return hasVisibleColumnRule(style);

	if (style.display !== 'block' || style.webkitLineClamp !== 'none')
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

// Fragmentation, truncation and annotations depend on the complete
// formatting context. Use it for the glyphs and their clipped fill together.
export const needsTextLayout = (
	node: HTMLElement,
	style: CSSStyleDeclaration,
) =>
	!node.matches('canvas,video,audio,iframe,object,select,textarea') &&
	(['block', 'inline-block', 'flow-root'].includes(style.display) ||
		(['flex', 'inline-flex'].includes(style.display) &&
			Array.from(node.children).every(
				(child) => getComputedStyle(child).display === 'none',
			))) &&
	(((node instanceof HTMLUListElement || node instanceof HTMLOListElement) &&
		style.display === 'block' &&
		style.listStyleType !== 'none') ||
		style.writingMode !== 'horizontal-tb' ||
		hasTruncatedLine(node, style) ||
		isWrappedText(node, style) ||
		hasUnderlineGaps(node, style) ||
		hasTextAnnotations(node, style));
