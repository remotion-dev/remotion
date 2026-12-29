export const setSvgStyle = (
	element: SVGElement | HTMLElement,
	style: string | null,
) => {
	if (style === null) {
		element.removeAttribute('style');
	} else if (
		element.ownerDocument.head?.querySelector('[data-remotion-styles]')
	) {
		// CSP checks setAttribute('style', ...) even on detached SVG clones.
		element.style.cssText = style;
	} else {
		element.setAttribute('style', style);
	}
};
