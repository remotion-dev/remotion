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

// WebKit can enumerate both reset and defined-empty custom properties.
// Ask var() whether the fallback runs, without adding a style attribute.
export const instanceInput = (
	element: Element,
	root: Document | ShadowRoot,
	computed: CSSStyleDeclaration,
	name: string,
) => {
	const value = computed.getPropertyValue(name);
	if (value || !name.startsWith('--')) return value;
	const sheet = new element.ownerDocument.defaultView!.CSSStyleSheet();
	const previous = [...root.adoptedStyleSheets];
	let marker = '--remotion-empty-probe';
	while (marker === name || computed.getPropertyValue(marker)) marker += '-';
	sheet.replaceSync(
		selectorFor(element, root) +
			' {' +
			marker +
			':var(' +
			CSS.escape(name) +
			',missing) !important}',
	);
	root.adoptedStyleSheets = [...previous, sheet];
	try {
		return computed.getPropertyValue(marker).trim() === 'missing' ? '' : ' ';
	} finally {
		root.adoptedStyleSheets = previous;
	}
};
