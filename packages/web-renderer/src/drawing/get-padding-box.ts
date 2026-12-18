export const getPaddingBox = (
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	zoom: number,
): DOMRect => {
	const borderLeft = parseFloat(computedStyle.borderLeftWidth) * zoom;
	const borderRight = parseFloat(computedStyle.borderRightWidth) * zoom;
	const borderTop = parseFloat(computedStyle.borderTopWidth) * zoom;
	const borderBottom = parseFloat(computedStyle.borderBottomWidth) * zoom;

	return new DOMRect(
		rect.left + borderLeft,
		rect.top + borderTop,
		rect.width - borderLeft - borderRight,
		rect.height - borderTop - borderBottom,
	);
};

export const getContentBox = (
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	zoom: number,
): DOMRect => {
	const paddingBox = getPaddingBox(rect, computedStyle, zoom);
	const paddingLeft = parseFloat(computedStyle.paddingLeft) * zoom;
	const paddingRight = parseFloat(computedStyle.paddingRight) * zoom;
	const paddingTop = parseFloat(computedStyle.paddingTop) * zoom;
	const paddingBottom = parseFloat(computedStyle.paddingBottom) * zoom;

	return new DOMRect(
		paddingBox.left + paddingLeft,
		paddingBox.top + paddingTop,
		paddingBox.width - paddingLeft - paddingRight,
		paddingBox.height - paddingTop - paddingBottom,
	);
};

export const getBoxBasedOnBackgroundClip = (
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	backgroundClip: string | undefined,
	zoom: number,
) => {
	if (!backgroundClip) {
		return rect;
	}

	if (backgroundClip.includes('text')) {
		return rect;
	}

	if (backgroundClip.includes('padding-box')) {
		return getPaddingBox(rect, computedStyle, zoom);
	}

	if (backgroundClip.includes('content-box')) {
		return getContentBox(rect, computedStyle, zoom);
	}

	return rect;
};
