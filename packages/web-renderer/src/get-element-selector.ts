export const getElementSelector = (
	element: Element,
	root: Document | ShadowRoot,
) => {
	const path: string[] = [];
	for (
		let current: Element | null = element;
		current;
		current = current.parentElement
	) {
		const parent = current.parentNode!;
		const index = Array.prototype.indexOf.call(parent.children, current) + 1;
		path.unshift(':nth-child(' + index + ')');
	}

	if (root instanceof Document) path[0] = ':root';
	else path.unshift(':host');

	return path.join(' > ');
};
