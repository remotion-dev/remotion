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
	used: (value: number, property: string) => number,
) => {
	const paddingLeft = used(
		parseFloat(computedStyle.paddingLeft),
		'padding-left',
	);
	const paddingRight = used(
		parseFloat(computedStyle.paddingRight),
		'padding-right',
	);
	const paddingTop = used(parseFloat(computedStyle.paddingTop), 'padding-top');
	const paddingBottom = used(
		parseFloat(computedStyle.paddingBottom),
		'padding-bottom',
	);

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
export const chromiumPadding = (
	element: Element,
	value: number,
	zoom: number,
	property: string,
) => {
	// CSSOM serializes lengths to six significant digits. A rounded value
	// can land just below a layout boundary (100.0625px becomes 100.062px).
	const computed = value ? element.computedStyleMap?.().get(property) : null;
	const px =
		computed && computed instanceof CSSUnitValue && computed.unit === 'px'
			? computed.value
			: value;
	return Math.floor(Math.fround(px * zoom) * 64) / 64;
};

export const getChromiumContentBox = (
	element: Element,
	rect: DOMRect,
	computedStyle: CSSStyleDeclaration,
	zoom: number,
) =>
	insetPadding(
		getPaddingBox(rect, computedStyle, zoom),
		computedStyle,
		(value, property) => chromiumPadding(element, value, zoom, property),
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
