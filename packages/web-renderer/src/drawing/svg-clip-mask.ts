import {appendResourceDefs, createNativeMaskSvg} from './native-mask-svg';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

export const isPlainInsetFill = (
	element: Element,
	style: CSSStyleDeclaration,
) =>
	element instanceof HTMLDivElement &&
	!element.hasChildNodes() &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	style.borderWidth === '0px' &&
	style.borderRadius === '0px' &&
	style.boxShadow === 'none' &&
	style.outlineStyle === 'none' &&
	style.display !== 'contents';

export const createInsetDrawable = ({
	clipPath,
	fill,
	...layout
}: Parameters<typeof createNativeMaskSvg>[0] & {
	clipPath: string;
	fill?: string;
}) => {
	const {svg, target} = createNativeMaskSvg(layout);
	if (fill !== undefined) {
		target.replaceChildren();
		target.style.backgroundColor = fill;
	}

	target.style.clipPath = clipPath;
	return turnSvgIntoDrawable(svg, null);
};

// Keep the original resource viewport and let the native HTML clipping driver
// interpret its geometry, visibility and reflected contours.
export const createSvgClipMask = ({
	ownerDocument,
	resource,
	maskRect,
	precomposeRect,
	referenceRect,
	width,
	height,
	scale,
}: {
	ownerDocument: Document;
	resource: SVGClipPathElement | string;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	referenceRect: DOMRect;
	width: number;
	height: number;
	scale: number;
}) => {
	if (typeof resource === 'string') {
		return createInsetDrawable({
			ownerDocument,
			maskRect,
			precomposeRect,
			referenceRect,
			width,
			height,
			scale,
			clipPath: resource,
		});
	}

	const namespace = 'http://www.w3.org/2000/svg';
	// Firefox does not apply CSS zoom to clip path user units, so the layout
	// is scaled explicitly and the clip path gets a matching transform.
	const scaleRect = (rect: DOMRect) =>
		new DOMRect(
			rect.x * scale,
			rect.y * scale,
			rect.width * scale,
			rect.height * scale,
		);
	const {svg, target} = createNativeMaskSvg({
		ownerDocument: resource.ownerDocument,
		maskRect: scaleRect(maskRect),
		precomposeRect: scaleRect(precomposeRect),
		referenceRect: scaleRect(referenceRect),
		width,
		height,
		scale: 1,
	});
	target.style.clipPath = 'url(#remotion-svg-clip)';

	const clip = resource.cloneNode(true) as SVGClipPathElement;
	clip.id = 'remotion-svg-clip';
	if (resource.clipPathUnits.animVal !== 2) {
		clip.setAttribute(
			'transform',
			`scale(${scale}) ${resource.getAttribute('transform') ?? ''}`,
		);
	}

	const originals = Array.from(resource.children);
	withScaffoldVisible(resource, () => {
		for (let i = 0; i < originals.length; i++) {
			const original = originals[i] as SVGElement;
			const style = getComputedStyle(original);
			const child = clip.children[i] as SVGElement;
			child.style.clipRule = style.clipRule;
			child.style.display = style.display;
			child.style.visibility = style.visibility;
			if (original instanceof SVGRectElement) {
				for (const property of [
					'x',
					'y',
					'width',
					'height',
					'rx',
					'ry',
				] as const) {
					child.style.setProperty(
						property,
						style.getPropertyValue(property),
						'important',
					);
				}
			}
		}
	});

	const defs = resource.ownerDocument.createElementNS(namespace, 'defs');
	defs.appendChild(clip);
	appendResourceDefs(svg, defs, resource.ownerSVGElement);

	return turnSvgIntoDrawable(svg, null);
};
