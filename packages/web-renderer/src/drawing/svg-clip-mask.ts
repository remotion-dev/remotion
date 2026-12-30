import {splitAtTopLevel} from './background-image-rect';
import {
	getClipTemplate,
	getClipTextPath,
	getInnerClip,
	hasGeometryBox,
} from './clip-path';
import type {InsetPaint} from './inset-paint';
import {appendResourceDefs, createNativeMaskSvg} from './native-mask-svg';
import {setSvgStyle} from './set-svg-style';
import {svgInheritedEffects} from './svg-inherited-effects';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';
import {withScaffoldVisible} from './with-scaffold-visible';

const createCssClipDrawable = ({
	element,
	clipPath,
	fill,
	...layout
}: Omit<Parameters<typeof createNativeMaskSvg>[0], 'paintCapturePadding'> & {
	clipPath: string;
	element: Element;
	fill: InsetPaint | null;
}) => {
	const {svg, target} = createNativeMaskSvg({
		...layout,
		paintCapturePadding: null,
	});
	if (fill !== null) {
		target.replaceChildren(...fill.children);
		target.style.backgroundColor = fill.background;
	}

	if (hasGeometryBox(clipPath)) {
		const style = getComputedStyle(element);
		// Keep the painted layer in border-box coordinates. The wrapper
		// supplies the reference box without resizing or shifting the paint.
		const box = target.cloneNode(false) as HTMLDivElement;
		Object.assign(box.style, {
			clipPath,
			boxSizing: 'border-box',
			borderStyle: 'solid',
			borderColor: 'transparent',
			borderWidth: style.borderWidth,
			padding: style.padding,
			borderRadius: !clipPath.includes('(') ? style.borderRadius : '',
			backgroundColor: 'transparent',
		});
		target.replaceWith(box);
		box.append(target);
		target.style.left = '-' + style.borderLeftWidth;
		target.style.top = '-' + style.borderTopWidth;
	} else target.style.clipPath = clipPath;
	return turnSvgIntoDrawable(svg, fill?.fontSources ?? null, null);
};

// The mask is serialized separately, outside the SVG's stylesheet and
// inherited font context. Retain text positioning attributes on the clone.
const copyClipText = (
	original: SVGTextElement | SVGUseElement,
	child: SVGElement,
) => {
	const copies = [
		child,
		...child.querySelectorAll<SVGElement>('tspan, textPath'),
	];
	for (const [index, source] of [
		original,
		...original.querySelectorAll<SVGElement>('tspan, textPath'),
	].entries()) {
		const computed = getComputedStyle(source);
		for (const property of [
			'font-family',
			'font-size',
			'font-style',
			'font-weight',
			'font-stretch',
			'font-variant',
			'font-kerning',
			'font-feature-settings',
			'font-variation-settings',
			'letter-spacing',
			'word-spacing',
			'text-anchor',
			'dominant-baseline',
			'alignment-baseline',
			'baseline-shift',
			'text-rendering',
			'text-transform',
			'writing-mode',
			'text-orientation',
			'direction',
			'unicode-bidi',
			'white-space',
			'visibility',
			'display',
		]) {
			copies[index].style.setProperty(
				property,
				computed.getPropertyValue(property),
				'important',
			);
		}
	}
};

const copyGeometry = (original: SVGElement, child: SVGElement) => {
	const style = getComputedStyle(original);
	// Styles outside the cloned clip (including sibling style elements)
	// no longer match. Keep the transform in the original coordinate system.
	for (const property of [
		'transform',
		'transform-origin',
		'transform-box',
		'translate',
		'rotate',
		'scale',
	]) {
		const value = style.getPropertyValue(property);
		if (value) child.style.setProperty(property, value, 'important');
	}

	const geometry =
		original instanceof SVGPathElement
			? ['d']
			: original instanceof SVGUseElement
				? ['x', 'y']
				: original instanceof SVGRectElement
					? ['x', 'y', 'width', 'height', 'rx', 'ry']
					: original instanceof SVGCircleElement
						? ['cx', 'cy', 'r']
						: original instanceof SVGEllipseElement
							? ['cx', 'cy', 'rx', 'ry']
							: [];
	for (const property of geometry) {
		child.style.setProperty(
			property,
			style.getPropertyValue(property),
			'important',
		);
	}
};

// Keep the original resource viewport and let the native HTML clipping driver
// interpret its geometry, visibility and reflected contours.
// The filter capture temporarily changes the root's inline style. Selectors
// such as svg:not([style]) must still match when copying the clip's geometry.
const restoreClipSelectors = (root: SVGSVGElement | null) => {
	if (!root) return null;
	const inherited = svgInheritedEffects.get(root);
	if (!inherited) return null;
	const previous = root.getAttribute('style');
	setSvgStyle(root, inherited.rootStyle);
	return {[Symbol.dispose]: () => setSvgStyle(root, previous)};
};

export const createSvgClipMask = ({
	transform,
	element,
	zoom: cssZoom,
	fill,
	resource,
	maskRect,
	precomposeRect,
	referenceRect,
	width,
	height,
	scale,
}: {
	transform: DOMMatrix | null;
	element: Element;
	zoom: number | null;
	resource: SVGClipPathElement | string;
	fill: InsetPaint | null;
	maskRect: DOMRect;
	precomposeRect: DOMRect;
	referenceRect: DOMRect;
	width: number;
	height: number;
	scale: number;
}) => {
	if (typeof resource === 'string') {
		const zoom = cssZoom ?? 1;
		// The CSS clip retains its authored lengths. Convert measured bounds
		// back to layout coordinates and apply zoom once on the mask viewport.
		const toLayout = (rect: DOMRect) =>
			zoom === 1
				? rect
				: new DOMRect(
						rect.x / zoom,
						rect.y / zoom,
						rect.width / zoom,
						rect.height / zoom,
					);

		return createCssClipDrawable({
			transform: transform?.scale(zoom) ?? null,
			element,
			ownerDocument: element.ownerDocument,
			maskRect: toLayout(maskRect),
			precomposeRect: toLayout(precomposeRect),
			referenceRect: toLayout(referenceRect),
			width,
			height,
			scale: scale * zoom,
			clipPath: resource,
			fill,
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
		transform: null,
		ownerDocument: resource.ownerDocument,
		paintCapturePadding: null,
		maskRect: scaleRect(maskRect),
		precomposeRect: scaleRect(precomposeRect),
		referenceRect: scaleRect(referenceRect),
		width,
		height,
		scale: 1,
	});

	using _selectors = restoreClipSelectors(resource.ownerSVGElement);
	const clip = resource.cloneNode(true) as SVGClipPathElement;
	clip.id = 'remotion-svg-clip';
	copyGeometry(resource, clip);
	const scaleClip = (
		source: SVGClipPathElement,
		destination: SVGClipPathElement,
	) => {
		if (
			source.clipPathUnits.animVal ===
			SVGUnitTypes.SVG_UNIT_TYPE_OBJECTBOUNDINGBOX
		)
			return;
		const factor = scale * (cssZoom ?? 1);
		if (factor === 1) return;
		// Use the individual scale property so the SVG transform attribute
		// survives even when the computed transform is 'none'. Scale the
		// origin and translation with the geometry.
		const {
			scale: authoredScale,
			transformOrigin,
			translate,
		} = getComputedStyle(source);
		const [x, y = x, z = ''] =
			authoredScale === 'none' ? ['1'] : splitAtTopLevel(authoredScale, ' ');
		const origin = splitAtTopLevel(transformOrigin, ' ');
		const offset = translate === 'none' ? [] : splitAtTopLevel(translate, ' ');
		const shift = [0, 1].map(
			(axis) =>
				`calc(${offset[axis] || '0px'} * ${factor} + ${origin[axis] || '0px'} * ${factor - 1})`,
		);
		destination.style.setProperty('translate', shift.join(' '), 'important');
		destination.style.setProperty(
			'scale',
			`calc(${x} * ${factor}) calc(${y} * ${factor}) ${z}`,
			'important',
		);
	};

	scaleClip(resource, clip);
	const defs = resource.ownerDocument.createElementNS(namespace, 'defs');
	const innerClips = new Map<SVGClipPathElement, string>();
	const templates = new Map<SVGGeometryElement | SVGTextElement, SVGElement>();
	const localDefinition = (template: SVGGeometryElement | SVGTextElement) => {
		const existing = templates.get(template);
		if (existing) return existing;
		const id = `remotion-clip-shape-${templates.size}`;

		const shape = template.cloneNode(
			template instanceof SVGTextElement,
		) as SVGElement;
		shape.id = id;
		templates.set(template, shape);
		copyGeometry(template, shape);
		shape.style.display = getComputedStyle(template).display;
		defs.appendChild(shape);
		return shape;
	};

	const copyTextPaths = (source: SVGTextElement, copy: SVGElement) => {
		const paths = copy.querySelectorAll('textPath');
		for (const [index, original] of source
			.querySelectorAll('textPath')
			.entries()) {
			const path = getClipTextPath(original);
			paths[index].removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
			paths[index].removeAttribute('href');
			if (path)
				paths[index].setAttribute('href', '#' + localDefinition(path).id);
		}
	};

	const originals = Array.from(resource.children);
	const textSources = originals.filter(
		(node): node is SVGTextElement => node instanceof SVGTextElement,
	);
	withScaffoldVisible(resource, () => {
		const copyInnerClip = (inner: SVGClipPathElement, id: string) => {
			const copy = inner.cloneNode(true) as SVGClipPathElement;
			copy.id = id;
			copyGeometry(inner, copy);
			for (const [index, shape] of Array.from(inner.children).entries()) {
				const copiedShape = copy.children[index] as SVGElement;
				copyGeometry(shape as SVGElement, copiedShape);
				const computed = getComputedStyle(shape);
				copiedShape.style.clipRule = computed.clipRule;
				copiedShape.style.visibility = computed.visibility;
				copiedShape.style.display = computed.display;
			}

			defs.appendChild(copy);
			return copy;
		};

		const containerClip = getInnerClip(
			resource,
			getComputedStyle(resource).clipPath,
		);
		if (containerClip) {
			// Intersect the two clips in the target's coordinates. Nesting the
			// definitions can apply the outer clip's transform to both paths.
			const copy = copyInnerClip(containerClip, 'remotion-container-clip');
			scaleClip(containerClip, copy);
			clip.style.setProperty('clip-path', 'none', 'important');
			const wrapper = target.cloneNode(false) as HTMLDivElement;
			wrapper.style.clipPath = `url(#${copy.id})`;
			target.replaceWith(wrapper);
			wrapper.appendChild(target);
			target.style.left = '0';
			target.style.top = '0';
		}

		for (let i = 0; i < originals.length; i++) {
			const original = originals[i] as SVGElement;
			const style = getComputedStyle(original);
			const child = clip.children[i] as SVGElement;
			child.style.clipRule = style.clipRule;
			child.style.display = style.display;
			child.style.visibility = style.visibility;
			copyGeometry(original, child);
			if (original instanceof SVGTextElement) {
				copyClipText(original, child);
				copyTextPaths(original, child);
			}

			const inner = getInnerClip(original, style.clipPath);
			if (inner) {
				let id = innerClips.get(inner);
				if (!id) {
					id = `remotion-inner-clip-${innerClips.size}`;
					copyInnerClip(inner, id);
					innerClips.set(inner, id);
				}

				child.style.setProperty('clip-path', `url(#${id})`, 'important');
			}

			if (original instanceof SVGUseElement) {
				const template = getClipTemplate(original);
				child.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
				child.removeAttribute('href');
				if (!template) continue;
				// Keep instance offsets and transforms on the use. Its source is outside
				// the isolated mask, so give each referenced shape a local definition.
				const definition = localDefinition(template);
				if (template instanceof SVGTextElement) {
					// The text template inherits from each use, not its parent in defs.
					copyClipText(original, child);
					copyTextPaths(template, definition);
					textSources.push(template);
				}

				child.setAttribute('href', '#' + definition.id);
			}
		}
	});

	if (fill) {
		target.replaceChildren(...fill.children);
		target.style.backgroundColor = fill.background;
	}

	target.style.clipPath = 'url(#remotion-svg-clip)';

	defs.appendChild(clip);
	appendResourceDefs(svg, defs, resource.ownerSVGElement);

	return turnSvgIntoDrawable(
		svg,
		textSources.length
			? [...(fill?.fontSources ?? []), ...textSources]
			: (fill?.fontSources ?? null),
		null,
	);
};

// WebKit uses different edge coverage for curves on accelerated canvases.
// Rasterize the fill on a readback surface and keep its horizontal origin.
// Rebasing a rotated ellipse can change the coverage of a boundary pixel.
export const drawWebKitClipFill = ({
	context,
	image,
	left,
	top,
}: {
	context: OffscreenCanvasRenderingContext2D;
	image: HTMLImageElement;
	left: number;
	top: number;
}) => {
	const {width, height} = image;
	if (
		!Number.isInteger(left) ||
		!Number.isInteger(top) ||
		left < 0 ||
		left + width > 16384 ||
		height > 16384 ||
		(left + width) * height > 16 * 1024 ** 2
	)
		return false;
	const surface = new OffscreenCanvas(left + width, height);
	try {
		const raster = surface.getContext('2d', {willReadFrequently: true});
		if (!raster) return false;
		raster.drawImage(image, left, 0);
		context.drawImage(
			surface,
			left,
			0,
			width,
			height,
			left,
			top,
			width,
			height,
		);
		return true;
	} finally {
		surface.width = 0;
		surface.height = 0;
	}
};
