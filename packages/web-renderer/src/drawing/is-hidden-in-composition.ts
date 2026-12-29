const hasVisibleSvgDescendant = (svg: SVGSVGElement): boolean => {
	for (const descendant of svg.querySelectorAll('*')) {
		if (
			descendant instanceof SVGUseElement ||
			getComputedStyle(descendant).visibility === 'visible'
		) {
			return true;
		}
	}

	return false;
};

// The render scaffold sits inside a `visibility: hidden` wrapper, so elements
// without an explicit `visibility: visible` override compute as `"hidden"`.
// Respect stylesheet `visibility: visible` overrides first, then walk inline
// `style.visibility` up to `rootElement` while retaining native SVG rendering
// when an inline-hidden `<svg>` contains an explicitly visible descendant.
export const isHiddenInComposition = (
	element: HTMLElement | SVGElement,
	rootElement: HTMLElement | SVGElement,
	computedStyle: CSSStyleDeclaration,
): boolean => {
	if (computedStyle.visibility === 'visible') {
		return false;
	}

	let node: HTMLElement | SVGElement | null = element;
	while (node) {
		const value = node.style?.visibility;
		if (value) {
			const hidden = value === 'hidden' || value === 'collapse';
			if (
				hidden &&
				element instanceof SVGSVGElement &&
				hasVisibleSvgDescendant(element)
			) {
				return false;
			}

			return hidden;
		}

		if (node === rootElement) {
			return false;
		}

		node = node.parentElement;
	}

	return false;
};
