// Chromium reports both a clamped -webkit-box and an ordinary flow-root
// as flow-root. Read the winning display without the clamp, then restore
// the exact style attribute before measuring or painting anything.
const usesWebkitBox = (node: HTMLElement) => {
	const original = node.getAttribute('style');
	try {
		if (original === null) {
			node.setAttribute('style', '-webkit-line-clamp: none !important');
		} else {
			node.style.setProperty('-webkit-line-clamp', 'none', 'important');
		}

		return getComputedStyle(node).display === '-webkit-box';
	} finally {
		if (original === null) node.removeAttribute('style');
		else node.setAttribute('style', original);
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
