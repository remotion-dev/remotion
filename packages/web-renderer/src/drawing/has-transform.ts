export const hasTransformCssValue = (
	style: Pick<CSSStyleDeclaration, 'transform'>,
) => {
	return style.transform !== 'none' && style.transform !== '';
};

export const hasRotateCssValue = (
	style: Pick<CSSStyleDeclaration, 'rotate'>,
) => {
	return style.rotate !== 'none' && style.rotate !== '';
};

export const hasScaleCssValue = (style: Pick<CSSStyleDeclaration, 'scale'>) => {
	return style.scale !== 'none' && style.scale !== '';
};

export const hasAnyTransformCssValue = (
	style: Pick<CSSStyleDeclaration, 'rotate' | 'scale' | 'transform'>,
) => {
	return (
		hasTransformCssValue(style) ||
		hasRotateCssValue(style) ||
		hasScaleCssValue(style)
	);
};

export const isReplacedElement = (element: Element) => {
	return (
		element instanceof HTMLImageElement ||
		element instanceof HTMLVideoElement ||
		element instanceof HTMLCanvasElement ||
		element instanceof HTMLIFrameElement ||
		element instanceof HTMLInputElement ||
		element instanceof HTMLTextAreaElement ||
		element instanceof HTMLSelectElement ||
		element instanceof HTMLObjectElement ||
		element instanceof HTMLEmbedElement
	);
};

const nonTransformableDisplays = new Set([
	'contents',
	'none',
	'table-column',
	'table-column-group',
]);

export const canApplyCssTransforms = ({
	element,
	computedStyle,
}: {
	element: Element;
	computedStyle: Pick<CSSStyleDeclaration, 'display'>;
}) => {
	if (nonTransformableDisplays.has(computedStyle.display)) {
		return false;
	}

	if (element instanceof SVGElement) {
		return true;
	}

	if (computedStyle.display !== 'inline') {
		return true;
	}

	return isReplacedElement(element);
};
