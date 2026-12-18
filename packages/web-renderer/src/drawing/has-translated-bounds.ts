// Individual X/Y translations stay in the measured bounds. A precomposed
// leaf can also inherit a translation from outside its own layer.
export const hasTranslatedBounds = (
	element: Element,
	options: {allowIdentityTransform: boolean} | null,
) => {
	let node: Element | null = element;
	while (node && !node.hasAttribute('data-remotion-scaffold')) {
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
