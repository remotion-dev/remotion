import {
	resolveLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {hasGeneratedBoxes} from './generated-boxes';
import {makeDOMMatrix} from './make-dom-matrix';
import {isPlainBox} from './opacity';
import {withScaffoldVisible} from './with-scaffold-visible';

// A translated decoration has its own plane. Project it before the host
// becomes a flat image so its depth still affects screen position.
export const generatedPlane = (
	element: HTMLDivElement,
	host: CSSStyleDeclaration,
	bounds: DOMRect,
	matrix: DOMMatrix,
) => {
	if (
		!/Chrome\/|Chromium\//.test(navigator.userAgent) ||
		host.filter !== 'none' ||
		host.maskImage !== 'none' ||
		host.mixBlendMode !== 'normal' ||
		host.writingMode !== 'horizontal-tb' ||
		!isPlainBox(element, host) ||
		host.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
		host.perspective !== 'none' ||
		element.currentCSSZoom !== 1 ||
		!hasGeneratedBoxes(element)
	)
		return null;
	return withScaffoldVisible(element, () => {
		const boxes = ['::before', '::after']
			.map((selector) => getComputedStyle(element, selector))
			.filter(
				(candidate) =>
					candidate.display !== 'none' &&
					candidate.content !== 'none' &&
					candidate.content !== 'normal',
			);
		if (boxes.length !== 1) return null;
		const [box] = boxes;
		if (
			box.zoom !== '1' ||
			box.clip !== 'auto' ||
			box.content !== '""' ||
			box.position !== 'absolute' ||
			box.visibility !== 'visible' ||
			!isPlainBox(element, box) ||
			box.filter !== 'none' ||
			box.opacity !== '1' ||
			box.mixBlendMode !== 'normal' ||
			box.maskImage !== 'none' ||
			box.margin !== '0px' ||
			box.padding !== '0px' ||
			box.rotate !== 'none' ||
			box.scale !== 'none' ||
			box.backfaceVisibility !== 'visible' ||
			!box.backgroundColor.startsWith('rgb(') ||
			(box.transform === 'none' && box.translate === 'none')
		)
			return null;
		const sizes = [box.left, box.top, box.width, box.height];
		if (!sizes.every((value) => value.endsWith('px'))) return null;
		const [x, y, width, height] = sizes.map(parseFloat);
		if (
			x < 0 ||
			y < 0 ||
			x + width > bounds.width ||
			y + height > bounds.height
		)
			return null;
		const local =
			box.transform === 'none' ? new DOMMatrix() : makeDOMMatrix(box.transform);
		if (box.translate !== 'none') {
			const [tx, ty, tz] = splitAtTopLevel(box.translate, ' ');
			// With zero border and padding the two transform boxes coincide.
			local.preMultiplySelf(
				new DOMMatrix().translate(
					resolveLengthPercentage({value: tx, percentageBasis: width}),
					ty
						? resolveLengthPercentage({value: ty, percentageBasis: height})
						: 0,
					tz ? parseFloat(tz) : 0,
				),
			);
		}

		if (
			!local.m43 ||
			!local.translate(-local.m41, -local.m42, -local.m43).isIdentity
		)
			return null;
		return {
			matrix: matrix.multiply(local),
			dimensions: new DOMRect(bounds.x + x, bounds.y + y, width, height),
			color: box.backgroundColor,
			in3DGroup: true,
		};
	});
};

// Before Chrome 161, software compositing could sample transparent
// allocation padding beyond the right and bottom of a render pass.
// Extend the top and left edges to emulate clamping on those sides.
export const drawPaddedPlane = (
	context: OffscreenCanvasRenderingContext2D,
	{matrix, dimensions, color}: NonNullable<ReturnType<typeof generatedPlane>>,
	parentRect: DOMRect,
) => {
	const {width, height} = dimensions;
	if (
		matrix.m14 ||
		matrix.m24 ||
		matrix.m44 !== 1 ||
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		width <= 0 ||
		height <= 0 ||
		width > 8190 ||
		height > 8190 ||
		(width + 2) * (height + 2) > 16777216
	)
		return false;
	const layer = new OffscreenCanvas(width + 2, height + 2);
	try {
		const source = layer.getContext('2d');
		if (!source) return false;
		source.fillStyle = color;
		source.fillRect(0, 0, width + 1, height + 1);
		const pattern = context.createPattern(layer, 'repeat');
		if (!pattern) return false;
		context.save();
		try {
			context.setTransform(
				matrix.a,
				matrix.b,
				matrix.c,
				matrix.d,
				matrix.e - parentRect.x,
				matrix.f - parentRect.y,
			);
			context.translate(dimensions.x - 1, dimensions.y - 1);
			context.fillStyle = pattern;
			context.fillRect(1, 1, width, height);
			return true;
		} finally {
			context.restore();
		}
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};
