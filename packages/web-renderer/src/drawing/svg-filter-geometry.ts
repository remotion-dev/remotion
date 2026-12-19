import {splitAtTopLevel} from './background-image-rect';

// Reject primitives with unmapped coordinate systems and animated subtrees.
const supportsRebasing = (
	primitive: Element,
): primitive is SVGElement & SVGFilterPrimitiveStandardAttributes => {
	if (primitive instanceof SVGFEMergeElement) {
		if (
			!Array.from(primitive.children).every(
				(node) =>
					node instanceof SVGFEMergeNodeElement && !node.childElementCount,
			)
		)
			return false;
	} else if (
		!(
			primitive instanceof SVGFEColorMatrixElement ||
			primitive instanceof SVGFEGaussianBlurElement ||
			primitive instanceof SVGFEOffsetElement ||
			primitive instanceof SVGFEFloodElement ||
			primitive instanceof SVGFECompositeElement ||
			primitive instanceof SVGFEBlendElement ||
			primitive instanceof SVGFEDropShadowElement
		) ||
		primitive.childElementCount > 0
	)
		return false;
	return (['x', 'y', 'width', 'height'] as const).every(
		(key) =>
			!primitive.hasAttribute(key) ||
			primitive[key].baseVal.unitType !== SVGLength.SVG_LENGTHTYPE_PERCENTAGE,
	);
};

// Canvas filter lengths use the filtered element's CSS pixel scale.
// The WebKit fallback without Canvas 2D filters uses unzoomed lengths.
export const getSvgFilterZoom = (element: Element) =>
	'filter' in CanvasRenderingContext2D.prototype
		? (element.currentCSSZoom ?? 1)
		: 1;

export const getSvgFilterGeometry = ({
	zoom = 1,
	filter,
	ownerDocument,
	width,
	height,
}: {
	filter: string;
	zoom?: number;
	ownerDocument: Document;
	width: number;
	height: number;
}) => {
	// Only color operations preserve the filter region on both sides of the
	// reference. Keep them in order so a leading filter sees the source alone.
	if (!filter.includes('url(')) return null;
	const operations = splitAtTopLevel(filter, ' ');
	const index = operations.findIndex((operation) =>
		operation.startsWith('url('),
	);
	if (
		index === -1 ||
		operations.some(
			(operation, i) =>
				i !== index &&
				!/^(?:brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)\([^()]*\)$/.test(
					operation,
				),
		)
	)
		return null;
	const match = /^url\(["']?([^"')]+)["']?\)$/.exec(operations[index]);
	if (!match) return null;
	let url: URL;
	try {
		url = new URL(match[1], ownerDocument.baseURI);
	} catch {
		return null;
	}

	const documentUrl = new URL(ownerDocument.URL);
	if (
		url.origin !== documentUrl.origin ||
		url.pathname !== documentUrl.pathname ||
		url.search !== documentUrl.search
	)
		return null;
	let id: string;
	try {
		id = decodeURIComponent(url.hash.slice(1));
	} catch {
		return null;
	}

	const element = ownerDocument.getElementById(id);
	if (
		!(element instanceof SVGFilterElement) ||
		element.hasAttribute('href') ||
		element.hasAttribute('xlink:href') ||
		element.primitiveUnits.baseVal !== SVGUnitTypes.SVG_UNIT_TYPE_USERSPACEONUSE
	)
		return null;
	const primitives = Array.from(element.children);
	if (!primitives.length || !primitives.every(supportsRebasing)) return null;
	const objectBoundingBox =
		element.filterUnits.baseVal ===
		SVGUnitTypes.SVG_UNIT_TYPE_OBJECTBOUNDINGBOX;
	const length = (value: SVGAnimatedLength, axis: number) =>
		value.baseVal.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE
			? (value.baseVal.valueInSpecifiedUnits / 100) * axis
			: objectBoundingBox
				? value.baseVal.value * axis
				: value.baseVal.value * zoom;
	const rect = new DOMRect(
		length(element.x, width),
		length(element.y, height),
		length(element.width, width),
		length(element.height, height),
	);
	if (rect.width <= 0 || rect.height <= 0) return null;
	return {element, primitives, rect, operations, index};
};

// Filter regions in WebKit are relative to the nearest transformed box.
// Measure after the transform walk has removed the matrices for capture.
export const getFilterOrigin = (bounds: DOMRect, root: Element | null) => {
	if (!root) return bounds;
	const rect = root.getBoundingClientRect();
	return new DOMRect(bounds.left - rect.left, bounds.top - rect.top);
};

// WebKit treats untransformed filter coordinates as page coordinates.
// A transformed layer establishes a local coordinate system instead.
export const localizeFilterRegion = (
	geometry: NonNullable<ReturnType<typeof getSvgFilterGeometry>>,
	origin: DOMRect | null,
) => {
	if (
		origin &&
		geometry.element.filterUnits.baseVal ===
			SVGUnitTypes.SVG_UNIT_TYPE_USERSPACEONUSE
	) {
		geometry.rect.x -= origin.left;
		geometry.rect.y -= origin.top;
	}
};

export const rebaseSvgFilter = ({
	primitiveOrigin,
	detached,
	geometry,
	scale,
	ownerDocument,
}: {
	primitiveOrigin: DOMRect | null;
	detached: boolean;
	geometry: NonNullable<ReturnType<typeof getSvgFilterGeometry>>;
	scale: number;
	ownerDocument: Document;
}) => {
	const {element, primitives, rect} = geometry;
	const left = Math.floor(rect.left * scale);
	const top = Math.floor(rect.top * scale);
	const width = Math.ceil(rect.right * scale) - left;
	const height = Math.ceil(rect.bottom * scale) - top;
	const clone = element.cloneNode(true) as SVGFilterElement;
	const id = `remotion-filter-${crypto.randomUUID()}`;
	clone.id = id;
	clone.setAttribute('filterUnits', 'userSpaceOnUse');
	clone.setAttribute('x', String(rect.left * scale - left));
	clone.setAttribute('y', String(rect.top * scale - top));
	clone.setAttribute('width', String(rect.width * scale));
	clone.setAttribute('height', String(rect.height * scale));
	clone.setAttribute(
		'color-interpolation-filters',
		getComputedStyle(element).colorInterpolationFilters,
	);
	for (let i = 0; i < primitives.length; i++) {
		const primitive = primitives[i];
		const target = clone.children[i] as SVGElement;
		const style = getComputedStyle(primitive);
		target.setAttribute(
			'color-interpolation-filters',
			style.colorInterpolationFilters,
		);
		if (
			primitive instanceof SVGFEFloodElement ||
			primitive instanceof SVGFEDropShadowElement
		) {
			target.style.floodColor = style.floodColor;
			target.style.floodOpacity = style.floodOpacity;
		}

		for (const key of ['x', 'y', 'width', 'height'] as const) {
			if (primitive.hasAttribute(key)) {
				const value = primitive[key].baseVal;
				const offset =
					key === 'x'
						? left + (primitiveOrigin?.left ?? 0) * scale
						: key === 'y'
							? top + (primitiveOrigin?.top ?? 0) * scale
							: 0;
				target.setAttribute(key, String(value.value * scale - offset));
			}
		}

		if (
			primitive instanceof SVGFEGaussianBlurElement ||
			primitive instanceof SVGFEDropShadowElement
		)
			target.setAttribute(
				'stdDeviation',
				`${primitive.stdDeviationX.baseVal * scale} ${primitive.stdDeviationY.baseVal * scale}`,
			);
		if (
			primitive instanceof SVGFEOffsetElement ||
			primitive instanceof SVGFEDropShadowElement
		) {
			target.setAttribute('dx', String(primitive.dx.baseVal * scale));
			target.setAttribute('dy', String(primitive.dy.baseVal * scale));
		}
	}

	const svg = ownerDocument.createElementNS(
		'http://www.w3.org/2000/svg',
		'svg',
	);
	svg.setAttribute('width', '0');
	svg.setAttribute('height', '0');
	svg.style.position = 'absolute';
	svg.append(clone);
	if (!detached) ownerDocument.body.append(svg);
	return {
		clone,
		filter: geometry.operations
			.map((operation, i) => (i === geometry.index ? `url(#${id})` : operation))
			.join(' '),
		left,
		top,
		width,
		height,
		[Symbol.dispose]: () => svg.remove(),
	};
};
