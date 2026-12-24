// Chromium reports both clamped -webkit-box and ordinary flow-root as
// flow-root. Disable the clamp without changing [style] or sibling selectors.
const usesWebkitBox = (node: HTMLElement) => {
	const doc = node.ownerDocument;
	if (!doc.defaultView || node.getRootNode() !== doc) return false;

	const path: string[] = [];
	for (let el: Element | null = node; el; el = el.parentElement) {
		let index = 1;
		for (
			let prev = el.previousElementSibling;
			prev;
			prev = prev.previousElementSibling
		)
			index++;
		path.push(`:nth-child(${index})`);
	}

	const sheet = new doc.defaultView.CSSStyleSheet();
	sheet.replaceSync(
		`:root${path.reverse().join(' > ')} { -webkit-line-clamp: none !important }`,
	);
	doc.adoptedStyleSheets.push(sheet);
	try {
		return getComputedStyle(node).display === '-webkit-box';
	} finally {
		doc.adoptedStyleSheets.pop();
	}
};

export const mayHaveClampedLines = (
	node: HTMLElement,
	style: CSSStyleDeclaration,
) =>
	style.webkitLineClamp !== 'none' &&
	style.writingMode === 'horizontal-tb' &&
	style.webkitBoxOrient === 'vertical' &&
	style.display === 'flow-root' &&
	style.overflow === 'hidden' &&
	/Chrome\/|Chromium\//.test(
		node.ownerDocument.defaultView?.navigator.userAgent ?? '',
	) &&
	!node.scrollTop &&
	!node.scrollLeft;

export const hasClampedLines = (
	node: HTMLElement,
	style: CSSStyleDeclaration,
) => mayHaveClampedLines(node, style) && usesWebkitBox(node);

// Measuring shorter strings can shrink an ancestor flex item, and even
// a fixed-width block can differ at the truncation point. Let the
// browser lay out the full line and generate the ellipsis at its original width.
export const hasTruncatedLine = (
	node: HTMLElement,
	style: CSSStyleDeclaration,
) =>
	style.textOverflow === 'ellipsis' &&
	style.whiteSpace === 'nowrap' &&
	['hidden', 'clip'].includes(style.overflowX) &&
	style.writingMode === 'horizontal-tb' &&
	['block', 'inline-block'].includes(style.display) &&
	style.webkitLineClamp === 'none' &&
	/Chrome\/|Chromium\//.test(
		node.ownerDocument.defaultView?.navigator.userAgent ?? '',
	) &&
	node.scrollLeft === 0 &&
	node.scrollTop === 0 &&
	node.scrollWidth > node.clientWidth;
