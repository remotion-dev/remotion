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

// For one solid fill, applying opacity to the paint avoids quantizing a
// temporary image before blending it with the destination.
export const canApplyOpacityToFill = (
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
	style.willChange === 'auto' &&
	// Firefox rounds the image composite like native CSS and a direct fill
	// differently. Only use direct fills on the tested Chromium path.
	/Chrome\/|Chromium\//.test(
		element.ownerDocument.defaultView?.navigator.userAgent ?? '',
	);
