import {splitAtTopLevel} from './background-image-rect';
import {hasGeneratedBoxes} from './generated-boxes';
import {hasAnyTransformCssValue} from './has-transform';
import {
	applyMaskComposite,
	getMaskComposite,
	getMaskImageValue,
} from './mask-image';
import {isWebKit} from './opacity';
import {withScaffoldVisible} from './with-scaffold-visible';

// These images have no equivalent canvas fill in drawBackground.
export const needsGradientRaster = (image: string) =>
	/^(conic|repeating-(linear|radial|conic))-gradient\(/.test(image);

// Only replay self-contained CSS images. URL layers need the normal loader.
export const hasLocalLayers = (image: string) =>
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

export type InsetPaint = {
	background: string;
	children: HTMLDivElement[];
	fontSources: HTMLDivElement[];
	projected: boolean;
};

const copyTextStyle = (box: HTMLDivElement, style: CSSStyleDeclaration) => {
	for (const property of [
		'color',
		'font-family',
		'font-size',
		'font-style',
		'font-weight',
		'font-stretch',
		'font-kerning',
		'font-feature-settings',
		'font-variation-settings',
		'font-variant',
		'line-height',
		'letter-spacing',
		'word-spacing',
		'white-space',
		'overflow-wrap',
		'word-break',
		'text-align',
		'text-indent',
		'text-transform',
		'text-decoration',
		'text-shadow',
		'direction',
		'writing-mode',
		'-webkit-text-fill-color',
		'-webkit-text-stroke',
	])
		box.style.setProperty(property, style.getPropertyValue(property));
};

// Keep positioned boxes in paint order under the native clip.
// Masking a flattened group loses the underlying color at overlapping edges.
const readBoxes = (
	element: Element,
	group: InsetPaint,
	root: boolean,
): HTMLDivElement[] | null => {
	// Replaying childNodes alone would drop generated content.
	if (root && hasGeneratedBoxes(element)) return null;
	const children: HTMLDivElement[] = [];
	const parentRect =
		root && element.hasChildNodes() ? element.getBoundingClientRect() : null;
	for (const child of Array.from(element.childNodes)) {
		if (!(child instanceof HTMLDivElement)) return null;
		const paint = getComputedStyle(child);
		if (paint.display === 'none') continue;
		if (hasGeneratedBoxes(child)) return null;
		if (paint.visibility !== 'visible') {
			if (child.hasChildNodes()) return null;
			continue;
		}

		const maskImage = getMaskImageValue(paint);
		// WebKit can change mask alpha inside an SVG clip. Only separate a
		// single solid fill. Falling back for the entire group can lose native
		// paint on other boxes, including gradients and double borders.
		if (
			maskImage &&
			root &&
			element.childNodes.length === 1 &&
			!child.hasChildNodes() &&
			isPlainBox(child, paint) &&
			!hasAnyTransformCssValue(paint) &&
			paint.translate === 'none' &&
			paint.filter === 'none' &&
			paint.mixBlendMode === 'normal' &&
			isWebKit(navigator.userAgent) &&
			!CSS.supports('mask-composite', paint.maskComposite)
		)
			return null;

		if (
			paint.display === 'contents' ||
			child.scrollLeft !== 0 ||
			child.scrollTop !== 0 ||
			!hasLocalBackground(paint) ||
			paint.borderImageSource !== 'none' ||
			paint.backdropFilter !== 'none' ||
			(paint.position !== 'absolute' &&
				(root || paint.position !== 'static')) ||
			paint.float !== 'none' ||
			paint.perspective !== 'none' ||
			paint.transformStyle !== 'flat' ||
			(child.hasChildNodes() &&
				paint.display !== 'block' &&
				paint.display !== 'flex') ||
			paint.zIndex !== 'auto' ||
			paint.order !== '0' ||
			paint.clipPath !== 'none' ||
			paint.filter.includes('url(') ||
			!hasLocalLayers(maskImage ?? 'none') ||
			paint.clip !== 'auto' ||
			paint.offsetPath !== 'none'
		)
			return null;

		// Leave depth and back-face culling to the 3D renderer. A pure
		// translation along Z is flattened by the clip without perspective.
		if (
			paint.rotate.includes(' ') ||
			splitAtTopLevel(paint.scale, ' ').length > 2
		)
			return null;
		if (paint.transform.startsWith('matrix3d(')) {
			const matrix = new DOMMatrix(paint.transform);
			matrix.m41 = 0;
			matrix.m42 = 0;
			matrix.m43 = 0;
			if (!matrix.isIdentity) {
				// A single front-facing solid plane can be projected by the browser.
				// Multiple planes or hidden backfaces need depth sorting and culling.
				if (
					!root ||
					element.childNodes.length !== 1 ||
					child.hasChildNodes() ||
					!isPlainBox(child, paint) ||
					paint.backfaceVisibility !== 'visible' ||
					paint.filter !== 'none' ||
					getMaskImageValue(paint) ||
					paint.opacity !== '1' ||
					paint.mixBlendMode !== 'normal' ||
					group.background !== 'rgba(0, 0, 0, 0)'
				)
					return null;
				group.projected = true;
			}
		}

		// A transformed bounding rectangle loses the original box and pivot.
		// CSS offsets are local only when the clip is the containing block.
		const transformed =
			hasAnyTransformCssValue(paint) || paint.translate !== 'none';
		if (
			(transformed || (!root && paint.position === 'absolute')) &&
			(child.offsetParent !== element ||
				!paint.left.endsWith('px') ||
				!paint.top.endsWith('px'))
		)
			return null;
		// Preserve percentages and transform functions instead of rounding
		// the composed matrix to CSSOM serialization precision.
		const transform =
			paint.transform === 'none'
				? 'none'
				: (child.computedStyleMap?.().get('transform')?.toString() ??
					paint.transform);
		const bounds =
			parentRect && !transformed ? child.getBoundingClientRect() : null;
		const box = element.ownerDocument.createElementNS(
			'http://www.w3.org/1999/xhtml',
			'div',
		) as HTMLDivElement;
		Object.assign(box.style, {
			position: paint.position,
			display: paint.display,
			overflow: paint.overflow,
			flexDirection: paint.flexDirection,
			flexWrap: paint.flexWrap,
			alignItems: paint.alignItems,
			justifyContent: paint.justifyContent,
			alignSelf: paint.alignSelf,
			gap: paint.gap,
			flex: 'none',
			left:
				bounds && parentRect
					? `${bounds.left - parentRect.left}px`
					: paint.left,
			top:
				bounds && parentRect ? `${bounds.top - parentRect.top}px` : paint.top,
			width: bounds ? `${bounds.width}px` : paint.width,
			height: bounds ? `${bounds.height}px` : paint.height,
			boxSizing: bounds ? 'border-box' : paint.boxSizing,
			margin: bounds ? '0' : paint.margin,
			transform,
			transformOrigin: paint.transformOrigin,
			transformBox: paint.transformBox,
			rotate: paint.rotate,
			scale: paint.scale,
			translate: paint.translate,
			backgroundColor: paint.backgroundColor,
			backgroundImage: paint.backgroundImage,
			backgroundOrigin: paint.backgroundOrigin,
			backgroundSize: paint.backgroundSize,
			backgroundPosition: paint.backgroundPosition,
			backgroundRepeat: paint.backgroundRepeat,
			backgroundBlendMode: paint.backgroundBlendMode,
			padding: paint.padding,
			maskImage: paint.maskImage,
			maskRepeat: paint.maskRepeat,
			maskPosition: paint.maskPosition,
			maskSize: paint.maskSize,
			maskOrigin: paint.maskOrigin,
			maskClip: paint.maskClip,
			maskMode: paint.maskMode,
			filter: paint.filter,
			mixBlendMode: paint.mixBlendMode,
			opacity: paint.opacity,
			borderRadius: paint.borderRadius,
			borderTop: paint.borderTop,
			borderRight: paint.borderRight,
			borderBottom: paint.borderBottom,
			borderLeft: paint.borderLeft,
			boxShadow: paint.boxShadow,
			outline: paint.outline,
			outlineOffset: paint.outlineOffset,
		});

		if (child.hasChildNodes()) {
			if (
				Array.from(child.childNodes).every(
					(node) => node.nodeType === Node.TEXT_NODE,
				)
			) {
				copyTextStyle(box, paint);
				box.textContent = child.textContent;
				// Font selection must use the live element. Detached SVG descendants
				// have no computed font family.
				group.fontSources.push(child);
			} else {
				const nested = readBoxes(child, group, false);
				if (!nested) return null;
				box.append(...nested);
			}
		}

		if (maskImage) applyMaskComposite(box, getMaskComposite(paint));
		children.push(box);
	}

	return children;
};

const readInsetPaint = (
	element: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
): InsetPaint | null => {
	if (!isPlainBox(element, style)) return null;
	if (
		element.hasChildNodes() &&
		(style.overflow !== 'visible' || style.perspective !== 'none')
	)
		return null;
	const group: InsetPaint = {
		background: style.backgroundColor,
		children: [],
		fontSources: [],
		projected: false,
	};
	const children = readBoxes(element, group, true);
	if (!children) return null;
	group.children = children;
	return group;
};

export const getInsetPaint = (
	element: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
) =>
	element.hasChildNodes()
		? withScaffoldVisible(element, () => readInsetPaint(element, style))
		: readInsetPaint(element, style);
