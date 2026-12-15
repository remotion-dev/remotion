import {splitAtTopLevel} from './background-image-rect';
import {getMaskImageValue} from './mask-image';
import {appendResourceDefs, createNativeMaskSvg} from './native-mask-svg';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

// Only replay self-contained CSS images. URL layers need the normal loader.
const hasLocalLayers = (image: string) =>
	splitAtTopLevel(image, ',').every(
		(layer) =>
			layer === 'none' ||
			/^(repeating-)?(linear|radial|conic)-gradient\(/.test(layer),
	);

const hasLocalBackground = (style: CSSStyleDeclaration) =>
	hasLocalLayers(style.backgroundImage) &&
	splitAtTopLevel(style.backgroundClip, ',').every(
		(clip) => clip === 'border-box',
	) &&
	splitAtTopLevel(style.backgroundAttachment, ',').every(
		(value) => value === 'scroll',
	);

const isPlainBox = (element: Element, style: CSSStyleDeclaration) =>
	element instanceof HTMLDivElement &&
	style.backgroundImage === 'none' &&
	style.backgroundClip === 'border-box' &&
	style.borderWidth === '0px' &&
	style.borderRadius === '0px' &&
	style.boxShadow === 'none' &&
	style.outlineStyle === 'none' &&
	style.display !== 'contents';

type InsetPaint = {
	background: string;
	children: {style: CSSStyleDeclaration; bounds: DOMRect}[];
};

// Keep axis-aligned boxes in paint order under the native clip.
// Masking a flattened group loses the underlying color at overlapping edges.
const readInsetPaint = (
	element: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
): InsetPaint | null => {
	if (!isPlainBox(element, style)) return null;
	if (element.hasChildNodes() && style.overflow !== 'visible') return null;
	const children: InsetPaint['children'] = [];
	for (const child of Array.from(element.childNodes)) {
		if (!(child instanceof HTMLDivElement) || child.hasChildNodes())
			return null;
		const paint = getComputedStyle(child);
		if (paint.visibility !== 'visible' || paint.display === 'none') continue;
		if (
			paint.display === 'contents' ||
			!hasLocalBackground(paint) ||
			paint.borderImageSource !== 'none' ||
			paint.backdropFilter !== 'none' ||
			paint.position !== 'absolute' ||
			paint.zIndex !== 'auto' ||
			paint.order !== '0' ||
			paint.clipPath !== 'none' ||
			paint.filter.includes('url(') ||
			!hasLocalLayers(getMaskImageValue(paint) ?? 'none') ||
			paint.rotate !== 'none' ||
			paint.scale !== 'none' ||
			style.perspective !== 'none' ||
			paint.clip !== 'auto' ||
			paint.offsetPath !== 'none'
		)
			return null;

		// The measured rectangle already contains translation. With the
		// clip flattening this group, Z translation cannot reorder the boxes.
		if (paint.transform !== 'none') {
			const matrix = new DOMMatrix(paint.transform);
			matrix.m41 = 0;
			matrix.m42 = 0;
			matrix.m43 = 0;
			if (!matrix.isIdentity) return null;
		}

		children.push({style: paint, bounds: child.getBoundingClientRect()});
	}

	return {background: style.backgroundColor, children};
};

export const getInsetPaint = (
	element: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
) =>
	element.hasChildNodes()
		? withScaffoldVisible(element, () => readInsetPaint(element, style))
		: readInsetPaint(element, style);

export const createInsetDrawable = ({
	clipPath,
	fill,
	...layout
}: Parameters<typeof createNativeMaskSvg>[0] & {
	clipPath: string;
	fill: InsetPaint | null;
}) => {
	const {svg, target} = createNativeMaskSvg(layout);
	if (fill !== null) {
		target.replaceChildren();
		target.style.backgroundColor = fill.background;
		for (const {style, bounds} of fill.children) {
			const box = layout.ownerDocument.createElementNS(
				'http://www.w3.org/1999/xhtml',
				'div',
			) as HTMLDivElement;
			Object.assign(box.style, {
				position: 'absolute',
				left: `${bounds.left - layout.maskRect.left}px`,
				top: `${bounds.top - layout.maskRect.top}px`,
				width: `${bounds.width}px`,
				height: `${bounds.height}px`,
				boxSizing: 'border-box',
				backgroundColor: style.backgroundColor,
				backgroundImage: style.backgroundImage,
				backgroundOrigin: style.backgroundOrigin,
				backgroundSize: style.backgroundSize,
				backgroundPosition: style.backgroundPosition,
				backgroundRepeat: style.backgroundRepeat,
				backgroundBlendMode: style.backgroundBlendMode,
				padding: style.padding,
				maskImage: style.maskImage,
				maskRepeat: style.maskRepeat,
				maskPosition: style.maskPosition,
				maskSize: style.maskSize,
				maskOrigin: style.maskOrigin,
				maskClip: style.maskClip,
				maskMode: style.maskMode,
				maskComposite: style.maskComposite,
				filter: style.filter,
				mixBlendMode: style.mixBlendMode,
				opacity: style.opacity,
				borderRadius: style.borderRadius,
				borderTop: style.borderTop,
				borderRight: style.borderRight,
				borderBottom: style.borderBottom,
				borderLeft: style.borderLeft,
				boxShadow: style.boxShadow,
				outline: style.outline,
				outlineOffset: style.outlineOffset,
			});
			target.appendChild(box);
		}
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
			fill: null,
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
