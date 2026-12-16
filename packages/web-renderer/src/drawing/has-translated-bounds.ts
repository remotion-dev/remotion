// Individual X/Y translations stay in the measured bounds. A precomposed
// leaf can also inherit a translation from outside its own layer.
export const hasTranslatedBounds = (element: Element) => {
	let node: Element | null = element;
	while (node && !node.hasAttribute('data-remotion-scaffold')) {
		const {translate, transform} = getComputedStyle(node);
		if ((translate && translate !== 'none') || transform !== 'none')
			return true;
		node = node.parentElement;
	}

	return false;
};
