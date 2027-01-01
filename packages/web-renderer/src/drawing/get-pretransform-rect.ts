// In some cases, we get a matrix that is too compressed:
// e.g. https://github.com/remotion-dev/remotion/issues/6185
// > You're rotating around the X-axis by ~89.96°, which means the Y-axis gets compressed to ⁠cos(89.96°) ≈ 0.000691 of its original size in the viewport.
export const MAX_SCALE_FACTOR = 100;

const isScaleTooBig = (matrix: DOMMatrix) => {
	const origin = new DOMPoint(0, 0).matrixTransform(matrix);
	const unitX = new DOMPoint(1, 0).matrixTransform(matrix);
	const unitY = new DOMPoint(0, 1).matrixTransform(matrix);

	// 2. Compute the 2D basis vectors after transformation
	const basisX = {x: unitX.x - origin.x, y: unitX.y - origin.y};
	const basisY = {x: unitY.x - origin.x, y: unitY.y - origin.y};

	// Check effective scale in each axis
	const scaleX = 1 / Math.hypot(basisX.x, basisX.y);
	const scaleY = 1 / Math.hypot(basisY.x, basisY.y);

	// If either axis is too compressed, the inverse will explode
	const maxScale = Math.max(scaleX, scaleY);
	if (maxScale > MAX_SCALE_FACTOR) {
		// Content is nearly invisible, e.g. 89.96deg X rotation (edge-on view)
		return true;
	}

	return false;
};

// Invert a single point through a projective transform
// Given screen point (xp, yp), find source point (x, y) at z=0
// such that transform(x, y, 0) projects to (xp, yp)
function invertProjectivePoint(
	xp: number,
	yp: number,
	matrix: DOMMatrix,
): {x: number; y: number} | null {
	// For z=0 points, the transform gives:
	// x' = m11*x + m21*y + m41
	// y' = m12*x + m22*y + m42
	// w' = m14*x + m24*y + m44
	// Projected: xp = x'/w', yp = y'/w'
	//
	// Solving for (x, y):
	// (m11 - xp*m14)*x + (m21 - xp*m24)*y = xp*m44 - m41
	// (m12 - yp*m14)*x + (m22 - yp*m24)*y = yp*m44 - m42

	const A = matrix.m11 - xp * matrix.m14;
	const B = matrix.m21 - xp * matrix.m24;
	const C = xp * matrix.m44 - matrix.m41;
	const D = matrix.m12 - yp * matrix.m14;
	const E = matrix.m22 - yp * matrix.m24;
	const F = yp * matrix.m44 - matrix.m42;

	const det = A * E - B * D;

	if (Math.abs(det) < 1e-10) {
		return null;
	}

	const x = (C * E - B * F) / det;
	const y = (A * F - C * D) / det;

	return {x, y};
}

type Point = {x: number; y: number};

// When the viewport crosses the horizon, its inverse has no finite bounds.
// Clip the finite source in homogeneous coordinates before dividing by w.
export const visibleSource = (
	source: DOMRect,
	target: DOMRect,
	matrix: DOMMatrix,
) => {
	const x = (p: Point) => matrix.m11 * p.x + matrix.m21 * p.y + matrix.m41;
	const y = (p: Point) => matrix.m12 * p.x + matrix.m22 * p.y + matrix.m42;
	const w = (p: Point) => matrix.m14 * p.x + matrix.m24 * p.y + matrix.m44;
	let polygon: Point[] = [
		{x: source.left, y: source.top},
		{x: source.right, y: source.top},
		{x: source.right, y: source.bottom},
		{x: source.left, y: source.bottom},
	];
	const boundaries: ((p: Point) => number)[] = [
		w,
		(p) => x(p) - target.left * w(p),
		(p) => target.right * w(p) - x(p),
		(p) => y(p) - target.top * w(p),
		(p) => target.bottom * w(p) - y(p),
	];
	for (const distance of boundaries) {
		const input = polygon;
		polygon = [];
		for (const [i, a] of input.entries()) {
			const b = input[(i + 1) % input.length];
			const da = distance(a);
			const db = distance(b);
			if (da >= 0) polygon.push(a);
			if (da >= 0 !== db >= 0) {
				const t = da / (da - db);
				polygon.push({x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y)});
			}
		}

		if (polygon.length === 0) return null;
	}

	const xs = polygon.map((p) => p.x);
	const ys = polygon.map((p) => p.y);
	const left = Math.min(...xs);
	const top = Math.min(...ys);
	return new DOMRect(left, top, Math.max(...xs) - left, Math.max(...ys) - top);
};

export function getPreTransformRect(
	targetRect: DOMRect,
	matrix: DOMMatrix,
	source: DOMRect,
): DOMRect | null {
	const isProjective = matrix.m14 !== 0 || matrix.m24 !== 0;
	// Under perspective, homogeneous deltas at (0, 0) ignore division by w:
	// an off-axis plane rotated 90deg can have m11 = m12 = 0 (or m21 = m22 = 0)
	// while still covering a large area on screen.
	if (!isProjective && isScaleTooBig(matrix)) {
		return null;
	}

	const corners = [
		{x: targetRect.x, y: targetRect.y},
		{x: targetRect.x + targetRect.width, y: targetRect.y},
		{x: targetRect.x + targetRect.width, y: targetRect.y + targetRect.height},
		{x: targetRect.x, y: targetRect.y + targetRect.height},
	];

	if (isProjective) {
		// Determinant of the 3x3 plane-to-screen homography; zero means the plane
		// is genuinely edge-on (passes through the viewer) or collapsed to a line.
		const homographyDet =
			matrix.m11 * (matrix.m22 * matrix.m44 - matrix.m42 * matrix.m24) -
			matrix.m21 * (matrix.m12 * matrix.m44 - matrix.m42 * matrix.m14) +
			matrix.m41 * (matrix.m12 * matrix.m24 - matrix.m22 * matrix.m14);
		if (Math.abs(homographyDet) < 1e-10) {
			return null;
		}
	}

	// For perspective transforms, invert each corner individually
	const invertedCorners: {x: number; y: number}[] = [];

	for (const corner of corners) {
		const inverted = invertProjectivePoint(corner.x, corner.y, matrix);
		if (inverted === null) {
			// Under perspective, det === 0 at a single corner of a non-singular
			// homography means that corner lies on the plane's vanishing line
			// (horizon), so the visible preimage is unbounded.
			if (isProjective) {
				return visibleSource(source, targetRect, matrix);
			}

			// Transform is degenerate at this point
			return null;
		}

		// Under perspective, a plane vanishes at its horizon, so the part visible in the rect is unbounded.
		if (matrix.m14 * inverted.x + matrix.m24 * inverted.y + matrix.m44 <= 0) {
			return visibleSource(source, targetRect, matrix);
		}

		invertedCorners.push(inverted);
	}

	// Compute bounding box
	const xCoords = invertedCorners.map((p) => p.x);
	const yCoords = invertedCorners.map((p) => p.y);

	return new DOMRect(
		Math.min(...xCoords),
		Math.min(...yCoords),
		Math.max(...xCoords) - Math.min(...xCoords),
		Math.max(...yCoords) - Math.min(...yCoords),
	);
}
