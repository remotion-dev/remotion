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

const insetPadding = (
	paddingBox: DOMRect,
	computedStyle: CSSStyleDeclaration,
	used: (value: number) => number,
) => {
	const paddingLeft = used(parseFloat(computedStyle.paddingLeft));
	const paddingRight = used(parseFloat(computedStyle.paddingRight));
	const paddingTop = used(parseFloat(computedStyle.paddingTop));
	const paddingBottom = used(parseFloat(computedStyle.paddingBottom));

	return new DOMRect(
		paddingBox.left + paddingLeft,
		paddingBox.top + paddingTop,
		paddingBox.width - paddingLeft - paddingRight,
		paddingBox.height - paddingTop - paddingBottom,
	);
};

export const getContentBox = (
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	zoom: number,
): DOMRect => {
	return insetPadding(
		getPaddingBox(rect, computedStyle, zoom),
		computedStyle,
		(value) => value * zoom,
	);
};

// Chromium truncates each used padding after zoom. Rounding the original
// CSS value with the final edge can erase a one-pixel content box.
export const chromiumPadding = (value: number, zoom: number) =>
	Math.floor(Math.fround(value * zoom) * 64) / 64;

export const getChromiumContentBox = (
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	zoom: number,
) =>
	insetPadding(
		getPaddingBox(rect, computedStyle, zoom),
		computedStyle,
		(value) => chromiumPadding(value, zoom),
	);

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
