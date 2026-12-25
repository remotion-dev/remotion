import type {CanvasPaint, InternalState} from '../internal-state';
import {splitAtTopLevel} from './background-image-rect';
import {
	outsideRoundedCorner,
	parseBorderRadius,
	getOutsetRadius,
	clampBorderRadius,
} from './border-radius';
import type {ObjectFitResult} from './calculate-object-fit';
import {
	calculateObjectFit,
	getVisibleOverflow,
	parseObjectFit,
} from './calculate-object-fit';
import {getInsetRect, parseClipPath} from './clip-path';
import {parseBoxShadow, getBoxShadowBlurMargin} from './draw-box-shadow';
import {
	drawCroppedImage,
	drawPaintedZoom,
	drawRoundedCanvas,
	fitsCropBudget,
} from './draw-cropped-image';
import {parseOutlineWidth, parseOutlineOffset} from './draw-outline';
import {drawRotatedCanvas} from './draw-rotated-canvas';
import type {DrawFn} from './drawn-fn';
import {parseFilterOutsets} from './filter-outsets';
import {fitSvgIntoItsContainer} from './fit-svg-into-its-dimensions';
import {isColorTransparent} from './get-background-fill';
import {getContentBox, getBoxBasedOnBackgroundClip} from './get-padding-box';
import {hasHardImageEdges} from './has-hard-image-edges';
import {canApplyCssTransforms, isReplacedElement} from './has-transform';
import {hasTranslatedBounds} from './has-translated-bounds';
import {getLocalSvgFragmentId} from './local-svg-fragment';
import {makeDOMMatrix} from './make-dom-matrix';
import {getMaskMode} from './mask-image';
import {
	clipsSubtree,
	needsOverflowClip,
	parseOverflowClipMargin,
} from './overflow-clip';
import {parseLinearGradient} from './parse-linear-gradient';
import {getSvgFilterGeometry} from './svg-filter-geometry';
import {parseTextShadow} from './text/parse-text-shadow';
import {getTextDecorations, roundUnderlineOffset} from './text/text-decoration';
import {turnSvgIntoDrawable} from './turn-svg-into-drawable';

const getReadableImageError = (
	err: unknown,
	node: HTMLImageElement,
): Error | null => {
	if (!(err instanceof DOMException)) {
		return null;
	}

	if (err.name === 'SecurityError') {
		return new Error(
			`Could not draw image with src="${node.src}" to canvas: ` +
				`The image is tainted due to CORS restrictions. ` +
				`The server hosting this image must respond with the "Access-Control-Allow-Origin" header. ` +
				`See: https://remotion.dev/docs/client-side-rendering/migration`,
		);
	}

	if (err.name === 'InvalidStateError') {
		return new Error(
			`Could not draw image with src="${node.src}" to canvas: ` +
				`The image is in a broken state. ` +
				`This usually means the image failed to load - check that the URL is valid and accessible.`,
		);
	}

	return null;
};

export const drawImageThroughReadbackCanvas = ({
	preserveOrigin,
	drawable,
	fitted,
	context,
}: {
	preserveOrigin: boolean | null;
	drawable: HTMLImageElement | OffscreenCanvas;
	fitted: ReturnType<typeof fitSvgIntoItsContainer>;
	context: OffscreenCanvasRenderingContext2D;
}) => {
	const {width, height} = context.canvas;
	if (
		context.globalCompositeOperation !== 'source-over' ||
		width <= 0 ||
		height <= 0
	) {
		return false;
	}

	const transform = context.getTransform();
	let left = 0;
	let top = 0;
	let right = width;
	let bottom = height;
	// Effects can paint outside the image's transformed rectangle. Keep their
	// existing full-surface transfer until their paint bounds are known.
	if (
		(typeof context.filter !== 'string' || context.filter === 'none') &&
		(context.shadowColor === 'rgba(0, 0, 0, 0)' ||
			context.shadowColor === 'transparent')
	) {
		const corners = [
			[fitted.left, fitted.top],
			[fitted.left + fitted.width, fitted.top],
			[fitted.left, fitted.top + fitted.height],
			[fitted.left + fitted.width, fitted.top + fitted.height],
		].map(([x, y]) => ({
			x: transform.a * x + transform.c * y + transform.e,
			y: transform.b * x + transform.d * y + transform.f,
		}));
		if (
			corners.every(
				(point) => Number.isFinite(point.x) && Number.isFinite(point.y),
			)
		) {
			left = Math.max(
				0,
				Math.min(
					width,
					Math.floor(Math.min(...corners.map((point) => point.x))),
				),
			);
			top = Math.max(
				0,
				Math.min(
					height,
					Math.floor(Math.min(...corners.map((point) => point.y))),
				),
			);
			right = Math.min(
				width,
				Math.max(0, Math.ceil(Math.max(...corners.map((point) => point.x)))),
			);
			bottom = Math.min(
				height,
				Math.max(0, Math.ceil(Math.max(...corners.map((point) => point.y)))),
			);
		}
	}

	if (right <= left || bottom <= top) return true;

	// WebKit samples conic gradients relative to the lower left of the canvas.
	// Retain that origin in the scratch surface, copying only the affected box.
	const originX = preserveOrigin ? 0 : left;
	const scratchWidth = right - originX;
	const scratchHeight = (preserveOrigin ? height : bottom) - top;
	if (
		scratchWidth > 16384 ||
		scratchHeight > 16384 ||
		scratchWidth * scratchHeight > 16 * 1024 ** 2
	) {
		return false;
	}

	const scratch = new OffscreenCanvas(scratchWidth, scratchHeight);
	try {
		const readbackContext = scratch.getContext('2d', {
			alpha: true,
			willReadFrequently: true,
		});
		if (!readbackContext) return false;
		readbackContext.drawImage(
			context.canvas,
			left,
			top,
			right - left,
			bottom - top,
			left - originX,
			0,
			right - left,
			bottom - top,
		);
		readbackContext.setTransform(
			transform.a,
			transform.b,
			transform.c,
			transform.d,
			transform.e - originX,
			transform.f - top,
		);
		readbackContext.globalAlpha = context.globalAlpha;
		readbackContext.filter = context.filter;
		readbackContext.shadowColor = context.shadowColor;
		readbackContext.shadowBlur = context.shadowBlur;
		readbackContext.shadowOffsetX = context.shadowOffsetX;
		readbackContext.shadowOffsetY = context.shadowOffsetY;
		readbackContext.drawImage(
			drawable,
			fitted.left,
			fitted.top,
			fitted.width,
			fitted.height,
		);
		context.save();
		try {
			context.resetTransform();
			const copyBounds = new Path2D();
			copyBounds.rect(left, top, right - left, bottom - top);
			context.clip(copyBounds);
			context.globalCompositeOperation = 'copy';
			context.globalAlpha = 1;
			context.filter = 'none';
			context.shadowColor = 'transparent';
			context.drawImage(scratch, originX, top);
		} finally {
			context.restore();
		}

		return true;
	} finally {
		scratch.width = 0;
		scratch.height = 0;
	}
};

/**
 * Draw an SVG element using "contain" behavior (the default for SVGs).
 */
const drawSvg = ({
	readback,
	drawable,
	dimensions,
	contextToDraw,
}: {
	readback: boolean;
	drawable: HTMLImageElement;
	dimensions: DOMRect;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => {
	const fitted = fitSvgIntoItsContainer({
		containerSize: dimensions,
		elementSize: {
			width: drawable.width,
			height: drawable.height,
		},
	});
	if (
		readback &&
		drawImageThroughReadbackCanvas({
			preserveOrigin: null,
			drawable,
			fitted,
			context: contextToDraw,
		})
	)
		return;

	contextToDraw.drawImage(
		drawable,
		fitted.left,
		fitted.top,
		fitted.width,
		fitted.height,
	);
};

// Chrome clips the fitted image to the enclosing device pixels of the
// content box. The bitmap itself covers pixel centers in [start, end).
const getCanvasSpans = ({
	start,
	length,
	origin,
	size,
	sourceSize,
}: {
	start: number;
	length: number;
	origin: number;
	size: number;
	sourceSize: number;
}) => {
	const end = start + length;
	const from = origin < start ? Math.floor(start) : Math.ceil(start - 0.5);
	const to = origin + size > end ? Math.ceil(end) : Math.ceil(end - 0.5);
	const first = Math.min(to, Math.max(from, Math.ceil(origin)));
	const last = Math.max(first, Math.min(to, Math.floor(origin + size)));

	// drawImage antialiases partial pixels against the background. Sample
	// these edge pixels separately at their centers, clamped to the source.
	const edge = (pixel: number) => ({
		clip: pixel,
		length: 1,
		source: Math.max(
			0,
			Math.min(
				sourceSize - 1,
				((pixel + 0.5 - origin) * sourceSize) / size - 0.5,
			),
		),
		sourceSize: 1,
		origin: pixel,
		size: 1,
	});
	const spans = [];
	if (from < first) spans.push(edge(from));
	if (first < last)
		spans.push({
			clip: first,
			length: last - first,
			source: 0,
			sourceSize,
			origin,
			size,
		});
	if (last < to) spans.push(edge(last));
	return spans;
};

const hasTransparentMask = (image: string, mask: CSSStyleDeclaration | null) =>
	Boolean(
		image &&
		image !== 'none' &&
		splitAtTopLevel(image, ',').every((layer, index) => {
			if (!layer.trim().startsWith('linear-gradient(')) return false;
			const luminance = mask && getMaskMode(mask, index) === 'luminance';
			// CSSOM serializes sRGB black as rgb() or rgba(). It contributes
			// no luminance even when the alpha channel is fully opaque.
			return parseLinearGradient(layer.trim())?.colorStops.every(
				({color}) =>
					isColorTransparent(color) ||
					(luminance && /^rgba?\(0,\s*0,\s*0[,)]/.test(color)),
			);
		}),
	);

type CanvasZoom = {
	rootElement: Element;
	cutout: DOMRect;
	matrix: DOMMatrix;
	isCulled: IsCulled;
};

type IsCulled = (
	element: HTMLElement | SVGElement,
	style: CSSStyleDeclaration,
) => boolean;

const localTransform = (
	{rotate, scale, transform}: CSSStyleDeclaration,
	pathAngle: string | null,
) => {
	const matrix = new DOMMatrix();
	if (rotate && rotate !== 'none')
		matrix.multiplySelf(makeDOMMatrix(`rotate(${rotate})`));
	if (scale && scale !== 'none')
		matrix.multiplySelf(makeDOMMatrix(`scale(${scale})`));
	// The motion path follows individual properties and precedes transform.
	if (pathAngle) matrix.multiplySelf(makeDOMMatrix(`rotate(${pathAngle})`));
	if (transform !== 'none') matrix.multiplySelf(makeDOMMatrix(transform));
	return matrix;
};

const boxTransform = (box: Element) => {
	// Range and client rectangles already include the effective CSS zoom.
	const matrix = new DOMMatrix().scaleSelf(box.currentCSSZoom ?? 1);
	for (let el: Element | null = box; el; el = el.parentElement) {
		const style = getComputedStyle(el);
		if (!canApplyCssTransforms({element: el, computedStyle: style})) continue;
		// CSSOM exposes fixed angles directly. Auto and reverse also need the path tangent.
		const angle =
			style.offsetPath && style.offsetPath !== 'none' ? style.offsetRotate : '';
		const pathAngle =
			angle && !angle.includes('auto') && !angle.includes('reverse')
				? angle
				: null;
		if (
			style.transform !== 'none' ||
			style.rotate !== 'none' ||
			style.scale !== 'none' ||
			pathAngle
		)
			matrix.preMultiplySelf(localTransform(style, pathAngle));
	}

	return matrix;
};

// Translate a local box relative to the center of the border box. The
// measured center already accounts for transform-origin and translations.
const projectBox = (box: HTMLElement, rect: DOMRect, local: DOMRect) => {
	const matrix = boxTransform(box);
	const dx = local.x + (local.width - box.offsetWidth) / 2;
	const dy = local.y + (local.height - box.offsetHeight) / 2;
	const {a, b, c, d} = matrix;
	const width = Math.abs(a) * local.width + Math.abs(c) * local.height;
	const height = Math.abs(b) * local.width + Math.abs(d) * local.height;
	return new DOMRect(
		rect.x + (rect.width - width) / 2 + a * dx + c * dy,
		rect.y + (rect.height - height) / 2 + b * dx + d * dy,
		width,
		height,
	);
};

// A fitted bitmap may extend beyond its border box. Compute its local
// destination before applying the same projection as the other paint bounds.
const overflowingBitmap = (node: Element, style: CSSStyleDeclaration) => {
	if (
		!(
			node instanceof HTMLImageElement ||
			node instanceof HTMLCanvasElement ||
			node instanceof HTMLVideoElement
		)
	)
		return null;
	const visibleOverflow = getVisibleOverflow(style, navigator.userAgent);
	if (!visibleOverflow) return null;
	const intrinsicSize =
		node instanceof HTMLImageElement
			? {width: node.naturalWidth, height: node.naturalHeight}
			: node instanceof HTMLVideoElement
				? {width: node.videoWidth, height: node.videoHeight}
				: {width: node.width, height: node.height};
	if (!intrinsicSize.width || !intrinsicSize.height) return null;
	const containerSize = getContentBox(
		new DOMRect(0, 0, node.offsetWidth, node.offsetHeight),
		style,
		1,
	);
	if (containerSize.width <= 0 || containerSize.height <= 0) return null;
	const fit = calculateObjectFit({
		visibleOverflow,
		objectFit: parseObjectFit(style.objectFit),
		objectPosition: style.objectPosition,
		containerSize,
		intrinsicSize,
		quantizePosition: null,
		snapOrigin: null,
		contentOffset: null,
		zoom: 1,
	});
	return projectBox(
		node,
		node.getBoundingClientRect(),
		new DOMRect(fit.destX, fit.destY, fit.destWidth, fit.destHeight),
	);
};

const getOverflowBounds = (box: Element, style: CSSStyleDeclaration) => {
	const rect = box.getBoundingClientRect();
	if (!(box instanceof HTMLElement)) return rect;
	// The painter applies the clip margin only when both axes clip.
	const {box: reference, margin} = parseOverflowClipMargin(
		style,
		style.overflow,
	);
	if (
		!margin &&
		(reference === 'border-box' ||
			(reference === 'padding-box' && style.borderWidth === '0px'))
	)
		return rect;
	const {offsetWidth, offsetHeight} = box;
	if (!offsetWidth || !offsetHeight) return rect;
	const edge = getBoxBasedOnBackgroundClip(
		new DOMRect(0, 0, offsetWidth, offsetHeight),
		style,
		reference,
		1,
	);
	return projectBox(
		box,
		rect,
		new DOMRect(
			edge.x - margin,
			edge.y - margin,
			Math.max(0, edge.width + 2 * margin),
			Math.max(0, edge.height + 2 * margin),
		),
	);
};

// The transform walk measures ranges with the parent zoom removed.
// Map the output cutout back into that same layout space.
const visibleCanvasArea = ({cutout, matrix}: CanvasZoom) => {
	if (!matrix.is2D || matrix.b || matrix.c || matrix.a <= 0 || matrix.d <= 0)
		return null;
	return new DOMRect(
		(cutout.x - matrix.e) / matrix.a,
		(cutout.y - matrix.f) / matrix.d,
		cutout.width / matrix.a,
		cutout.height / matrix.d,
	);
};

// Check the local edges and corners as well as the axis-aligned bounds.
// A fragment inside the viewport bounds can still miss a rotated box.
const localClip = (box: HTMLElement, style: CSSStyleDeclaration) => {
	const matrix = boxTransform(box);
	if (!matrix.b && !matrix.c && style.borderRadius === '0px') return null;
	const {offsetWidth: width, offsetHeight: height} = box;
	const rect = box.getBoundingClientRect();
	const inverse = matrix.inverse();
	const {box: reference, margin} = parseOverflowClipMargin(
		style,
		style.overflow,
	);
	const edge = getBoxBasedOnBackgroundClip(
		new DOMRect(0, 0, width, height),
		style,
		reference,
		1,
	);
	const corners = parseBorderRadius({
		width,
		height,
		borderRadius: style.borderRadius,
	});
	for (const key of [
		'topLeft',
		'topRight',
		'bottomLeft',
		'bottomRight',
	] as const) {
		const corner = corners[key];
		const insetX = key.endsWith('Left') ? edge.left : width - edge.right;
		const insetY = key.startsWith('top') ? edge.top : height - edge.bottom;
		corner.horizontal = Math.max(
			0,
			getOutsetRadius(corner.horizontal, margin) - insetX,
		);
		corner.vertical = Math.max(
			0,
			getOutsetRadius(corner.vertical, margin) - insetY,
		);
	}

	const radii = clampBorderRadius({
		borderRadius: corners,
		width: edge.width + 2 * margin,
		height: edge.height + 2 * margin,
	});
	return (left: number, top: number, right: number, bottom: number) => {
		const {a, b, c, d} = inverse;
		const x = (left + right - rect.left - rect.right) / 2;
		const y = (top + bottom - rect.top - rect.bottom) / 2;
		const cx = width / 2 + a * x + c * y;
		const cy = height / 2 + b * x + d * y;
		const dx =
			(Math.abs(a) * (right - left) + Math.abs(c) * (bottom - top)) / 2;
		const dy =
			(Math.abs(b) * (right - left) + Math.abs(d) * (bottom - top)) / 2;
		const l = cx + dx - edge.left + margin;
		const r = edge.right + margin - cx + dx;
		const t = cy + dy - edge.top + margin;
		const bottomGap = edge.bottom + margin - cy + dy;
		return (
			Math.min(l, r, t, bottomGap) <= 0 ||
			outsideRoundedCorner(radii, [l, r, t, bottomGap])
		);
	};
};

const measureOverflow = (box: Element, style: CSSStyleDeclaration) => {
	if (style.display === 'contents' || style.display === 'inline') return null;
	const branches = new Map<Node, 'mixed' | 'outside'>();
	if (
		style.overflow !== 'hidden' &&
		(!needsOverflowClip(style) ||
			(!clipsSubtree(box, style, branches) && !branches.size))
	)
		return null;
	const x = style.overflowX !== 'visible';
	const y = style.overflowY !== 'visible';
	// For a one-axis clip the visible strip extends indefinitely along the
	// other local axis. Project onto the strip normal when it is rotated.
	if (x !== y && box instanceof HTMLElement) {
		const {a, b, c, d} = boxTransform(box);
		if (!a && !d && b && c)
			return {branches, bounds: getOverflowBounds(box, style), x: y, y: x};
		if (x ? c : b) {
			const rect = box.getBoundingClientRect();
			const edge = getBoxBasedOnBackgroundClip(
				new DOMRect(0, 0, box.offsetWidth, box.offsetHeight),
				style,
				'padding-box',
				1,
			);
			const det = a * d - b * c;
			const nx = x ? d : -b;
			const ny = x ? -c : a;
			const offset = x
				? edge.x + (edge.width - box.offsetWidth) / 2
				: edge.y + (edge.height - box.offsetHeight) / 2;
			const center =
				nx * (rect.left + rect.width / 2) +
				ny * (rect.top + rect.height / 2) +
				det * offset;
			const radius = (Math.abs(det) * (x ? edge.width : edge.height)) / 2;
			return {branches, strip: {nx, ny, center, radius}};
		}
	}

	const bounds = getOverflowBounds(box, style);
	return {
		bounds,
		outsideLocalClip:
			x && y && box instanceof HTMLElement ? localClip(box, style) : null,
		x,
		y,
		branches,
	};
};

// A filter affects the entire subtree, including transparent wrappers.
// Convert outsets to viewport vectors before combining nested filters.
const getFilterOutsets = (node: Element, filter: string) => {
	const {left, top, right, bottom} = parseFilterOutsets(filter);
	if (!left && !top && !right && !bottom) return null;
	const {a, b, c, d} = boxTransform(node);
	const x1 = -a * left;
	const x2 = a * right;
	const x3 = -c * top;
	const x4 = c * bottom;
	const y1 = -b * left;
	const y2 = b * right;
	const y3 = -d * top;
	const y4 = d * bottom;
	return new DOMRect(
		Math.min(x1, x2) + Math.min(x3, x4),
		Math.min(y1, y2) + Math.min(y3, y4),
		Math.abs(x2 - x1) + Math.abs(x4 - x3),
		Math.abs(y2 - y1) + Math.abs(y4 - y3),
	);
};

// Clip paths apply to the whole subtree, including positioned descendants
// that escape overflow. Keep conservative bounds for curved reveals.
const measureClip = (box: Element) => {
	const style = getComputedStyle(box);
	const overflow = measureOverflow(box, style);
	const filter =
		(box instanceof HTMLElement || box instanceof SVGSVGElement) &&
		style.display !== 'contents' &&
		style.filter !== 'none'
			? getFilterOutsets(box, style.filter)
			: null;
	if (
		!(box instanceof HTMLElement) ||
		style.display === 'contents' ||
		style.display === 'inline' ||
		style.clipPath === 'none'
	)
		return {overflow, filter, path: null};
	const rect = new DOMRect(0, 0, box.offsetWidth, box.offsetHeight);
	const clip = parseClipPath(style.clipPath, rect);
	let local: DOMRect | null = null;
	if (clip.type === 'polygon') {
		// Signed areas can cancel for a self-crossing polygon that still paints.
		// Only discard a polygon if all its vertices lie on the same line.
		const [a] = clip.points;
		const b = clip.points.find((pt) => pt.x !== a.x || pt.y !== a.y);
		if (
			!b ||
			clip.points.every(
				(pt) => (pt.x - a.x) * (b.y - a.y) === (pt.y - a.y) * (b.x - a.x),
			)
		)
			return {overflow, filter, path: new DOMRect()};
	}

	if (clip.type === 'inset') local = getInsetRect(rect, clip);
	if (clip.type === 'circle' || clip.type === 'ellipse') {
		const rx = clip.type === 'circle' ? clip.radius : clip.rx;
		const ry = clip.type === 'circle' ? clip.radius : clip.ry;
		local = new DOMRect(clip.cx - rx, clip.cy - ry, 2 * rx, 2 * ry);
	}

	return {
		overflow,
		filter,
		path: local ? projectBox(box, box.getBoundingClientRect(), local) : null,
	};
};

type ClipCache = {
	root: Element;
	area: DOMRect | null;
	clips: Map<Element, ReturnType<typeof measureClip>>;
};

const clipsPaint = (
	box: Element,
	branches: Map<Node, 'mixed' | 'outside'>,
	target: Node,
) => {
	if (!branches.size) return true;
	for (
		let child: Node | null = target;
		child && child !== box;
		child = child.parentElement
	) {
		if (branches.get(child) === 'outside') return false;
	}

	return true;
};

// A range has layout even if the entire fragment falls outside a clipped box.
const intersectsOverflow = (
	rect: DOMRect,
	target: Node,
	{root, area, clips}: ClipCache,
	canvasBounds: DOMRect | null,
) => {
	// A blur can extend existing paint, but cannot create ink from an empty source.
	if (rect.width <= 0 || rect.height <= 0) return false;
	let {left, right, top, bottom} = rect;
	for (
		let box = target instanceof Element ? target : target.parentElement;
		box;
		box = box.parentElement
	) {
		let measured = clips.get(box);
		if (!measured) {
			measured = measureClip(box);
			clips.set(box, measured);
		}

		const {path, overflow: entry} = measured;
		if (box !== target && entry && clipsPaint(box, entry.branches, target)) {
			if (entry.strip) {
				const {nx, ny, center, radius} = entry.strip;
				const distance =
					(nx * (left + right)) / 2 + (ny * (top + bottom)) / 2 - center;
				const extent =
					(Math.abs(nx) * (right - left) + Math.abs(ny) * (bottom - top)) / 2;
				if (Math.abs(distance) >= radius + extent) return false;
			} else {
				const clip = entry.bounds;
				if (entry.x) {
					left = Math.max(left, clip.left);
					right = Math.min(right, clip.right);
				}

				if (entry.y) {
					top = Math.max(top, clip.top);
					bottom = Math.min(bottom, clip.bottom);
				}

				if (left >= right || top >= bottom) return false;
				if (entry.outsideLocalClip?.(left, top, right, bottom)) return false;
			}
		}

		// Overflow clips the filter source. The filter output is then
		// subject to this box's clip path and its ancestors' clipping.
		if (measured.filter) {
			left += measured.filter.left;
			right += measured.filter.right;
			top += measured.filter.top;
			bottom += measured.filter.bottom;
		}

		if (path) {
			left = Math.max(left, path.left);
			right = Math.min(right, path.right);
			top = Math.max(top, path.top);
			bottom = Math.min(bottom, path.bottom);
			if (left >= right || top >= bottom) return false;
		}

		if (box === root) break;
	}

	for (const limit of [canvasBounds, area]) {
		if (!limit) continue;
		left = Math.max(left, limit.left);
		top = Math.max(top, limit.top);
		right = Math.min(right, limit.right);
		bottom = Math.min(bottom, limit.bottom);
		if (left >= right || top >= bottom) return false;
	}

	return true;
};

// A structural wrapper has no paint of its own, regardless of its tag.
// Descendant text and boxes are inspected separately.
const paintsBackground = (
	style: CSSStyleDeclaration,
	node: Element | null,
	text: boolean,
) => {
	const color = !isColorTransparent(style.backgroundColor);
	if (!color && style.backgroundImage === 'none') return false;
	const clips = style.backgroundClip.split(',');
	const layers = splitAtTopLevel(style.backgroundImage, ',');
	return layers.some((value, index) => {
		const clip = clips[index % clips.length].trim();
		if ((clip === 'text') !== text) return false;
		// The background color shares the clip of the bottom image only.
		if (
			!(color && index === layers.length - 1) &&
			(value.trim() === 'none' || hasTransparentMask(value, null))
		)
			return false;
		if (text) return true;
		if (!(node instanceof HTMLElement) || clip === 'border-box') return true;
		// CSSOM exposes the used content size directly, without rounding
		// fractional padding through offsetWidth and offsetHeight.
		if (clip === 'content-box' && style.boxSizing === 'content-box')
			return style.width !== '0px' && style.height !== '0px';
		const area = getBoxBasedOnBackgroundClip(
			new DOMRect(0, 0, node.offsetWidth, node.offsetHeight),
			style,
			clip,
			1,
		);
		return area.width > 0 && area.height > 0;
	});
};

const paintsBox = (style: CSSStyleDeclaration, node: Element | null) =>
	paintsBackground(style, node, false) ||
	style.backdropFilter !== 'none' ||
	style.borderImageSource !== 'none' ||
	(style.borderWidth !== '0px' &&
		(['Top', 'Right', 'Bottom', 'Left'] as const).some(
			(side) =>
				style[`border${side}Width`] !== '0px' &&
				!isColorTransparent(style[`border${side}Color`]),
		));

// Standard CSS filters cannot restore alpha after opacity(0). A URL
// filter can generate new pixels, so only trust a final zero in that case.
const hasZeroOpacity = (filter: string) =>
	filter.includes('url(')
		? /(?:^| )opacity\(0%?\)$/.test(filter)
		: /(?:^| )opacity\(0%?\)(?: |$)/.test(filter);

const paintsThroughText = (node: Element, style: CSSStyleDeclaration) =>
	style.display !== 'contents' &&
	style.backgroundClip.includes('text') &&
	(!(node instanceof HTMLElement) ||
		(node.offsetWidth > 0 && node.offsetHeight > 0)) &&
	paintsBackground(style, node, true);

const graphicSelector =
	'rect, circle, ellipse, path, polygon, polyline, line, text, tspan, image, use, foreignObject';

// A hidden use supplies inherited visibility, but a declaration on the
// referenced shape or its group can override it. A definition's own
// computed visibility alone includes ancestors outside the instance.
const restoresVisibility = (
	svg: SVGSVGElement,
	use: SVGUseElement,
	visibility: InternalState['visibility'],
) => {
	const id = getLocalSvgFragmentId(use.href.baseVal, use);
	const target = id && svg.getElementById(id);
	if (!(target instanceof SVGElement)) return false;
	const snapshot = visibility.svgInstances?.get(svg);
	const pending = [{element: target, visible: false}];
	while (pending.length) {
		const {element, visible} = pending.pop()!;
		if (
			element.matches('defs, clipPath, mask, marker, pattern') ||
			(getComputedStyle(element).display === 'none' &&
				!(element instanceof SVGSymbolElement))
		)
			continue;
		const index = snapshot?.authoredElements?.indexOf(element) ?? -1;
		const value =
			snapshot?.visibilityOverrides.get(index) ??
			(element.style.visibility || element.getAttribute('visibility'));
		const painted =
			!value || value === 'inherit' || value === 'unset'
				? visible
				: visibility.get(element) === 'visible';
		if (painted && element.matches(graphicSelector)) return true;
		for (const child of element.children)
			if (child instanceof SVGElement)
				pending.push({element: child, visible: painted});
	}

	return false;
};

// The SVG is serialized as one image. Descendants can restore visibility
// even when the outer viewport is hidden.
const hasVisibleGraphic = (
	svg: SVGSVGElement,
	visibility: InternalState['visibility'],
) => {
	for (const child of svg.querySelectorAll(graphicSelector)) {
		if (
			child.closest('defs, symbol, clipPath, mask, marker, pattern') ||
			(visibility.get(child) !== 'visible' &&
				!(
					child instanceof SVGUseElement &&
					restoresVisibility(svg, child, visibility)
				))
		)
			continue;
		if (!child.getClientRects().length) continue;
		let current: Element | null = child;
		while (current && current !== svg) {
			const style = getComputedStyle(current);
			if (style.opacity === '0' || hasZeroOpacity(style.filter)) break;
			current = current.parentElement;
		}

		if (current === svg) return true;
	}

	return false;
};

// A terminal flood paints even with an empty source. Its primitive
// subregion defaults to the filter region and cannot extend beyond it.
const floodBounds = (node: Element, filter: string) => {
	if (!(node instanceof HTMLElement) || !filter.includes('url(')) return null;
	const geometry = getSvgFilterGeometry({
		filter,
		ownerDocument: node.ownerDocument,
		width: node.offsetWidth,
		height: node.offsetHeight,
		zoom: 1,
	});
	const last = geometry?.primitives.at(-1);
	if (!geometry || !(last instanceof SVGFEFloodElement)) return null;
	const flood = getComputedStyle(last);
	if (flood.floodOpacity === '0' || isColorTransparent(flood.floodColor))
		return null;
	const {rect} = geometry;
	const length = (key: 'x' | 'y' | 'width' | 'height') =>
		last.hasAttribute(key) ? last[key].baseVal.value : rect[key];
	const x = length('x');
	const y = length('y');
	const left = Math.max(rect.left, x);
	const top = Math.max(rect.top, y);
	const right = Math.min(rect.right, x + length('width'));
	const bottom = Math.min(rect.bottom, y + length('height'));
	if (right <= left || bottom <= top) return null;
	return projectBox(
		node,
		node.getBoundingClientRect(),
		new DOMRect(left, top, right - left, bottom - top),
	);
};

// A painted overlay can flatten the canvas into the parent. Use rendered
// text so hidden captions and metadata do not change the edge sampling.
const inspectCanvasParent = (
	parent: Element,
	visibility: InternalState['visibility'],
	zoom: CanvasZoom,
	clips: ClipCache,
) => {
	const painted: CanvasPaint[] = [];

	// The background belongs to the clipping element, but its mask also
	// paints descendant text whose own fill can be transparent.
	const textClips = new WeakSet<Node>();
	if (paintsThroughText(parent, getComputedStyle(parent)))
		textClips.add(parent);
	const walker = parent.ownerDocument.createTreeWalker(
		parent,
		NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
		{
			acceptNode(node) {
				if (node instanceof Text) return NodeFilter.FILTER_ACCEPT;
				if (!(node instanceof Element)) return NodeFilter.FILTER_SKIP;
				const style = getComputedStyle(node);
				if (
					style.display === 'none' ||
					(style.display !== 'contents' &&
						(hasTransparentMask(style.maskImage, style) ||
							((style.backfaceVisibility === 'hidden' ||
								style.clipPath !== 'none') &&
								(node instanceof HTMLElement || node instanceof SVGElement) &&
								zoom.isCulled(node, style)) ||
							style.opacity === '0' ||
							hasZeroOpacity(style.filter)))
				)
					return NodeFilter.FILTER_REJECT;
				if (
					(node.parentNode && textClips.has(node.parentNode)) ||
					((visibility.get(node) ?? 'visible') === 'visible' &&
						paintsThroughText(node, style))
				)
					textClips.add(node);
				// The walker inspects descendants separately. A comment or hidden
				// child does not make a transparent wrapper paint.
				const visible = (visibility.get(node) ?? 'visible') === 'visible';
				const graphic =
					node instanceof SVGSVGElement && hasVisibleGraphic(node, visibility);
				if (graphic && (!visible || style.display === 'contents'))
					painted.push({element: node, bounds: null});
				// Visibility can be restored by descendants. Skip the hidden box but
				// keep looking for visible overlays as well as text below it.
				if (visible && style.display !== 'contents') {
					const flood = floodBounds(node, style.filter);
					if (flood) painted.push({element: node, bounds: flood});
					const bitmap = overflowingBitmap(node, style);
					if (bitmap) painted.push({element: node, bounds: bitmap});
					const shadows =
						style.boxShadow === 'none'
							? []
							: parseBoxShadow(style.boxShadow).filter(
									({color}) => !isColorTransparent(color),
								);
					if (
						graphic ||
						(!bitmap && isReplacedElement(node)) ||
						paintsBox(style, node) ||
						// A sharp, unshifted inset with no spread cuts out the
						// entire padding box when the corners are square.
						shadows.some(
							({inset, offsetX, offsetY, blurRadius, spreadRadius}) =>
								inset &&
								(offsetX !== 0 ||
									offsetY !== 0 ||
									blurRadius !== 0 ||
									spreadRadius > 0 ||
									style.borderRadius !== '0px'),
						)
					) {
						painted.push({element: node, bounds: null});
					}

					if (node instanceof HTMLElement) {
						// projectBox applies effective CSS zoom to local lengths.
						const stroke = parseOutlineWidth(style.outlineWidth);
						if (
							stroke > 0 &&
							style.outlineStyle !== 'none' &&
							style.outlineStyle !== 'hidden' &&
							!isColorTransparent(style.outlineColor)
						) {
							// Test the four strips separately. A canvas can sit entirely
							// inside the unpainted center of an outline.
							const outset = stroke + parseOutlineOffset(style.outlineOffset);
							const x = -outset;
							const w = node.offsetWidth + 2 * outset;
							const h = node.offsetHeight + 2 * outset;
							const box = node.getBoundingClientRect();
							for (const local of [
								new DOMRect(x, x, w, stroke),
								new DOMRect(x, x + h - stroke, w, stroke),
								new DOMRect(x, x, stroke, h),
								new DOMRect(x + w - stroke, x, stroke, h),
							]) {
								if (local.width > 0 && local.height > 0)
									painted.push({
										element: node,
										bounds: projectBox(node, box, local),
									});
							}
						}

						for (const shadow of shadows) {
							if (shadow.inset) continue;
							// A zero-offset outset shadow inside the border box is knocked out.
							if (
								!shadow.offsetX &&
								!shadow.offsetY &&
								!shadow.blurRadius &&
								shadow.spreadRadius <= 0
							)
								continue;
							const extent =
								getBoxShadowBlurMargin(shadow.blurRadius) + shadow.spreadRadius;
							const local = new DOMRect(
								shadow.offsetX - extent,
								shadow.offsetY - extent,
								node.offsetWidth + 2 * extent,
								node.offsetHeight + 2 * extent,
							);
							if (local.width > 0 && local.height > 0)
								painted.push({
									element: node,
									bounds: projectBox(node, node.getBoundingClientRect(), local),
								});
						}
					}
				}

				// A drawable canvas can have real text ranges. Only its bitmap paints.
				return node instanceof HTMLCanvasElement ||
					node instanceof SVGSVGElement
					? NodeFilter.FILTER_REJECT
					: NodeFilter.FILTER_SKIP;
			},
		},
	);
	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const host = node.parentElement;
		if (
			!node.nodeValue ||
			!(host instanceof HTMLElement) ||
			(visibility.get(host) ?? 'visible') !== 'visible'
		)
			continue;
		const text = getComputedStyle(host);
		// Preserved spaces can carry decorations even without glyph ink.
		const glyphs = Boolean(node.nodeValue.trim());
		const stroke =
			glyphs &&
			text.webkitTextStrokeWidth !== '0px' &&
			!isColorTransparent(text.webkitTextStrokeColor)
				? parseFloat(text.webkitTextStrokeWidth) / 2
				: 0;
		const ink =
			glyphs &&
			(!isColorTransparent(text.webkitTextFillColor) ||
				stroke > 0 ||
				textClips.has(host));
		let decorations: ReturnType<typeof getTextDecorations> | undefined;
		const shadows = !glyphs
			? []
			: parseTextShadow(text.textShadow).filter(
					(shadow) => !isColorTransparent(shadow.color),
				);

		const range = parent.ownerDocument.createRange();
		range.selectNodeContents(node);
		for (const rect of range.getClientRects()) {
			if (!rect.width || !rect.height) continue;
			if (ink && intersectsOverflow(rect, node, clips, null)) return 'caption';
			decorations ??= getTextDecorations({
				span: host,
				computedStyle: text,
				onlyBackgroundClipText: false,
			});
			if (
				!ink &&
				decorations.after.some(({color}) => !isColorTransparent(color)) &&
				intersectsOverflow(rect, node, clips, null)
			)
				return 'caption';
			if (!shadows.length && !stroke && !decorations.before.length) continue;
			// Transform outsets as vectors since the range is in viewport coordinates.
			const {a, b, c, d} = boxTransform(host);
			const xScale = Math.abs(a) + Math.abs(c);
			const yScale = Math.abs(b) + Math.abs(d);
			// The baseline falls within the range. Shift that bound by the
			// underline offset rather than counting a transparent glyph as ink.
			for (const line of decorations.before) {
				if (isColorTransparent(line.color)) continue;
				const offset = roundUnderlineOffset(line.underlineOffset ?? 0);
				const thickness =
					line.style === 'double'
						? 2 * line.thickness + line.doubleUnderlineGap
						: line.thickness;
				const underline = new DOMRect(
					rect.x + c * offset + Math.min(0, c * thickness),
					rect.y + d * offset + Math.min(0, d * thickness),
					rect.width + Math.abs(c) * thickness,
					rect.height + Math.abs(d) * thickness,
				);
				if (intersectsOverflow(underline, node, clips, null)) return 'caption';
			}

			if (stroke) {
				const x = xScale * stroke;
				const y = yScale * stroke;
				const outline = new DOMRect(
					rect.x - x,
					rect.y - y,
					rect.width + 2 * x,
					rect.height + 2 * y,
				);
				if (intersectsOverflow(outline, node, clips, null)) return 'caption';
			}

			for (const {offsetX, offsetY, blurRadius} of shadows) {
				const margin = getBoxShadowBlurMargin(blurRadius) + stroke;
				const dx = xScale * margin;
				const dy = yScale * margin;
				const shadow = new DOMRect(
					rect.x + a * offsetX + c * offsetY - dx,
					rect.y + b * offsetX + d * offsetY - dy,
					rect.width + 2 * dx,
					rect.height + 2 * dy,
				);
				if (intersectsOverflow(shadow, node, clips, null)) return 'caption';
			}
		}
	}

	return painted;
};

// Cache painted children so each canvas can exclude itself
// without walking the same parent again during this frame.
const canvasLayer = (
	canvas: HTMLCanvasElement,
	visibility: InternalState['visibility'],
	zoom: CanvasZoom,
) => {
	const parent = canvas.parentElement;
	if (!parent) return 'alone';
	if (parent.childNodes.length === 1) return 'alone';
	const clips: ClipCache = {
		root: zoom.rootElement,
		area: visibleCanvasArea(zoom),
		clips: new Map(),
	};
	let layer = visibility.canvasLayers.get(parent);
	if (layer === undefined) {
		layer = inspectCanvasParent(parent, visibility, zoom, clips);
		visibility.canvasLayers.set(parent, layer);
	}

	if (layer === 'caption') return layer;
	let bounds: DOMRect | undefined;
	for (const sibling of layer) {
		if (sibling.element === canvas) continue;
		bounds ??= canvas.getBoundingClientRect();
		sibling.bounds ??= sibling.element.getBoundingClientRect();
		// A box clips its descendants, not its own background and border.
		const box = sibling.bounds;
		if (intersectsOverflow(box, sibling.element, clips, bounds)) return 'flat';
	}

	return 'alone';
};

const drawCanvasAtFractionalEdges = (
	ctx: OffscreenCanvasRenderingContext2D,
	canvas: HTMLCanvasElement,
	fit: ObjectFitResult,
	projectedFit: boolean,
) => {
	const m = ctx.getTransform();
	if (
		m.a !== m.d ||
		m.a <= 0 ||
		(!projectedFit && (Number.isInteger(m.a) || !Number.isInteger(m.a * 4))) ||
		m.b !== 0 ||
		m.c !== 0 ||
		!ctx.imageSmoothingEnabled ||
		ctx.filter !== 'none' ||
		ctx.globalCompositeOperation !== 'source-over' ||
		ctx.shadowColor !== 'rgba(0, 0, 0, 0)'
	) {
		return false;
	}

	// Match the canvas float32 coordinates after applying the layer offset.
	const x = Math.fround(m.a * fit.destX + m.e);
	const y = Math.fround(m.d * fit.destY + m.f);
	const width = m.a * fit.destWidth;
	const height = m.d * fit.destHeight;
	// A projected fitted canvas already has its layout origin snapped.
	// Its device edges can fall between quarter pixels at any zoom.
	const edges = [x, y, x + width, y + height];
	if (
		edges.every(Number.isInteger) ||
		(!projectedFit && !edges.every((edge) => Number.isInteger(edge * 4)))
	) {
		return false;
	}

	const originX = Math.fround(m.a * fit.bitmap.x + m.e);
	const originY = Math.fround(m.d * fit.bitmap.y + m.f);
	const fullWidth = fit.bitmap.width * m.a;
	const fullHeight = fit.bitmap.height * m.d;

	const columns = getCanvasSpans({
		start: x,
		length: width,
		origin: originX,
		size: fullWidth,
		sourceSize: canvas.width,
	});
	const rows = getCanvasSpans({
		start: y,
		length: height,
		origin: originY,
		size: fullHeight,
		sourceSize: canvas.height,
	});
	for (const column of columns) {
		for (const row of rows) {
			const clip = new Path2D();
			clip.rect(column.clip, row.clip, column.length, row.length);
			ctx.save();
			try {
				ctx.resetTransform();
				ctx.clip(clip);
				ctx.drawImage(
					canvas,
					column.source,
					row.source,
					column.sourceSize,
					row.sourceSize,
					column.origin,
					row.origin,
					column.size,
					row.size,
				);
			} finally {
				ctx.restore();
			}
		}
	}

	return true;
};

// Whole-pixel translations preserve the layout pixel grid used for snapping.
const preservesPixelGrid = ({a, b, c, d, e, f}: DOMMatrix) =>
	a === 1 &&
	b === 0 &&
	c === 0 &&
	d === 1 &&
	Number.isInteger(e) &&
	Number.isInteger(f);

// A visible pixel may depend on source pixels outside the output frame.
// Crop in device coordinates first so the filter can extend past the image.
const drawVisibleCrop = (
	ctx: OffscreenCanvasRenderingContext2D,
	clip: Path2D,
	draw: (target: OffscreenCanvasRenderingContext2D) => void,
) => {
	if (
		!ctx.filter ||
		ctx.filter === 'none' ||
		!ctx.canvas.width ||
		!ctx.canvas.height
	)
		return false;
	const bounds = parseFilterOutsets(ctx.filter);
	if (!bounds.left && !bounds.right && !bounds.top && !bounds.bottom) {
		return false;
	}

	// A shadow cast to the right pulls in source pixels from the left.
	const left = Math.ceil(bounds.right);
	const top = Math.ceil(bounds.bottom);
	const padX = left + Math.ceil(bounds.left);
	const padY = top + Math.ceil(bounds.top);
	let {width, height} = ctx.canvas;
	// Split only oversized frames. Avoid repeatedly painting huge filter
	// margins for a tiny tile when the filter itself exhausts the budget.
	while (!fitsCropBudget(width + padX, height + padY)) {
		if (width >= height && width > 256) {
			width = Math.ceil(width / 2);
		} else if (height > 256) {
			height = Math.ceil(height / 2);
		} else {
			return false;
		}
	}

	const surface = new OffscreenCanvas(width + padX, height + padY);
	try {
		const target = surface.getContext('2d');
		if (!target) return false;

		const matrix = ctx.getTransform();
		for (let y = 0; y < ctx.canvas.height; y += height) {
			for (let x = 0; x < ctx.canvas.width; x += width) {
				target.clearRect(0, 0, surface.width, surface.height);
				target.save();
				target.setTransform(
					matrix.a,
					matrix.b,
					matrix.c,
					matrix.d,
					matrix.e + left - x,
					matrix.f + top - y,
				);
				target.clip(clip);
				draw(target);
				target.restore();

				// Sample overlapping source regions but composite each pixel once.
				ctx.save();
				try {
					ctx.resetTransform();
					const tile = new Path2D();
					tile.rect(x, y, width, height);
					ctx.clip(tile);
					ctx.drawImage(surface, x - left, y - top);
				} finally {
					ctx.restore();
				}
			}
		}

		return true;
	} finally {
		surface.width = 0;
	}
};

const isSvgImage = (drawable: HTMLImageElement | HTMLCanvasElement) =>
	drawable instanceof HTMLImageElement &&
	(/^data:image\/svg\+xml[\t\n\f\r ]*[;,]/i.test(drawable.currentSrc) ||
		(drawable.currentSrc !== '' &&
			new URL(drawable.currentSrc).pathname.toLowerCase().endsWith('.svg')));

export const canSnapCover = ({
	image,
	style,
	box,
	matrix,
	context,
}: {
	image: HTMLImageElement;
	style: CSSStyleDeclaration;
	box: DOMRect;
	matrix: DOMMatrix;
	context: OffscreenCanvasRenderingContext2D;
}) =>
	(style.objectFit === 'cover' || style.objectFit === 'fill') &&
	matrix.is2D &&
	(matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) &&
	matrix.a === matrix.d &&
	matrix.b === -matrix.c &&
	Math.hypot(matrix.a, matrix.b) > 0 &&
	style.padding === '0px' &&
	style.borderWidth === '0px' &&
	(image.currentCSSZoom ?? 1) === 1 &&
	// The fitted bitmap and crop are snapped after resolving object-position.
	// Keep subpixel slivers out of this path because they can round to zero.
	box.width >= 1 &&
	box.height >= 1 &&
	// At natural size the default fill uses the same bitmap bounds as cover.
	((style.objectFit === 'cover' &&
		box.width < image.naturalWidth &&
		box.height < image.naturalHeight) ||
		(box.width === image.naturalWidth && box.height === image.naturalHeight)) &&
	!image.srcset &&
	!(image.parentElement instanceof HTMLPictureElement) &&
	style.imageRendering === 'auto' &&
	context.imageSmoothingEnabled &&
	context.imageSmoothingQuality === 'low' &&
	/Chrome\/|Chromium\//.test(
		image.ownerDocument.defaultView?.navigator.userAgent ?? '',
	) &&
	!isSvgImage(image) &&
	!hasTranslatedBounds(image, {
		allowIdentityTransform: true,
		checkScroll: true,
	});

/**
 * Draw an image or canvas element using the object-fit CSS property.
 */
const drawReplacedElement = async ({
	visibility,
	snappedCover,
	canvasLayout,
	parentZoom,
	imageCropBuffer,
	layerTranslation,
	drawable,
	dimensions: borderBox,
	snapLayoutBox,
	computedStyle,
	contextToDraw,
}: {
	visibility: InternalState['visibility'];
	snappedCover: boolean;
	canvasLayout: DOMRect | null;
	parentZoom: CanvasZoom | null;
	imageCropBuffer: InternalState['imageCropBuffer'];
	layerTranslation: InternalState['layoutTranslation'] | null;
	drawable: HTMLImageElement | HTMLCanvasElement;
	snapLayoutBox: Parameters<DrawFn>[0]['snapLayoutBox'];
	dimensions: DOMRect;
	computedStyle: CSSStyleDeclaration;
	contextToDraw: OffscreenCanvasRenderingContext2D;
}) => {
	// object-fit and object-position both use the content box. Leave the
	// padding and border to the surrounding box paint.
	const inset =
		computedStyle.padding !== '0px' || computedStyle.borderWidth !== '0px';
	const zoom = drawable.currentCSSZoom ?? 1;
	const content = inset
		? getContentBox(borderBox, computedStyle, zoom)
		: borderBox;
	const userAgent =
		drawable.ownerDocument.defaultView?.navigator.userAgent ?? '';
	const isChromium = /Chrome\/|Chromium\//.test(userAgent);
	const objectFit = parseObjectFit(computedStyle.objectFit);

	const intrinsicSize =
		drawable instanceof HTMLImageElement
			? {width: drawable.naturalWidth, height: drawable.naturalHeight}
			: {width: drawable.width, height: drawable.height};

	const fitted =
		objectFit === 'contain' ||
		objectFit === 'cover' ||
		objectFit === 'scale-down';
	// Firefox also aligns fitted canvas edges before cropping at 1:1.
	// Keep fractional-scale sampling and transformed bounds unchanged.
	const snapFirefoxCanvas =
		drawable instanceof HTMLCanvasElement &&
		fitted &&
		/Firefox\//.test(userAgent) &&
		preservesPixelGrid(contextToDraw.getTransform()) &&
		!hasTranslatedBounds(drawable, null);
	// Resolve length offsets against the unsnapped fill box, then align
	// the bitmap and its clip together in layout space.
	const fillCanvas =
		drawable instanceof HTMLCanvasElement && objectFit === 'fill';
	const defaultFill = fillCanvas && computedStyle.objectPosition === '50% 50%';
	const needsSnapOrigin =
		fitted || (fillCanvas && !defaultFill && Boolean(snapLayoutBox));
	// At the start of a zoom the canvas or its parent can have scale(1).
	// That identity matrix leaves the fitted edges on the layout grid.
	const chromiumCanvas =
		drawable instanceof HTMLCanvasElement &&
		isChromium &&
		(needsSnapOrigin || !Number.isInteger(contextToDraw.getTransform().a)) &&
		!hasTranslatedBounds(
			drawable,
			fitted && contextToDraw.getTransform().isIdentity
				? {allowIdentityTransform: true, checkScroll: true}
				: null,
		);
	// Align default canvas fills in layout space before painting.
	// Keep the fitted canvas path below responsible for its own snapping.
	const dimensions =
		snapLayoutBox &&
		(defaultFill || (isChromium && inset)) &&
		!(chromiumCanvas && needsSnapOrigin)
			? snapLayoutBox(content)
			: content;
	// Firefox rounds the translation separately from the canvas layout box.
	if (defaultFill && dimensions !== content && /Firefox\//.test(userAgent)) {
		const {e, f} = contextToDraw.getTransform();
		dimensions.x = Math.round(dimensions.x + e) - e;
		dimensions.y = Math.round(dimensions.y + f) - f;
	}

	if (dimensions.width <= 0 || dimensions.height <= 0) return;
	const svgImage = isSvgImage(drawable);
	const previousQuality = contextToDraw.imageSmoothingQuality;
	const chromiumImage =
		drawable instanceof HTMLImageElement &&
		!svgImage &&
		computedStyle.imageRendering === 'auto' &&
		contextToDraw.imageSmoothingEnabled &&
		previousQuality === 'low' &&
		isChromium;
	// A precomposed opacity layer can carry the zoom in its raster scale
	// instead of the image transform. Snap the fitted edges in layout space,
	// keeping the fractional offset of the layer's cutout.
	const layerCover =
		!snappedCover &&
		layerTranslation !== null &&
		chromiumImage &&
		objectFit === 'cover' &&
		canSnapCover({
			image: drawable,
			style: computedStyle,
			box: dimensions,
			matrix: contextToDraw.getTransform(),
			context: contextToDraw,
		});
	const snapImage =
		snappedCover ||
		layerCover ||
		(chromiumImage &&
			((dimensions.width < intrinsicSize.width &&
				dimensions.height < intrinsicSize.height) ||
				(dimensions.width === intrinsicSize.width &&
					dimensions.height === intrinsicSize.height)) &&
			preservesPixelGrid(contextToDraw.getTransform()) &&
			!hasTranslatedBounds(drawable, {
				allowIdentityTransform: true,
				checkScroll: true,
			}));
	// Resolve the aspect ratio and percentage position before snapping the
	// fitted edges. A rounded layout width can move a cover crop by a pixel.
	const fitSize = canvasLayout ?? dimensions;
	// A parent zoom moves the fitted edges off the layout grid even when
	// the canvas has whole CSS dimensions. Sample the edge pixel centers
	// instead of blending the outer rows with the background a second time.
	const layer =
		parentZoom && drawable instanceof HTMLCanvasElement
			? canvasLayer(drawable, visibility, parentZoom)
			: null;
	const projectedFit =
		drawable instanceof HTMLCanvasElement &&
		(canvasLayout !== null || defaultFill) &&
		(layer === 'caption' ||
			(layer === 'alone' && !defaultFill) ||
			fitSize.width !== dimensions.width ||
			fitSize.height !== dimensions.height);
	const snapOrigin = snappedCover
		? dimensions
		: (chromiumCanvas && needsSnapOrigin) || snapFirefoxCanvas || snapImage
			? drawable.getBoundingClientRect()
			: null;
	const result = calculateObjectFit({
		visibleOverflow: getVisibleOverflow(computedStyle, userAgent),
		quantizePosition: snapImage,
		objectFit,
		objectPosition: computedStyle.objectPosition,
		// The layer matrix already accounts for the fractional offset of
		// the scaled ancestor. Only snap the image within that layer.
		snapOrigin:
			layerCover && snapOrigin
				? {
						left: snapOrigin.left - layerTranslation.x,
						top: snapOrigin.top - layerTranslation.y,
					}
				: snapOrigin,
		containerSize: {
			width: fitSize.width,
			height: fitSize.height,
			left: dimensions.left,
			top: dimensions.top,
		},
		zoom,
		contentOffset: inset
			? {
					left: dimensions.left - borderBox.left,
					top: dimensions.top - borderBox.top,
				}
			: null,
		intrinsicSize,
	});

	if (result.destWidth === 0 || result.destHeight === 0) {
		return;
	}

	if (
		parentZoom &&
		layer !== 'caption' &&
		isChromium &&
		fitted &&
		drawable instanceof HTMLCanvasElement &&
		computedStyle.imageRendering === 'auto' &&
		drawPaintedZoom(
			contextToDraw,
			drawable,
			result,
			imageCropBuffer,
			layer === 'flat',
		)
	)
		return;

	// Responsive sources have density-corrected natural sizes. Like SVGs,
	// crop the destination to avoid indexing decoded pixels with CSS units.
	const responsiveCrop =
		chromiumImage &&
		(drawable.srcset || drawable.parentElement instanceof HTMLPictureElement) &&
		(result.sourceWidth !== intrinsicSize.width ||
			result.sourceHeight !== intrinsicSize.height);
	if (svgImage || responsiveCrop) {
		const scaleX = result.destWidth / result.sourceWidth;
		const scaleY = result.destHeight / result.sourceHeight;
		const destX = result.destX - result.sourceX * scaleX;
		const destY = result.destY - result.sourceY * scaleY;
		const destWidth = intrinsicSize.width * scaleX;
		const destHeight = intrinsicSize.height * scaleY;

		// Keep clipping, filter allocation and compositing on the same pixel
		// grid as the fitted bitmap, even when the layout box is fractional.
		const box = snapImage
			? new DOMRect(
					result.destX,
					result.destY,
					result.destWidth,
					result.destHeight,
				)
			: dimensions;
		const overflowsBox =
			destX < box.left ||
			destY < box.top ||
			destX + destWidth > box.left + box.width ||
			destY + destHeight > box.top + box.height;

		if (!overflowsBox) {
			contextToDraw.drawImage(drawable, destX, destY, destWidth, destHeight);
			return;
		}

		// Crop on a separate canvas instead of clipping this context, so that a
		// CSS filter set on this context (e.g. blur) can still extend past the box.
		const {a, b, c, d} = contextToDraw.getTransform();
		const cropWidth = Math.max(1, Math.ceil(box.width * Math.hypot(a, b)));
		const cropHeight = Math.max(1, Math.ceil(box.height * Math.hypot(c, d)));
		// The transformed box can be much larger than the visible frame.
		// Limit filter work to the frame and its contributing pixels.
		// Clip directly if no overflow is needed or even that exceeds budget.
		if (
			!fitsCropBudget(cropWidth, cropHeight) ||
			(responsiveCrop && contextToDraw.filter === 'none')
		) {
			const clip = new Path2D();
			clip.rect(box.left, box.top, box.width, box.height);
			const draw = (target: OffscreenCanvasRenderingContext2D) =>
				target.drawImage(drawable, destX, destY, destWidth, destHeight);
			if (drawVisibleCrop(contextToDraw, clip, draw)) return;

			contextToDraw.save();
			try {
				contextToDraw.clip(clip);
				draw(contextToDraw);
			} finally {
				contextToDraw.restore();
			}

			return;
		}

		const crop = new OffscreenCanvas(cropWidth, cropHeight);
		const cropContext = crop.getContext('2d');
		if (!cropContext) {
			throw new Error('Could not get 2D context to crop image');
		}

		cropContext.scale(cropWidth / box.width, cropHeight / box.height);
		cropContext.drawImage(
			drawable,
			destX - box.left,
			destY - box.top,
			destWidth,
			destHeight,
		);
		contextToDraw.drawImage(crop, box.left, box.top, box.width, box.height);
		return;
	}

	const previousSmoothing = contextToDraw.imageSmoothingEnabled;
	using _restoreImageSmoothing = {
		[Symbol.dispose]: () => {
			contextToDraw.imageSmoothingEnabled = previousSmoothing;
			contextToDraw.imageSmoothingQuality = previousQuality;
		},
	};
	if (computedStyle.imageRendering === 'pixelated') {
		contextToDraw.imageSmoothingEnabled = false;
	}

	// Preserve the concrete destination size when the entire image is visible.
	if (
		drawable instanceof HTMLImageElement &&
		result.sourceX === 0 &&
		result.sourceY === 0 &&
		result.sourceWidth === intrinsicSize.width &&
		result.sourceHeight === intrinsicSize.height
	) {
		// The output scale and CSS transforms can shrink a bitmap even when
		// the layout box matches its intrinsic size.
		if (chromiumImage) {
			const {a, b, c, d} = contextToDraw.getTransform();
			if (
				result.destWidth * Math.hypot(a, b) < intrinsicSize.width ||
				result.destHeight * Math.hypot(c, d) < intrinsicSize.height
			) {
				contextToDraw.imageSmoothingQuality = 'medium';
			}
		}

		contextToDraw.drawImage(
			drawable,
			result.destX,
			result.destY,
			result.destWidth,
			result.destHeight,
		);
		return;
	}

	if (
		isChromium &&
		drawable instanceof HTMLCanvasElement &&
		((defaultFill &&
			Number.isInteger(borderBox.x) &&
			Number.isInteger(borderBox.y)) ||
			((objectFit === 'cover' || objectFit === 'contain') &&
				computedStyle.objectPosition === '50% 50%' &&
				computedStyle.borderRadius === '0px')) &&
		Number.isInteger(borderBox.width) &&
		Number.isInteger(borderBox.height) &&
		drawRoundedCanvas({
			ctx: contextToDraw,
			canvas: drawable,
			fit: result,
			style: computedStyle,
			buffers: imageCropBuffer,
		})
	)
		return;
	if (
		(chromiumCanvas || projectedFit) &&
		// A painted parent in software Chromium clips the crop at pixel centers.
		// Leave transparent parents on the existing bitmap sampling path.
		!(
			projectedFit &&
			parentZoom &&
			hasHardImageEdges() &&
			drawable.parentElement &&
			!isColorTransparent(
				getComputedStyle(drawable.parentElement).backgroundColor,
			)
		) &&
		drawCanvasAtFractionalEdges(contextToDraw, drawable, result, projectedFit)
	) {
		return;
	}

	if (
		chromiumImage &&
		(objectFit === 'cover' || objectFit === 'none') &&
		(await drawCroppedImage({
			ctx: contextToDraw,
			image: drawable,
			fit: result,
			buffers: imageCropBuffer,
			// Software Chromium samples the scaled layer directly. Copying
			// the source first changes the colors along interior edges.
			snapped: snapImage && !(layerCover && hasHardImageEdges()),
		}))
	)
		return;

	if (
		drawable instanceof HTMLCanvasElement &&
		drawRotatedCanvas(contextToDraw, drawable, result, computedStyle)
	)
		return;

	// Use the 9-argument drawImage to support source cropping (for cover mode)
	contextToDraw.drawImage(
		drawable,
		result.sourceX,
		result.sourceY,
		result.sourceWidth,
		result.sourceHeight,
		result.destX,
		result.destY,
		result.destWidth,
		result.destHeight,
	);
};

export const drawDomElement = (
	node: HTMLElement | SVGElement,
	{visibility, imageCropBuffer, layoutRoot, layoutTranslation}: InternalState,
	snappedCover: boolean,
	canvasLayout: DOMRect | null,
	zoom: CanvasZoom | null,
) => {
	const domDrawFn: DrawFn = async ({
		snapLayoutBox,
		dimensions,
		contextToDraw,
		computedStyle,
	}) => {
		// Handle SVG elements separately - they use "contain" behavior by default
		if (node instanceof SVGSVGElement) {
			const drawable = await turnSvgIntoDrawable(node, null, visibility);
			const userAgent =
				node.ownerDocument.defaultView?.navigator.userAgent ?? '';
			drawSvg({
				drawable,
				dimensions,
				contextToDraw,
				readback:
					/AppleWebKit/.test(userAgent) &&
					!/Chrome\/|Chromium\/|Android/.test(userAgent) &&
					Boolean(node.querySelector('text, foreignObject')) &&
					!node.querySelector('feImage'),
			});
			return;
		}

		// Handle replaced elements (img, canvas) with object-fit support
		if (node instanceof HTMLImageElement || node instanceof HTMLCanvasElement) {
			try {
				await drawReplacedElement({
					visibility,
					snappedCover,
					canvasLayout,
					parentZoom: zoom,
					imageCropBuffer,
					layerTranslation: layoutRoot ? layoutTranslation : null,
					snapLayoutBox,
					drawable: node,
					dimensions,
					computedStyle,
					contextToDraw,
				});
			} catch (err) {
				if (node instanceof HTMLImageElement) {
					const readableError = getReadableImageError(err, node);
					if (readableError) {
						throw readableError;
					}
				}

				throw err;
			}
		}
	};

	return domDrawFn;
};
