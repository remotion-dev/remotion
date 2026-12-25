import {
	parsePosition,
	resolvePosition,
	resolveLengthPercentage,
	splitAtTopLevel,
} from './background-image-rect';
import {getFragmentTarget, getLocalSvgFragmentId} from './local-svg-fragment';
type ClipPathNone = {type: 'none'};
type ClipPathReference = {type: 'url'; source: string};
type ClipPathPolygon = {
	type: 'polygon';
	fillRule: CanvasFillRule;
	points: {x: number; y: number}[];
};
type ClipPathPath = {type: 'path'; d: string; fillRule: CanvasFillRule};
type ClipPathCircle = {
	type: 'circle';
	radius: number;
	cx: number;
	cy: number;
};
type ClipPathEllipse = {
	type: 'ellipse';
	rx: number;
	ry: number;
	cx: number;
	cy: number;
};
type ClipPathInset = {
	type: 'inset';
	top: number;
	right: number;
	bottom: number;
	left: number;
};

type ParsedClipPath =
	| ClipPathNone
	| ClipPathReference
	| ClipPathPolygon
	| ClipPathPath
	| ClipPathCircle
	| ClipPathEllipse
	| ClipPathInset;

function parsePolygon(args: string, rect: DOMRect): ClipPathPolygon {
	const pointStrings = splitAtTopLevel(args, ',');
	const rule = pointStrings[0].trim();
	const fillRule: CanvasFillRule = rule === 'evenodd' ? 'evenodd' : 'nonzero';
	if (rule === 'evenodd' || rule === 'nonzero') {
		pointStrings.shift();
	}

	const points = pointStrings.map((pointStr) => {
		const [x, y] = splitAtTopLevel(pointStr.trim(), ' ');
		return {
			x:
				resolveLengthPercentage({value: x, percentageBasis: rect.width}) +
				rect.left,
			y:
				resolveLengthPercentage({value: y, percentageBasis: rect.height}) +
				rect.top,
		};
	});

	return {type: 'polygon', points, fillRule};
}

function parsePath(args: string): ClipPathPath {
	const match = args.match(/^(?:(nonzero|evenodd)\s*,\s*)?["'](.+)["']$/);
	if (!match) {
		return {
			type: 'path',
			d: args.replace(/["']/g, ''),
			fillRule: 'nonzero',
		};
	}

	const fillRule: CanvasFillRule =
		match[1] === 'evenodd' ? 'evenodd' : 'nonzero';
	return {type: 'path', d: match[2], fillRule};
}

// Computed styles omit the default closest-side radius, including the
// space before "at". Keep calc() terms intact when separating the axes.
function parseRadialClip(args: string, rect: DOMRect) {
	const [size, position = 'center'] = args.split(/\bat\b/);
	const {x, y} = parsePosition(position.trim());
	return {
		radii: splitAtTopLevel(size.trim(), ' '),
		x: resolvePosition({containerSize: rect.width, imageSize: 0, value: x}),
		y: resolvePosition({containerSize: rect.height, imageSize: 0, value: y}),
	};
}

function resolveClipRadius(
	value: string | undefined,
	percentageBasis: number,
	distances: number[],
) {
	if (!value || value === 'closest-side') return Math.min(...distances);
	if (value === 'farthest-side') return Math.max(...distances);
	return Math.max(0, resolveLengthPercentage({value, percentageBasis}));
}

function parseCircle(args: string, rect: DOMRect): ClipPathCircle {
	const {x, y, radii} = parseRadialClip(args, rect);
	return {
		type: 'circle',
		cx: rect.left + x,
		cy: rect.top + y,
		radius: resolveClipRadius(
			radii[0],
			Math.hypot(rect.width, rect.height) / Math.SQRT2,
			[
				Math.abs(x),
				Math.abs(rect.width - x),
				Math.abs(y),
				Math.abs(rect.height - y),
			],
		),
	};
}

function parseEllipse(args: string, rect: DOMRect): ClipPathEllipse {
	const {x, y, radii} = parseRadialClip(args, rect);
	return {
		type: 'ellipse',
		cx: rect.left + x,
		cy: rect.top + y,
		rx: resolveClipRadius(radii[0], rect.width, [
			Math.abs(x),
			Math.abs(rect.width - x),
		]),
		ry: resolveClipRadius(radii[1], rect.height, [
			Math.abs(y),
			Math.abs(rect.height - y),
		]),
	};
}

function parseInset(args: string, rect: DOMRect): ClipPathInset {
	const [insetPart] = args.split(/\s+round\s+/);
	// Expand the shorthand before resolving percentages against each axis.
	const [top, right = top, bottom = top, left = right] = splitAtTopLevel(
		insetPart,
		' ',
	);
	return {
		type: 'inset',
		top: resolveLengthPercentage({value: top, percentageBasis: rect.height}),
		right: resolveLengthPercentage({value: right, percentageBasis: rect.width}),
		bottom: resolveLengthPercentage({
			value: bottom,
			percentageBasis: rect.height,
		}),
		left: resolveLengthPercentage({value: left, percentageBasis: rect.width}),
	};
}

export function parseClipPath(clipPath: string, rect: DOMRect): ParsedClipPath {
	if (clipPath === 'none' || clipPath === '') {
		return {type: 'none'};
	}

	if (clipPath.startsWith('url(') && clipPath.endsWith(')')) {
		return {
			type: 'url',
			source: clipPath
				.slice(4, -1)
				.trim()
				.replace(/^(["'])(.*)\1$/, '$2'),
		};
	}

	const polygonMatch = clipPath.match(/^polygon\((.+)\)$/);
	if (polygonMatch) {
		return parsePolygon(polygonMatch[1], rect);
	}

	const pathMatch = clipPath.match(/^path\((.+)\)$/);
	if (pathMatch) {
		return parsePath(pathMatch[1]);
	}

	const circleMatch = clipPath.match(/^circle\((.*)\)$/);
	if (circleMatch) {
		return parseCircle(circleMatch[1], rect);
	}

	const ellipseMatch = clipPath.match(/^ellipse\((.*)\)$/);
	if (ellipseMatch) {
		return parseEllipse(ellipseMatch[1], rect);
	}

	const insetMatch = clipPath.match(/^inset\((.+)\)$/);
	if (insetMatch) {
		return parseInset(insetMatch[1], rect);
	}

	return {type: 'none'};
}

// Resolve local resources once for the native HTML mask and SVG vector paths.
const getReferencedClipPath = (
	source: string,
	element: Element,
): SVGClipPathElement | null => {
	const id = getLocalSvgFragmentId(source, element);
	if (id === null) return null;
	const resource = element.ownerDocument.getElementById(id);
	if (!(resource instanceof SVGClipPathElement)) return null;
	return resource;
};

const getReferencedShape = (
	source: string,
	element: Element,
	rect: DOMRect,
): {path: Path2D; fillRule: CanvasFillRule} | null => {
	const resource = getReferencedClipPath(source, element);
	if (!resource) return null;
	const children = Array.from(resource.children).filter(
		(node) => getComputedStyle(node).display !== 'none',
	);
	const path = new Path2D();
	if (children.length === 0) return {path, fillRule: 'nonzero'};
	// Multiple shapes need union coverage rather than a combined winding rule.
	if (children.length !== 1) return null;
	const child = children[0];
	if (
		!(
			child instanceof SVGRectElement ||
			child instanceof SVGPolygonElement ||
			child instanceof SVGPathElement
		)
	)
		return null;
	if (
		child instanceof SVGRectElement &&
		(child.rx.baseVal.valueInSpecifiedUnits > 0 ||
			child.ry.baseVal.valueInSpecifiedUnits > 0)
	)
		return null;
	const objectBoundingBox =
		resource.clipPathUnits.baseVal ===
		SVGUnitTypes.SVG_UNIT_TYPE_OBJECTBOUNDINGBOX;
	const length = (value: SVGLength) =>
		objectBoundingBox && value.unitType === SVGLength.SVG_LENGTHTYPE_PERCENTAGE
			? value.valueInSpecifiedUnits / 100
			: value.value;
	const matrix = new DOMMatrix().translate(rect.left, rect.top);
	if (objectBoundingBox) matrix.scaleSelf(rect.width, rect.height);
	for (let i = 0; i < resource.transform.baseVal.numberOfItems; i++)
		matrix.multiplySelf(resource.transform.baseVal.getItem(i).matrix);
	for (let i = 0; i < child.transform.baseVal.numberOfItems; i++)
		matrix.multiplySelf(child.transform.baseVal.getItem(i).matrix);
	let shape: Path2D;
	if (child instanceof SVGRectElement) {
		shape = new Path2D();
		const width = length(child.width.baseVal);
		const height = length(child.height.baseVal);
		if (width > 0 && height > 0)
			shape.rect(
				length(child.x.baseVal),
				length(child.y.baseVal),
				width,
				height,
			);
	} else if (child instanceof SVGPolygonElement) {
		shape = new Path2D();
		for (let i = 0; i < child.points.numberOfItems; i++) {
			const point = child.points.getItem(i);
			if (i === 0) shape.moveTo(point.x, point.y);
			else shape.lineTo(point.x, point.y);
		}

		shape.closePath();
	} else {
		shape = new Path2D(child.getAttribute('d') ?? '');
	}

	path.addPath(shape, matrix);
	return {
		path,
		fillRule:
			getComputedStyle(child).clipRule === 'evenodd' ? 'evenodd' : 'nonzero',
	};
};

const isClipShape = (node: Element): node is SVGGeometryElement =>
	node instanceof SVGRectElement ||
	node instanceof SVGCircleElement ||
	node instanceof SVGEllipseElement ||
	node instanceof SVGPolygonElement ||
	node instanceof SVGPolylineElement ||
	node instanceof SVGPathElement;

// Only direct, same-document geometry is valid here. Do not follow chains of uses.
export const getClipTemplate = (use: SVGUseElement) => {
	const id = getLocalSvgFragmentId(use.href.baseVal, use);
	if (!id) return null;
	const target = getFragmentTarget(use, id);
	return target && isClipShape(target) ? target : null;
};

// A shape can itself be clipped. Only move its clip into an isolated
// mask when the referenced geometry is self-contained.
export const getInnerClip = (node: Element, value: string) => {
	if (!value.startsWith('url(') || !isClipShape(node)) return null;
	const parsed = parseClipPath(value, new DOMRect());
	if (parsed.type !== 'url') return null;
	const inner = getReferencedClipPath(parsed.source, node);
	if (
		!inner ||
		inner.ownerSVGElement !== node.ownerSVGElement ||
		getComputedStyle(inner).clipPath !== 'none'
	)
		return null;
	return Array.from(inner.children).every(
		(child) =>
			isClipShape(child) && getComputedStyle(child).clipPath === 'none',
	)
		? inner
		: null;
};

const insetRadius = / round ([0-9.]+)px\)$/;

// Drawing a zoomed video or canvas into an intermediate bitmap resamples it
// before scaling. Keep a single canvas on the destination grid when the clip
// can be represented by one circular radius.
const canClipCanvas = (element: HTMLElement, clipPath: string) => {
	const parent = element.parentElement;
	const canvas = element.firstChild;
	const match = insetRadius.exec(clipPath);
	if (
		!(canvas instanceof HTMLCanvasElement) ||
		canvas.nextSibling ||
		!parent ||
		!match ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent)
	)
		return false;
	const style = getComputedStyle(element);
	if (
		style.transform === 'none' ||
		// Canvas zoom can snap an overflow host after we measure its bounds.
		// Keep the mask unless those bounds will drive the clip unchanged.
		style.overflowX !== 'visible' ||
		style.overflowY !== 'visible' ||
		style.position !== 'absolute' ||
		style.scale !== 'none' ||
		style.translate !== 'none' ||
		style.rotate !== 'none' ||
		style.offsetPath !== 'none' ||
		style.opacity !== '1' ||
		style.filter !== 'none' ||
		style.maskImage !== 'none' ||
		style.mixBlendMode !== 'normal' ||
		style.backdropFilter !== 'none' ||
		style.borderWidth !== '0px' ||
		style.backgroundImage !== 'none' ||
		style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
		style.boxShadow !== 'none' ||
		style.outlineStyle !== 'none' ||
		element.currentCSSZoom !== 1
	)
		return false;
	const m = new DOMMatrixReadOnly(style.transform);
	if (
		!m.is2D ||
		m.a !== m.d ||
		m.a <= 1 ||
		m.b !== 0 ||
		m.c !== 0 ||
		element.offsetParent !== parent ||
		getComputedStyle(parent).overflowY !== 'hidden'
	)
		return false;
	// Only the straight part of the wipe can intersect the parent. Keep
	// the mask for visible corners and allow for rounded layout metrics.
	const radius = Number(match[1]);
	const height = element.offsetHeight;
	const inset = parseInset(
		clipPath.slice(6, -1),
		new DOMRect(0, 0, element.offsetWidth, height),
	);
	// A direct canvas clip snaps fractional edges in software Chromium.
	// Preserve the mask when any visible edge needs partial coverage.
	const bounds = element.getBoundingClientRect();
	const viewport = parent.getBoundingClientRect();
	if (
		getComputedStyle(parent).overflowX !== 'hidden' ||
		Math.abs(bounds.width - element.offsetWidth * m.a) > 0.001 ||
		Math.abs(bounds.height - height * m.d) > 0.001
	)
		return false;
	// CSSOM bounds already include ancestor transforms. Only translations
	// preserve the local inset axes and edge order used below.
	for (let node: Element | null = parent; node; node = node.parentElement) {
		const ancestor = getComputedStyle(node);
		if (
			ancestor.scale !== 'none' ||
			ancestor.rotate !== 'none' ||
			ancestor.offsetPath !== 'none' ||
			ancestor.perspective !== 'none'
		)
			return false;
		if (ancestor.transform === 'none') continue;
		const matrix = new DOMMatrixReadOnly(ancestor.transform);
		if (
			!matrix.is2D ||
			matrix.a !== 1 ||
			matrix.d !== 1 ||
			matrix.b !== 0 ||
			matrix.c !== 0
		)
			return false;
	}

	const left = bounds.left + inset.left * m.a;
	const right = bounds.right - inset.right * m.a;
	const aligned = (x: number) =>
		x <= viewport.left ||
		x >= viewport.right ||
		Math.abs(x - Math.round(x)) < 0.0001;
	return (
		aligned(left) &&
		aligned(right) &&
		bounds.top + (inset.top + radius + 1) * m.d <= viewport.top &&
		bounds.bottom - (inset.bottom + radius + 1) * m.d >= viewport.bottom
	);
};

export const getSvgClipForPrecompositing = (
	clipPath: string,
	element: Element,
	filteredSvg: boolean,
	surface: {scale: number; x: number; y: number} | null,
): SVGClipPathElement | string | null => {
	if (
		element instanceof HTMLElement &&
		clipPath.startsWith('inset(') &&
		clipPath.includes(' round ') &&
		// A translated opacity layer can start between device pixels even at 1x.
		((surface !== null &&
			(!Number.isInteger(surface.scale) ||
				!Number.isInteger(surface.x * surface.scale) ||
				!Number.isInteger(surface.y * surface.scale))) ||
			!canClipCanvas(element, clipPath))
	)
		return clipPath;
	if (!clipPath.startsWith('url(')) return null;
	const parsed = parseClipPath(clipPath, new DOMRect());
	if (parsed.type !== 'url') return null;
	const resource = getReferencedClipPath(parsed.source, element);
	if (!resource) return null;
	const children = Array.from(resource.children).filter(
		(node) =>
			node instanceof SVGGraphicsElement &&
			getComputedStyle(node).display !== 'none',
	);
	// The isolated mask carries one level of geometry dependencies. Keep deeper clips
	// in the source SVG, where their sibling definitions remain available.
	if (filteredSvg && !(element instanceof HTMLElement)) {
		// A local use inherits clip-rule from the instance unless the template
		// supplies its own rule. Keep both in the original stylesheet cascade.
		if (
			element.contains(resource) &&
			children.some(
				(child) =>
					child instanceof SVGUseElement &&
					element.contains(getClipTemplate(child)),
			)
		)
			return null;
		const hasClip = (node: Element) =>
			getComputedStyle(node).clipPath !== 'none';
		if (
			hasClip(resource) ||
			children.some((node) => {
				const value = getComputedStyle(node).clipPath;
				if (value !== 'none') return !getInnerClip(node, value);
				const template =
					node instanceof SVGUseElement ? getClipTemplate(node) : null;
				return template !== null && hasClip(template);
			})
		)
			return null;
	}

	// HTML targets use an isolated SVG mask. Native clipPath painting
	// unions overlapping shapes even when their winding directions differ.
	if (
		element instanceof HTMLElement ||
		(filteredSvg && children.length === 1)
	) {
		return children.every(
			(node) =>
				isClipShape(node) ||
				(node instanceof SVGUseElement && getClipTemplate(node) !== null),
		)
			? resource
			: null;
	}

	if (children.length < 2) return null;
	return children.every(
		(node) =>
			node instanceof SVGRectElement &&
			node.rx.baseVal.valueInSpecifiedUnits === 0 &&
			node.ry.baseVal.valueInSpecifiedUnits === 0,
	)
		? resource
		: null;
};

export const getInsetRect = (rect: DOMRect, inset: ClipPathInset) =>
	new DOMRect(
		rect.left + inset.left,
		rect.top + inset.top,
		Math.max(0, rect.width - inset.left - inset.right),
		Math.max(0, rect.height - inset.top - inset.bottom),
	);

export function setClipPath({
	ctx,
	clipPath,
	rect,
	element,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	clipPath: string;
	rect: DOMRect;
	element: Element;
}): () => void {
	const parsed = parseClipPath(clipPath, rect);

	if (parsed.type === 'none') {
		return () => {};
	}

	ctx.save();

	switch (parsed.type) {
		case 'url': {
			const shape = getReferencedShape(parsed.source, element, rect);
			if (shape) ctx.clip(shape.path, shape.fillRule);
			break;
		}

		case 'polygon': {
			ctx.beginPath();
			for (let i = 0; i < parsed.points.length; i++) {
				const point = parsed.points[i];
				if (i === 0) {
					ctx.moveTo(point.x, point.y);
				} else {
					ctx.lineTo(point.x, point.y);
				}
			}

			ctx.closePath();
			ctx.clip(parsed.fillRule);
			break;
		}

		case 'path': {
			const path2d = new Path2D();
			const offsetMatrix = new DOMMatrix().translate(rect.left, rect.top);
			path2d.addPath(new Path2D(parsed.d), offsetMatrix);
			ctx.clip(path2d, parsed.fillRule);
			break;
		}

		case 'circle': {
			ctx.beginPath();
			ctx.arc(parsed.cx, parsed.cy, parsed.radius, 0, Math.PI * 2);
			ctx.closePath();
			ctx.clip();
			break;
		}

		case 'ellipse': {
			ctx.beginPath();
			ctx.ellipse(
				parsed.cx,
				parsed.cy,
				parsed.rx,
				parsed.ry,
				0,
				0,
				Math.PI * 2,
			);
			ctx.closePath();
			ctx.clip();
			break;
		}

		case 'inset': {
			const {x, y, width, height} = getInsetRect(rect, parsed);
			ctx.beginPath();
			// Canvas draws negative dimensions in reverse. Opposing CSS
			// insets that meet or cross leave an empty clip instead.
			if (width > 0 && height > 0) {
				const radius = insetRadius.exec(clipPath);
				if (radius) ctx.roundRect(x, y, width, height, Number(radius[1]));
				else ctx.rect(x, y, width, height);
			}

			ctx.clip();
			break;
		}

		default:
			break;
	}

	return () => {
		ctx.restore();
	};
}
