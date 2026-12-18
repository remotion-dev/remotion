export type DecorationFace = {
	matrix: DOMMatrix;
	dimensions: DOMRect;
	color: string;
};

const fits = (w: number, h: number) =>
	w > 0 && h > 0 && w <= 8192 && h <= 8192 && w * h <= 16777216;

// At a tilt, inverse-project pixel centers to sample the last half texel.
// Keep edge coverage separate so Skia antialiases the quadrilateral once.
const tilted = (
	context: OffscreenCanvasRenderingContext2D,
	{matrix: m, dimensions: {width, height}, color}: DecorationFace,
	parent: DOMRect,
) => {
	const points = [
		[0, 0],
		[width, 0],
		[width, height],
		[0, height],
	].map(([x, y]) => m.transformPoint({x, y}));
	if (points.some((p) => p.w <= 0)) return null;
	const xs = points.map((p) => p.x / p.w - parent.x);
	const ys = points.map((p) => p.y / p.w - parent.y);
	const left = Math.max(0, Math.floor(Math.min(...xs)));
	const top = Math.max(0, Math.floor(Math.min(...ys)));
	const w = Math.min(context.canvas.width, Math.ceil(Math.max(...xs))) - left;
	const h = Math.min(context.canvas.height, Math.ceil(Math.max(...ys))) - top;
	if (!fits(w, h)) return null;
	const plane = DOMMatrix.fromMatrix(m);
	plane.m13 = 0;
	plane.m23 = 0;
	plane.m43 = 0;
	plane.m31 = 0;
	plane.m32 = 0;
	plane.m34 = 0;
	plane.m33 = 1;
	// The rasterizer stores the local plane and its inverse at single
	// precision. Shift to layer coordinates before rounding either one.
	const local = new DOMMatrix()
		.translate(-left - parent.x, -top - parent.y)
		.multiply(plane);
	const single = (matrix: DOMMatrix) =>
		DOMMatrix.fromFloat32Array(matrix.toFloat32Array());
	const inv = single(single(local).inverse()).translate(0.5, 0.5);
	if (!Number.isFinite(inv.m44)) return null;
	const layer = new OffscreenCanvas(w, h);
	try {
		const ctx = layer.getContext('2d');
		if (!ctx) return null;
		const data = ctx.createImageData(w, h);
		const {a, b, c, d, e, f, m14, m24, m44} = inv;
		const fade = (v: number) => Math.min(1, Math.max(0, v + 0.5));
		for (let y = 0; y < h; y++) {
			const u = c * y + e;
			const v = d * y + f;
			const q = m24 * y + m44;
			for (let x = 0; x < w; x++) {
				const divisor = m14 * x + q;
				data.data[(y * w + x) * 4 + 3] =
					255 *
					fade(width - (a * x + u) / divisor) *
					fade(height - (b * x + v) / divisor);
			}
		}

		ctx.putImageData(data, 0, 0);
		ctx.globalCompositeOperation = 'source-in';
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, w, h);
		const pattern = context.createPattern(layer, 'no-repeat');
		if (!pattern) return null;
		const path = new Path2D();
		for (let i = 0; i < 4; i++) path.lineTo(xs[i] - left, ys[i] - top);
		path.closePath();
		return () => {
			context.setTransform(1, 0, 0, 1, left, top);
			context.fillStyle = pattern;
			context.fill(path);
		};
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

// Software Chromium before 161 can sample transparent allocation padding
// beyond the right and bottom of a render pass. Prepare all patterns before
// touching the destination so a failed allocation can fall back to SVG.
const prepare = (
	context: OffscreenCanvasRenderingContext2D,
	face: DecorationFace,
	parent: DOMRect,
) => {
	const {
		matrix: m,
		dimensions: {width, height},
		color,
	} = face;
	if (
		!Number.isInteger(width) ||
		!Number.isInteger(height) ||
		!fits(width, height) ||
		m.m44 <= 0
	)
		return null;
	if (m.m14 || m.m24) return tilted(context, face, parent);
	if (m.b || m.c || m.a <= 0 || m.d <= 0) return null;
	// A front-facing layer rasterizes at its projected scale. Its allocation
	// rounds outwards, while the solid fill snaps to the nearest pixel.
	const w = (width * m.a) / m.m44;
	const h = (height * m.d) / m.m44;
	const right = Math.ceil(w);
	const bottom = Math.ceil(h);
	if (!fits(right + 2, bottom + 2)) return null;
	const layer = new OffscreenCanvas(right + 2, bottom + 2);
	try {
		const ctx = layer.getContext('2d');
		if (!ctx) return null;
		ctx.fillStyle = color;
		ctx.fillRect(0, 0, Math.round(w) + 1, Math.round(h) + 1);
		const pattern = context.createPattern(layer, 'repeat');
		if (!pattern) return null;
		return () => {
			context.setTransform(
				1,
				0,
				0,
				1,
				m.e / m.m44 - parent.x - 1,
				m.f / m.m44 - parent.y - 1,
			);
			context.fillStyle = pattern;
			context.fillRect(1, 1, right, bottom);
		};
	} finally {
		layer.width = 0;
		layer.height = 0;
	}
};

export const drawPaddedDecorations = (
	context: OffscreenCanvasRenderingContext2D,
	faces: DecorationFace[],
	parent: DOMRect,
) => {
	const draws = faces.map((face) => prepare(context, face, parent));
	if (draws.some((draw) => !draw)) return false;
	context.save();
	try {
		for (const draw of draws) draw!();
		return true;
	} finally {
		context.restore();
	}
};
