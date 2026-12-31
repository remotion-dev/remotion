import {hasApplicableAnimation} from './has-applicable-animation';
import {canApplyCssTransforms, isReplacedElement} from './has-transform';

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

export const willChangeContainingBlock = new Set([
	'transform',
	'translate',
	'rotate',
	'scale',
	'perspective',
	'transform-style',
	'offset-path',
	'filter',
	'backdrop-filter',
	'-webkit-backdrop-filter',
	'contain',
]);

export const canApplyOverflowClip = (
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

// Layout and paint containment require a principal box and do not
// apply to non-atomic inlines or internal table boxes other than cells.
const canContainPaint = (element: Element, display: string) => {
	if (display === 'inline')
		return element instanceof SVGSVGElement || isReplacedElement(element);
	if (display.startsWith('table-'))
		return display === 'table-cell' || display === 'table-caption';
	return display !== 'none' && display !== 'contents';
};

// Both forms establish a containing block. Only paint containment clips
// descendants and flattens the 3D context, even when overflow is visible.
export const getBoxContainment = (
	element: Element,
	style: CSSStyleDeclaration,
) => {
	const paint =
		style.contentVisibility === 'auto' ||
		style.contentVisibility === 'hidden' ||
		/\b(?:paint|strict|content)\b/.test(style.contain);
	if (!paint && !/\blayout\b/.test(style.contain)) return null;
	if (!canContainPaint(element, style.display)) return null;
	return paint ? 'paint' : 'layout';
};

export const isContainingBlockKeyframe = (
	element: Element,
	style: CSSStyleDeclaration,
	keyframe: ComputedKeyframe,
) =>
	'filter' in keyframe ||
	'backdropFilter' in keyframe ||
	(canApplyCssTransforms({element, computedStyle: style}) &&
		('transform' in keyframe ||
			'scale' in keyframe ||
			'rotate' in keyframe ||
			'translate' in keyframe ||
			'perspective' in keyframe ||
			'transformStyle' in keyframe ||
			'offsetPath' in keyframe));

export const hasFixedContainingBlockStyle = (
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
			(style.perspective && style.perspective !== 'none') ||
			(style.offsetPath && style.offsetPath !== 'none') ||
			// Overflow can flatten the 3D rendering context without changing
			// the containing block established by the computed value.
			style.transformStyle === 'preserve-3d')
	) {
		return true;
	}

	if (
		(style.filter && style.filter !== 'none') ||
		(style.backdropFilter && style.backdropFilter !== 'none') ||
		getBoxContainment(node, style) !== null
	) {
		return true;
	}

	if (style.willChange && style.willChange !== 'auto') {
		for (const token of style.willChange.split(',')) {
			if (willChangeContainingBlock.has(token.trim().toLowerCase())) {
				return true;
			}
		}
	}

	return false;
};

export const establishesFixedContainingBlock = (
	node: Element,
	style: CSSStyleDeclaration,
) =>
	hasFixedContainingBlockStyle(node, style) ||
	hasApplicableAnimation(node, (keyframe) =>
		isContainingBlockKeyframe(node, style, keyframe),
	);

export const parseOverflowClipMargin = (
	style: CSSStyleDeclaration,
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

	return {margin, box};
};

// A canvas clip affects the entire subtree. Do not clip an out-of-flow
// descendant whose containing block lies outside the clipping element.
const hasEscapingChild = (node: Element, positioned: boolean): boolean => {
	for (const child of node.children) {
		const style = getComputedStyle(child);
		if (style.display === 'none') continue;
		const box = style.display !== 'contents';
		if (
			box &&
			(style.position === 'fixed' ||
				(!positioned && style.position === 'absolute'))
		)
			return true;
		if (
			child.childElementCount &&
			(!box || !establishesFixedContainingBlock(child, style)) &&
			hasEscapingChild(
				child,
				positioned || (box && style.position !== 'static'),
			)
		)
			return true;
	}

	return false;
};

// Chromium can preserve the clip keyword next to hidden in computed
// styles. Both axes still clip to the padding box, as with auto and scroll.
// Uniform hidden overflow has its own path before drawing the content.
export const hasScrollableOverflow = (style: CSSStyleDeclaration) =>
	style.overflowX === 'auto' ||
	style.overflowX === 'scroll' ||
	style.overflowY === 'auto' ||
	style.overflowY === 'scroll' ||
	style.overflow === 'clip hidden' ||
	style.overflow === 'hidden clip';

export const clipsSubtree = (
	element: Element,
	style: CSSStyleDeclaration,
	escapes: boolean | null,
) =>
	element instanceof HTMLElement &&
	canApplyOverflowClip(
		element,
		style,
		hasScrollableOverflow(style) ? 'auto' : 'clip',
	) &&
	(escapes === null
		? establishesFixedContainingBlock(element, style) ||
			!hasEscapingChild(element, style.position !== 'static')
		: !escapes);

export const needsOverflowClip = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	style.overflowX === 'clip' ||
	style.overflowY === 'clip' ||
	hasScrollableOverflow(style) ||
	getBoxContainment(element, style) === 'paint';
