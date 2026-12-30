import {splitAtTopLevel} from './background-image-rect';
import type {
	calculateTransforms,
	ProjectedOrigin,
} from './calculate-transforms';
import {
	hasHardImageEdges,
	supportsProjectedGroups,
} from './has-hard-image-edges';
import {isPlainBox} from './opacity';
import {parseLinearGradient} from './parse-linear-gradient';

export const isProjectedBox = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
) => {
	const {computedStyle, precompositing, opacity} = transforms;
	if (
		!precompositing.needs3DTransformViaWebGL ||
		precompositing.needsMaskImage ||
		precompositing.needsFilterPrecompositing ||
		precompositing.needsBlendMode ||
		precompositing.needsSvgClip ||
		(precompositing.needsIsolation && opacity === 1) ||
		computedStyle.filter !== 'none' ||
		(transforms.command?.paintsChildren ?? element.hasChildNodes()) ||
		!isPlainBox(element, computedStyle)
	)
		return false;
	return true;
};

// A translucent CSS color is rasterized to premultiplied bytes before
// layer opacity is applied. The projected shader expects straight RGB and
// multiplies by opacity before computing fractional edge coverage.
const projectedPaint = (background: string, opacity: number) => {
	if (background.startsWith('rgb(')) return {color: background, opacity};
	const rgba = /^rgba\((\d+, \d+, \d+), ([0-9.]+)\)$/.exec(background);
	if (!rgba) return null;
	const alpha = Math.round(Number(rgba[2]) * 255);
	const combined = Math.round(alpha * opacity);
	if (!combined) return null;
	const channels = rgba[1].split(', ').map((value) => {
		const premultiplied = Math.round((Number(value) * alpha) / 255);
		return Math.round((Math.round(premultiplied * opacity) * 255) / combined);
	});
	return {color: 'rgb(' + channels.join(', ') + ')', opacity: combined / 255};
};

// Without perspective or in-plane rotation, flattening a solid child drops
// its depth but keeps a rectangle. Rasterize its edges once in device space.
export const projectsToRect = (m: DOMMatrix) =>
	m.b === 0 &&
	m.c === 0 &&
	m.m14 === 0 &&
	m.m24 === 0 &&
	m.m44 === 1 &&
	m.a !== 0 &&
	m.d !== 0 &&
	[m.a, m.d, m.e, m.f].every(Number.isFinite) &&
	Number.isFinite(m.inverse().m11);

// The homogeneous divisor is affine on the source rectangle, so its
// minimum is at a corner. Keep planes crossing the camera on the clipped path.
export const inFrontOfCamera = (
	matrix: DOMMatrixReadOnly,
	bounds: DOMRectReadOnly,
) => {
	const x = matrix.m14 < 0 ? bounds.right : bounds.left;
	const y = matrix.m24 < 0 ? bounds.bottom : bounds.top;
	return matrix.m14 * x + matrix.m24 * y + matrix.m44 > 0;
};

// Depth partitioning and painting must use the same plane. Otherwise
// the split can cut through the wrong card after snapping a layer origin.
export const getProjectedFill = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
	origin: ProjectedOrigin | null,
) => {
	if (!isProjectedBox(element, transforms)) return null;
	const {totalMatrix, computedStyle} = transforms;
	const agent = element.ownerDocument.defaultView?.navigator.userAgent ?? '';
	if (!/Chrome\/|Chromium\//.test(agent)) return null;
	const paint = projectedPaint(
		computedStyle.backgroundColor,
		transforms.opacity,
	);
	if (!paint) return null;
	const {color, opacity} = paint;
	const {in3DGroup} = transforms;
	// Inside a flattened software layer an orthographic face remains a
	// rectangle. Use its snapped bounds for both the split and the fill.
	if (
		origin &&
		in3DGroup &&
		hasHardImageEdges() &&
		projectsToRect(totalMatrix) &&
		(totalMatrix.m13 !== 0 || totalMatrix.m23 !== 0)
	) {
		const snapped = transforms.getProjectedFillGeometry(origin);
		if (snapped.dimensions !== transforms.dimensions)
			return {in3DGroup, ...snapped, opacity, color};
	}

	// A nested face is composited into its parent's local surface. Even on
	// software Chrome it must use the same grid for depth sorting and paint.
	if (in3DGroup && !origin && !supportsProjectedGroups(agent)) return null;
	// Accelerated Chromium applies solid face opacity before edge
	// coverage, including when perspective makes the divisor vary by pixel.
	if (opacity !== 1 && hasHardImageEdges()) return null;
	// Orthographic rotation changes the projected edges even though w stays
	// constant. Pure depth shears leave the rectangle unchanged.
	if (totalMatrix.m14 === 0 && totalMatrix.m24 === 0) {
		if (hasHardImageEdges()) return null;
		const tilted = totalMatrix.m13 !== 0 || totalMatrix.m23 !== 0;
		const unchanged =
			totalMatrix.a === 1 &&
			totalMatrix.d === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0;
		if (totalMatrix.m44 === 1 && (!tilted || unchanged)) return null;
	}

	const geometry = transforms.getProjectedFillGeometry(origin);
	if (
		(opacity !== 1 || origin) &&
		!inFrontOfCamera(geometry.matrix, geometry.dimensions)
	)
		return null;

	return {in3DGroup, ...geometry, opacity, color};
};

// Aligned opacity layers can move the capture by the inverse of a CSS
// translation. Keep that displacement separate from the layout offset so
// the next snapped child still moves by the fractional part of the transform.
export const rebaseProjectedOrigin = (
	root: Element,
	layer: DOMRect,
	origin: ProjectedOrigin,
): ProjectedOrigin => {
	const x = layer.x - Math.round(layer.x - origin.x);
	const y = layer.y - Math.round(layer.y - origin.y);
	return {
		root,
		includesTranslation: false,
		x,
		y,
		pendingX: (origin.pendingX ?? 0) + (origin.x - x),
		pendingY: (origin.pendingY ?? 0) + (origin.y - y),
	};
};

// Chromium positions a tilted card at a snapped layout origin. The DOM
// still measures its contents relative to the original fractional box.
// Translate between the two spaces once, keeping CSS motion in the matrix.
export const getTexturePlacement = (
	element: HTMLElement | SVGElement,
	transforms: ReturnType<typeof calculateTransforms>,
	origin: ProjectedOrigin | null,
) => {
	const {precompositing, dimensions} = transforms;
	const mask = precompositing.needsMaskImage;
	if (
		(mask?.type === 'layers' &&
			mask.layers.some((layer) => layer?.type === 'svg-mask')) ||
		(precompositing.needsSvgClip &&
			typeof precompositing.needsSvgClip !== 'string') ||
		precompositing.needsFilterPrecompositing?.includes('url(') ||
		(!origin &&
			Number.isInteger(dimensions.x) &&
			Number.isInteger(dimensions.y) &&
			!transforms.hasIndividualTranslation()) ||
		!Number.isInteger(dimensions.width) ||
		!Number.isInteger(dimensions.height) ||
		!(element instanceof HTMLElement) ||
		!precompositing.needs3DTransformViaWebGL ||
		(transforms.in3DGroup && !supportsProjectedGroups(navigator.userAgent)) ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent)
	)
		return null;
	const projected = transforms.getProjectedFillGeometry(origin);
	// Motion paths and fractional scrollers retain the original measurement.
	if (projected.dimensions === dimensions) return null;
	if (!inFrontOfCamera(projected.matrix, projected.dimensions)) return null;
	const left = Math.round(projected.dimensions.x);
	const top = Math.round(projected.dimensions.y);
	const dx = left - dimensions.x;
	const dy = top - dimensions.y;
	const matrix = projected.matrix.translate(
		projected.dimensions.x - left,
		projected.dimensions.y - top,
	);
	return {
		matrix,
		measure: matrix.translate(dx, dy),
		origin: {
			root: element,
			includesTranslation: true,
			pendingX: null,
			pendingY: null,
			x: -dx,
			y: -dy,
		},
		toRaster: (rect: DOMRect) =>
			new DOMRect(rect.x + dx, rect.y + dy, rect.width, rect.height),
		toLayout: (rect: DOMRect) =>
			new DOMRect(rect.x - dx, rect.y - dy, rect.width, rect.height),
	};
};

// A single axial gradient is constant across the other axis. It can use
// the depth-adjusted sampling rate without stretching unrelated content.
export const gradientDepth = (
	element: Element,
	style: CSSStyleDeclaration,
	matrix: DOMMatrix,
) => {
	if (
		(!matrix.m13 && !matrix.m23) ||
		matrix.m44 !== 1 ||
		element.hasChildNodes() ||
		!style.backgroundImage.startsWith('linear-gradient(') ||
		splitAtTopLevel(style.backgroundImage, ',').length !== 1 ||
		style.backgroundSize !== 'auto' ||
		style.borderWidth !== '0px' ||
		style.borderRadius !== '0px' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		style.filter !== 'none' ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent)
	)
		return null;
	const gradient = parseLinearGradient(style.backgroundImage);
	if (!gradient || gradient.angle % 90 !== 0) return null;
	return gradient.angle % 180 === 0 ? matrix.m23 : matrix.m13;
};
