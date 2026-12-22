// Chromium computes a clamped -webkit-box as flow-root. A Range still
// includes the hidden lines, but it cannot reproduce the generated ellipsis.
export const hasClampedLines = (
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
	// Overflow alone cannot distinguish the two authored displays. Leave
	// stylesheet-only declarations on their existing rendering path.
	node.style.display === '-webkit-box' &&
	!node.scrollTop &&
	!node.scrollLeft;
