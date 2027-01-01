export const selectorFor = (element: Element, root: Document | ShadowRoot) => {
	const path: string[] = [];
	for (
		let current: Element | null = element;
		current;
		current = current.parentElement
	) {
		const parent = current.parentNode!;
		const index = Array.prototype.indexOf.call(parent.children, current) + 1;
		// Include authored IDs so an important ID rule does not force the
		// inline fallback and accidentally activate [style] selectors.
		const id = current.id ? '#' + CSS.escape(current.id) : '';
		path.unshift(id + ':nth-child(' + index + ')');
	}

	if (root instanceof Document) path[0] = ':root';
	else path.unshift(':host');

	return path.join(' > ');
};
