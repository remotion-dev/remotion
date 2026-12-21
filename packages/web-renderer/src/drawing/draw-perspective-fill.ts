import type {InternalState} from '../internal-state';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {getPreTransformRect, visibleSource} from './get-pretransform-rect';
import {hasHardImageEdges} from './has-hard-image-edges';
import type {ProjectedPanel} from './projected-fill';
import {roundToExpandRect} from './round-to-expand-rect';
import {splitPolygon} from './sort-planes';
import {transformDOMRect} from './transform-rect-with-matrix';

// In accelerated Chromium the far edges of a projected layer clip
// snap down within 1/32 of a layer pixel. Keeping one extra column or
// row moves the antialiasing ramp beyond the viewport. The near edges
// still round down even when just shy of an integer.
const layerEnd = (edge: number, limit: number) => {
	if (edge >= limit) return Math.ceil(Math.fround(edge));
	const value = Math.fround(edge);
	const start = Math.floor(value);
	return value - start < 1 / 32 ? start : Math.ceil(value);
};

const layerBounds = (rect: DOMRect, source: DOMRect) => {
	const left = Math.floor(Math.fround(rect.left));
	const top = Math.floor(Math.fround(rect.top));
	return new DOMRect(
		left,
		top,
		layerEnd(rect.right, source.right) - left,
		layerEnd(rect.bottom, source.bottom) - top,
	);
};

// First bound the layer by the inverse viewport. Its projected integer
// bounds then limit the render pass. A tilted layer can lose additional
// rows or columns in this second step when the first crop moved a corner.
const cropGroup = (source: DOMRect, matrix: DOMMatrix, viewport: DOMRect) => {
	// The inverse scale guard limits texture allocation. A solid face needs
	// no texture, so intersect its finite source with the viewport directly
	// if the inverse would discard a highly compressed plane. A singular
	// 3D matrix suppresses generated faces even when their 2D area survives.
	const crop = (clipRect: DOMRect, rect: DOMRect) =>
		getPreTransformRect(clipRect, matrix, rect) ??
		(matrix.m14 === 0 &&
		matrix.m24 === 0 &&
		Number.isFinite(matrix.inverse().m11)
			? visibleSource(rect, clipRect, matrix)
			: null);
	const visible = crop(viewport, source);
	if (!visible) return null;

	const layer = getNarrowerRect({
		firstRect: source,
		secondRect: layerBounds(visible, source),
	});
	if (layer.width <= 0 || layer.height <= 0) return null;
	const target = getNarrowerRect({
		firstRect: viewport,
		secondRect: roundToExpandRect(transformDOMRect({rect: layer, matrix})),
	});
	if (target.width <= 0 || target.height <= 0) return null;
	const pass = crop(target, layer);
	if (!pass) return null;

	const bounds = getNarrowerRect({
		firstRect: layer,
		secondRect: layerBounds(pass, layer),
	});
	return bounds.width > 0 && bounds.height > 0 ? bounds : null;
};

// A preserve-3d group uses an image render pass. Rasterize coverage
// separately and composite it as a pattern so Skia rounds foreground and
// backdrop independently. A direct solid fill rounds the combined color.
const drawSoftwareGroup = (
	context: OffscreenCanvasRenderingContext2D,
	path: Path2D,
	corners: {x: number; y: number}[],
	color: string,
) => {
	const xs = corners.map((p) => p.x);
	const ys = corners.map((p) => p.y);
	// Keep viewport coordinates for clipped edges. Translating a clipped
	// path before Skia cuts it at the viewport changes subpixel coverage.
	const clipped = corners.some(
		({x, y}) =>
			x < 0 || y < 0 || x > context.canvas.width || y > context.canvas.height,
	);
	const left = clipped ? 0 : Math.floor(Math.min(...xs));
	const top = clipped ? 0 : Math.floor(Math.min(...ys));
	const width =
		Math.min(context.canvas.width, Math.ceil(Math.max(...xs))) - left;
	const height =
		Math.min(context.canvas.height, Math.ceil(Math.max(...ys))) - top;
	if (width <= 0 || height <= 0) return true;

	const layer = new OffscreenCanvas(width, height);
	try {
		const ctx = layer.getContext('2d');
		if (!ctx) return false;
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, width, height);
		ctx.translate(-left, -top);
		// A constant gradient takes the shader coverage path instead of
		// the optimized solid-color blitter.
		const coverage = ctx.createLinearGradient(0, 0, width, 0);
		coverage.addColorStop(0, 'white');
		coverage.addColorStop(1, 'white');
		ctx.globalCompositeOperation = 'destination-in';
		ctx.fillStyle = coverage;
		ctx.fill(path);
		const pattern = context.createPattern(layer, 'no-repeat');
		if (!pattern) return false;
		context.translate(left, top);
		context.fillStyle = pattern;
		context.fillRect(0, 0, width, height);
		return true;
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

// Under perspective a solid rectangle projects to a quadrilateral.
// Chromium smooths each outer edge like a transformed rectangle. Projecting
// a texture through WebGL instead quantizes coverage to its MSAA samples.
export const drawPerspectiveFill = async ({
	panels,
	opacity,
	in3DGroup,
	projectedFill,
	context,
	matrix,
	dimensions,
	parentRect,
	scale,
	color,
}: {
	in3DGroup: boolean;
	opacity: number;
	panels: ProjectedPanel[] | null;
	projectedFill: InternalState['projectedFill'];
	context: OffscreenCanvasRenderingContext2D;
	matrix: DOMMatrix;
	dimensions: DOMRect;
	parentRect: DOMRect;
	scale: number;
	color: string;
}) => {
	// Expanding the edges of an empty source box for antialiasing
	// would paint a line at fractional positions, even for a single face.
	if (dimensions.width === 0 || dimensions.height === 0) return true;

	// Only the two-strip fallback requires parallel sides.
	// Software Chromium can paint the entire projected quadrilateral.
	const vertical = matrix.m24 !== 0;
	const software = hasHardImageEdges();
	const {left, right, top, bottom} = dimensions;
	// Match software Chrome by mapping layer-local corners with single-precision
	// products and a rounded reciprocal. A double-precision divide can
	// move an edge across a subpixel boundary before path rasterization.
	const local = software
		? DOMMatrix.fromFloat32Array(matrix.translate(left, top).toFloat32Array())
		: null;
	const points = [
		[left, top],
		[right, top],
		[left, bottom],
		[right, bottom],
	].map(([x, y]) => {
		if (!local) return matrix.transformPoint({x, y});
		const {fround} = Math;
		const dot = (mx: number, my: number, offset: number) =>
			fround(fround(fround(mx * (x - left)) + fround(my * (y - top))) + offset);
		return {
			x: dot(local.a, local.c, local.e),
			y: dot(local.b, local.d, local.f),
			w: dot(local.m14, local.m24, local.m44),
		};
	});
	if (points.some((p) => p.w <= 0)) return false;
	const corners = points.map((p) => {
		const project = (value: number) =>
			software ? Math.fround(value * Math.fround(1 / p.w)) : value / p.w;
		return {
			x: (project(p.x) - parentRect.x) * scale,
			y: (project(p.y) - parentRect.y) * scale,
		};
	});
	// Near the perspective horizon even a small input can project far
	// beyond the viewport. Keep using the texture path for those planes.
	const {width, height} = context.canvas;
	const oversized = !corners.every(
		(p) => Math.abs(p.x) <= 2 * width && Math.abs(p.y) <= 2 * height,
	);
	if (oversized && (software || !in3DGroup)) return false;
	const [a, b, c, d] = corners;
	const paintPath = () => {
		const path = new Path2D();
		let polygon = [a, b, d, c].map(({x, y}) => [x, y]);
		if (oversized) {
			// Keep near-horizon coordinates out of Path2D. Leave a pixel
			// beyond each canvas edge so clipping adds no visible seam.
			for (const [axis, limit] of [width, height].entries()) {
				polygon = splitPolygon(
					polygon,
					polygon.map((p) => p[axis] + 1),
				).front;
				polygon = splitPolygon(
					polygon,
					polygon.map((p) => limit + 1 - p[axis]),
				).front;
			}
		}

		for (const [x, y] of polygon) path.lineTo(x, y);
		path.closePath();
		context.save();
		try {
			context.resetTransform();
			if (opacity < 1) context.globalAlpha *= Math.floor(opacity * 255) / 255;
			if (software && in3DGroup)
				return drawSoftwareGroup(context, path, corners, color);
			context.fillStyle = color;
			context.fill(path);
		} finally {
			context.restore();
		}

		return true;
	};

	const parallel = vertical
		? matrix.m14 === 0 && matrix.b === 0
		: matrix.c === 0;
	// The two edges of an almost edge-on rotation can fall within a single
	// pixel. Splitting parallel sides into strips loses their joint coverage.
	const constantW = matrix.m14 === 0 && matrix.m24 === 0;
	if (!software && (!parallel || in3DGroup || opacity < 1 || constantW)) {
		const transform = new DOMMatrix()
			.scale(scale, scale)
			.translate(-parentRect.x, -parentRect.y)
			.multiply(matrix)
			.translate(left, top);
		const determinant =
			transform.a *
				(transform.d * transform.m44 - transform.f * transform.m24) -
			transform.c *
				(transform.b * transform.m44 - transform.f * transform.m14) +
			transform.e * (transform.b * transform.m24 - transform.d * transform.m14);
		if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-6)
			return false;
		let sampleThinStrip = false;
		let bounds = new DOMRect(0, 0, dimensions.width, dimensions.height);
		// Chromium crops preserve-3d render passes to whole layer pixels
		// before projecting them. Direct fills retain their original edges.
		if (
			in3DGroup &&
			corners.some((p) => p.x < 0 || p.y < 0 || p.x > width || p.y > height)
		) {
			const clipped = cropGroup(
				bounds,
				transform,
				new DOMRect(0, 0, width, height),
			);
			if (!clipped) return true;
			bounds = clipped;
			// A corner outside the guard can disappear during layer clipping.
			const projected = transformDOMRect({rect: bounds, matrix: transform});
			// A clipped wall can be just one layer pixel wide or project to
			// less than one device pixel. Its opposing edge ramps overlap.
			sampleThinStrip =
				Math.min(
					bounds.width,
					bounds.height,
					projected.width,
					projected.height,
				) <= 1;
			if (oversized) {
				if (
					projected.left < -2 * width ||
					projected.top < -2 * height ||
					projected.right > 2 * width ||
					projected.bottom > 2 * height
				)
					return opacity < 1 && paintPath();
			}
		}

		// Crop first. Normalizing earlier can trip the inverse scale limit
		// in getPreTransformRect() and discard a visible sliver.
		// A front-facing plane has a constant perspective divisor. Project
		// it in layer-local coordinates before converting the edges to float32.
		if (constantW && transform.m44 !== 1 && transform.m44 > 0) {
			const factor = 1 / transform.m44;
			transform.a *= factor;
			transform.b *= factor;
			transform.c *= factor;
			transform.d *= factor;
			transform.e *= factor;
			transform.f *= factor;
			transform.m44 = 1;
		}

		const panel = {
			matrix: transform,
			dimensions: bounds,
			sampleThinStrip,
			opacity,
			color,
		};
		if (panels) {
			panels.push(panel);
			return true;
		}

		// An ancestor filter must act on the projected face, not the whole
		// WebGPU surface. Use the affine fallback for filtered translucent faces.
		const painted =
			context.filter === 'none' && (await projectedFill.draw(context, [panel]));
		// Paint the same snapped orthographic plane used to
		// split the group. A texture of the unsnapped box can cross at a
		// different depth. No perspective divide is needed for this affine map.
		if (
			!painted &&
			opacity < 1 &&
			transform.m14 === 0 &&
			transform.m24 === 0 &&
			transform.m44 === 1
		) {
			context.save();
			try {
				context.setTransform(
					transform.a,
					transform.b,
					transform.c,
					transform.d,
					transform.e,
					transform.f,
				);
				context.globalAlpha *= Math.floor(opacity * 255) / 255;
				context.fillStyle = color;
				context.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
			} finally {
				context.restore();
			}

			return true;
		}

		// A texture of the original box would move the depth crossing back
		// off the snapped plane. Use one path when we cannot split the fill
		// into parallel strips, or when a filter would expose the seam.
		if (painted) return true;
		if (oversized) return opacity < 1 && paintPath();
		if (!parallel && opacity === 1) return false;
		if (matrix.m14 === 0 && matrix.m24 === 0) return false;
	}

	if (software || (opacity < 1 && (!parallel || context.filter !== 'none')))
		return paintPath();

	const first = vertical ? c : b;
	const second = vertical ? b : c;
	const span = vertical ? first.y - a.y : first.x - a.x;
	if (Math.abs(span) < 2) return opacity < 1 && paintPath();
	const near = vertical ? Math.max(a.x, first.x) : Math.max(a.y, first.y);
	const far = vertical ? Math.min(second.x, d.x) : Math.min(second.y, d.y);
	// Split inside the fill at a whole device pixel so the clips share
	// no antialiased pixels. Keep the opposite edge of each strip outside
	// its clip, even when the slanted edge is nearly vertical.
	const split = Math.round((near + far) / 2);
	if (
		split <= 0 ||
		split >= (vertical ? width : height) ||
		split - near < 1 ||
		far - split < 1
	)
		return opacity < 1 && paintPath();
	for (const [from, to, direction] of [
		[a, first, 1],
		[second, d, -1],
	] as const) {
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const farthest = vertical
			? Math.max(Math.abs(from.x - split), Math.abs(to.x - split))
			: Math.max(Math.abs(from.y - split), Math.abs(to.y - split));
		// Extend the strip one perpendicular pixel past the cut.
		const extent = farthest + Math.hypot(dx, dy) / Math.abs(span);
		const clip = new Path2D();
		const start = direction === 1 ? 0 : split;
		const end = direction === 1 ? split : vertical ? width : height;
		if (vertical) clip.rect(start, 0, end - start, height);
		else clip.rect(0, start, width, end - start);
		context.save();
		try {
			context.resetTransform();
			context.clip(clip);
			// The two clips are disjoint. Apply the same byte opacity as WebGPU.
			if (opacity < 1) context.globalAlpha *= Math.floor(opacity * 255) / 255;
			context.fillStyle = color;
			if (vertical) {
				context.setTransform(direction, 0, dx, dy, from.x, from.y);
				context.fillRect(0, 0, extent, 1);
			} else {
				context.setTransform(dx, dy, 0, direction, from.x, from.y);
				context.fillRect(0, 0, 1, extent);
			}
		} finally {
			context.restore();
		}
	}

	return true;
};

export type GroupFace = {matrix: DOMMatrix; dimensions: DOMRect; color: string};

export const drawProjectedGroup = async ({
	faces,
	context,
	parentRect,
	scale,
	projectedFill,
}: {
	faces: GroupFace[];
	context: OffscreenCanvasRenderingContext2D;
	parentRect: DOMRect;
	scale: number;
	projectedFill: InternalState['projectedFill'];
}) => {
	if (hasHardImageEdges() || !navigator.gpu || context.filter !== 'none')
		return false;
	const panels: ProjectedPanel[] = [];
	for (const face of faces) {
		if (
			!(await drawPerspectiveFill({
				...face,
				opacity: 1,
				context,
				parentRect,
				scale,
				projectedFill,
				in3DGroup: true,
				panels,
			}))
		)
			return false;
	}

	// A clipped sliver forces multisampling for the whole render target.
	// Ordinary groups must keep analytic coverage on their original surface.
	return (
		panels.length > 1 &&
		panels.some((panel) => panel.sampleThinStrip) &&
		projectedFill.draw(context, panels)
	);
};
