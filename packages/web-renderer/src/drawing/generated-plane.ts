import {
	resolveLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {decorationTransform, hasGeneratedBoxes} from './generated-boxes';
import {supportsProjectedGroups} from './has-hard-image-edges';
import {hasPlainBoxPaint, isPlainBox} from './opacity';
import {drawRoundedFill} from './rounded-fill';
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
			!hasPlainBoxPaint(element, box) ||
			!/^\d+(?:\.\d+)?px$/.test(box.borderRadius) ||
			box.filter !== 'none' ||
			box.opacity !== '1' ||
			box.mixBlendMode !== 'normal' ||
			box.maskImage !== 'none' ||
			box.margin !== '0px' ||
			box.padding !== '0px' ||
			box.rotate !== 'none' ||
			box.offsetPath !== 'none' ||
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
		const local = decorationTransform(box);
		if (box.translate !== 'none') {
			const [dx, dy, dz] = splitAtTopLevel(box.translate, ' ');
			// With zero border and padding the two transform boxes coincide.
			local.preMultiplySelf(
				new DOMMatrix().translate(
					resolveLengthPercentage({value: dx, percentageBasis: width}),
					dy
						? resolveLengthPercentage({value: dy, percentageBasis: height})
						: 0,
					dz ? parseFloat(dz) : 0,
				),
			);
		}

		// Rasterize the scaled face at its used size before the host projects
		// it. Upscaling an already padded texture also scales its edge samples.
		const radius = parseFloat(box.borderRadius);
		const {m11: sx, m22: sy, m33: sz, m41: tx, m42: ty, m43: tz} = local;
		if (
			!tz ||
			(radius > 0 &&
				(sx !== 1 ||
					sy !== 1 ||
					!['', 'round', 'superellipse(1)'].includes(
						box.getPropertyValue('corner-shape'),
					))) ||
			sx <= 0 ||
			sy <= 0 ||
			sz <= 0 ||
			local.m12 ||
			local.m13 ||
			local.m14 ||
			local.m21 ||
			local.m23 ||
			local.m24 ||
			local.m31 ||
			local.m32 ||
			local.m34 ||
			local.m44 !== 1
		)
			return null;
		const [ox, oy, oz = 0] = box.transformOrigin.split(' ').map(parseFloat);
		const projected = matrix.translate(
			tx + (1 - sx) * ox,
			ty + (1 - sy) * oy,
			tz + (1 - sz) * oz,
		);
		// Outside Chromium, paint a front-facing rectangular plane directly when
		// every corner has the same positive homogeneous coordinate.
		const direct = !/Chrome\/|Chromium\//.test(navigator.userAgent);
		if (
			direct &&
			(radius ||
				projected.b ||
				projected.c ||
				projected.m14 ||
				projected.m24 ||
				projected.m44 <= 0)
		)
			return null;
		return {
			direct,
			matrix: projected,
			dimensions: new DOMRect(
				bounds.x + x,
				bounds.y + y,
				width * sx,
				height * sy,
			),
			element,
			box,
			radius,
			color: box.backgroundColor,
			in3DGroup: true,
		};
	});
};

// Before Chrome 161, software compositing could sample transparent
// allocation padding beyond the right and bottom of a render pass.
// Extend the top and left edges to emulate clamping on those sides.
export const drawPaddedPlane = async (
	context: OffscreenCanvasRenderingContext2D,
	{
		matrix,
		dimensions,
		color,
		radius,
		element,
		box,
	}: NonNullable<ReturnType<typeof generatedPlane>>,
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
		height > 8190
	)
		return false;
	const clampEdges = supportsProjectedGroups(navigator.userAgent);
	// Keep normalized texture coordinates exact at rounded corners in software.
	const padded = (size: number) =>
		radius && !clampEdges ? 2 ** Math.ceil(Math.log2(size + 2)) : size + 2;
	const w = padded(width);
	const h = padded(height);
	if (w * h > 16777216) return false;
	const layer = new OffscreenCanvas(w, h);
	try {
		const source = layer.getContext('2d');
		if (!source) return false;
		source.fillStyle = color;
		if (radius) {
			const r = Math.min(radius, width / 2, height / 2);
			const corner = {horizontal: r, vertical: r};
			if (
				!(await drawRoundedFill({
					rasterState: null,
					textMask: false,
					paintOutline: true,
					slices: null,
					filtered: null,
					ctx: source,
					element,
					style: box,
					rect: new DOMRect(1, 1, width, height),
					corners: {
						topLeft: corner,
						topRight: corner,
						bottomLeft: corner,
						bottomRight: corner,
					},
				}))
			)
				return false;
			source.drawImage(layer, 1, 1, width, 1, 1, 0, width, 1);
			source.drawImage(layer, 1, 0, 1, height + 1, 0, 0, 1, height + 1);
			if (clampEdges) {
				source.drawImage(
					layer,
					0,
					height,
					width + 1,
					1,
					0,
					height + 1,
					width + 1,
					1,
				);
				source.drawImage(
					layer,
					width,
					0,
					1,
					height + 2,
					width + 1,
					0,
					1,
					height + 2,
				);
			}
		} else source.fillRect(0, 0, width + 1, height + 1);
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
