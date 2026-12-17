import {canApplyCssTransforms} from './has-transform';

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

export const establishesFixedContainingBlock = (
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
