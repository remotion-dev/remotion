// Individual X/Y translations stay in the measured bounds. A precomposed
// leaf can also inherit a translation from outside its own layer.
export const hasTranslatedBounds = (
	element: Element,
	options: {allowIdentityTransform: boolean; checkScroll: boolean} | null,
) => {
	let node: Element | null = element;
	while (node && !node.hasAttribute('data-remotion-scaffold')) {
		// The bounds include ancestor scrolling. Only whole layout pixels
		// preserve the image sampling grid after cumulative CSS zoom.
		if (
			options?.checkScroll &&
			node !== element &&
			(node.scrollLeft || node.scrollTop)
		) {
			const zoom = node.currentCSSZoom ?? 1;
			if (
				!Number.isInteger(Math.fround(node.scrollLeft * zoom)) ||
				!Number.isInteger(Math.fround(node.scrollTop * zoom))
			)
				return true;
		}

		const {translate, transform} = getComputedStyle(node);
		if (translate && translate !== 'none') return true;
		// The renderer moves the transform into the canvas matrix and leaves
		// an identity transform on the element while measuring layout.
		if (
			transform !== 'none' &&
			!(
				options?.allowIdentityTransform &&
				transform === 'matrix(1, 0, 0, 1, 0, 0)'
			)
		)
			return true;
		node = node.parentElement;
	}

	return false;
};
