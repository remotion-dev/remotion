export const setOpacity = ({
	ctx,
	opacity,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	opacity: number;
}) => {
	const previousAlpha = ctx.globalAlpha;
	ctx.globalAlpha = previousAlpha * opacity;

	return () => {
		ctx.globalAlpha = previousAlpha;
	};
};

export const isSingleBackgroundFill = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	(element instanceof HTMLDivElement || element instanceof HTMLSpanElement) &&
	!element.hasChildNodes() &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	style.borderRadius === '0px' &&
	style.borderWidth === '0px' &&
	style.boxShadow === 'none' &&
	style.outlineStyle === 'none' &&
	style.clipPath === 'none' &&
	style.backdropFilter === 'none' &&
	style.willChange === 'auto';

// Individual X/Y translations stay in the measured bounds. A precomposed
// leaf can also inherit a translation from outside its own layer.
export const hasTranslatedBounds = (element: Element) => {
	let node: Element | null = element;
	while (node && !node.hasAttribute('data-remotion-scaffold')) {
		const {translate, transform} = getComputedStyle(node);
		if ((translate && translate !== 'none') || transform !== 'none')
			return true;
		node = node.parentElement;
	}

	return false;
};
