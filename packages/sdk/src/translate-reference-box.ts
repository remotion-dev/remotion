export const getTranslateReferenceBox = (
	element: Element | null,
): {width: number; height: number} | null => {
	const view = element?.ownerDocument.defaultView;
	if (
		!view ||
		!(element instanceof view.HTMLElement) ||
		element.getClientRects().length !== 1
	) {
		return null;
	}

	const style = view.getComputedStyle(element);
	if (!style.width.endsWith('px') || !style.height.endsWith('px')) {
		return null;
	}

	const width = parseFloat(style.width);
	const height = parseFloat(style.height);
	const referenceBox =
		style.transformBox === 'content-box' || style.transformBox === 'fill-box'
			? 'content-box'
			: 'border-box';
	if (referenceBox === style.boxSizing) {
		return {width, height};
	}

	const horizontal =
		parseFloat(style.paddingLeft) +
		parseFloat(style.paddingRight) +
		parseFloat(style.borderLeftWidth) +
		parseFloat(style.borderRightWidth);
	const vertical =
		parseFloat(style.paddingTop) +
		parseFloat(style.paddingBottom) +
		parseFloat(style.borderTopWidth) +
		parseFloat(style.borderBottomWidth);
	return {
		width:
			referenceBox === 'content-box' ? width - horizontal : width + horizontal,
		height:
			referenceBox === 'content-box' ? height - vertical : height + vertical,
	};
};
