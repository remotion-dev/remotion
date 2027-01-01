import {selectorFor} from '../get-element-selector';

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
