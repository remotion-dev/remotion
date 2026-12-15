import type {VisibilitySnapshot} from '../internal-state';
import {getMaskImageValue} from './mask-image';

const willChangeStackingContextProperties = new Set([
	'opacity',
	'transform',
	'translate',
	'scale',
	'rotate',
	'perspective',
	'filter',
	'backdrop-filter',
	'clip-path',
	'mask',
	'mask-image',
	'mix-blend-mode',
	'isolation',
	'z-index',
	'position',
	'contain',
]);

// https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_positioned_layout/Stacking_context#features_creating_stacking_contexts
// Every stacking context is an isolated group for mix-blend-mode.
export const createsStackingContext = (element: Element) => {
	const style = getComputedStyle(element);

	// display: contents has no box, so its children participate directly in
	// the ancestor's stacking context even if these properties are specified.
	if (style.display === 'contents') return false;

	if (style.zIndex !== 'auto') {
		if (style.position !== 'static') {
			return true;
		}

		const parentDisplay = element.parentElement
			? getComputedStyle(element.parentElement).display
			: '';
		if (parentDisplay.includes('flex') || parentDisplay.includes('grid')) {
			return true;
		}
	}

	return (
		style.position === 'fixed' ||
		style.position === 'sticky' ||
		parseFloat(style.opacity) < 1 ||
		style.transform !== 'none' ||
		style.translate !== 'none' ||
		style.scale !== 'none' ||
		style.rotate !== 'none' ||
		style.perspective !== 'none' ||
		style.transformStyle === 'preserve-3d' ||
		style.filter !== 'none' ||
		style.backdropFilter !== 'none' ||
		style.clipPath !== 'none' ||
		getMaskImageValue(style) !== null ||
		style.isolation === 'isolate' ||
		style.mixBlendMode !== 'normal' ||
		/\b(paint|layout|strict|content)\b/.test(style.contain) ||
		style.willChange
			.split(',')
			.some((value) => willChangeStackingContextProperties.has(value.trim()))
	);
};

// Grouping properties force the used value of transform-style to flat.
// https://drafts.csswg.org/css-transforms-2/#grouping-property-values
export const preserves3d = (style: CSSStyleDeclaration) =>
	style.transformStyle === 'preserve-3d' &&
	style.display !== 'contents' &&
	style.overflow === 'visible' &&
	parseFloat(style.opacity) === 1 &&
	style.filter === 'none' &&
	style.clipPath === 'none' &&
	getMaskImageValue(style) === null &&
	style.mixBlendMode === 'normal' &&
	style.isolation === 'auto';

// Each layer already isolates its root. Descendants with partial opacity need
// their own layer, as do stacking contexts containing a blending descendant.
export const getElementsNeedingIsolation = ({
	visibility,
	rootElement,
	acceptNode,
}: {
	rootElement: HTMLElement | SVGElement;
	visibility: VisibilitySnapshot | null;
	acceptNode: (node: Node) => number;
}) => {
	const isolatedElements = new WeakSet<Element>();
	const treeWalker = document.createTreeWalker(
		rootElement,
		NodeFilter.SHOW_ELEMENT,
		acceptNode,
	);

	while (treeWalker.nextNode()) {
		const element = treeWalker.currentNode as Element;
		const style = getComputedStyle(element);
		visibility?.set(element, style.visibility);
		// SVG descendants are serialized as one image and skipped by the walker.
		if (visibility && element instanceof SVGSVGElement) {
			for (const child of element.querySelectorAll('*')) {
				const computed = getComputedStyle(child);
				visibility.set(child, computed.visibility);
				// Layout overrides can also activate svg[style] > foreignObject rules.
				if (child.parentNode === element && style.visibility !== 'visible') {
					visibility.backgrounds.set(
						child,
						computed.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
							computed.backgroundImage !== 'none'
							? computed.background
							: '',
					);
				}

				// Layout overrides can activate selectors such as svg[style] use.
				if (child.localName === 'use') {
					const variables = new Map<string, string>();
					for (const name of computed) {
						if (!name.startsWith('--')) continue;
						const value = computed.getPropertyValue(name).trim();
						if (['visible', 'hidden', 'collapse'].includes(value))
							variables.set(name, value);
					}

					visibility.useVariables.set(child, variables);
				}
			}
		}

		const opacity = parseFloat(style.opacity);
		if (opacity > 0 && opacity < 1 && style.display !== 'contents') {
			isolatedElements.add(element);
		}

		if (style.mixBlendMode === 'normal') {
			continue;
		}

		let ancestor = element.parentElement;
		while (ancestor && ancestor !== rootElement) {
			if (isolatedElements.has(ancestor)) {
				break;
			}

			if (createsStackingContext(ancestor)) {
				isolatedElements.add(ancestor);
				break;
			}

			ancestor = ancestor.parentElement;
		}
	}

	return isolatedElements;
};
