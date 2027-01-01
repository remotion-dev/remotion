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

// Clip dependencies must resolve within the source document. Do not
// follow chains of uses or external paths into the serialized mask.
const getClipTarget = (source: SVGUseElement | SVGTextPathElement) => {
	const id = getLocalSvgFragmentId(source.href.baseVal, source);
	return id ? getFragmentTarget(source, id) : null;
};

export const getClipTextPath = (source: SVGTextPathElement) => {
	const path = getClipTarget(source);
	return path instanceof SVGPathElement ? path : null;
};

const isClipText = (node: Element): node is SVGTextElement =>
	node instanceof SVGTextElement &&
	Array.from(node.querySelectorAll('*')).every(
		(child) =>
			child instanceof SVGTSpanElement ||
			(child instanceof SVGTextPathElement && getClipTextPath(child) !== null),
	);

export const getClipTemplate = (use: SVGUseElement) => {
	const target = getClipTarget(use);
	return target && (isClipShape(target) || isClipText(target)) ? target : null;
};

// A shape or its clipPath can itself be clipped. Only copy a reference
// into the isolated mask when its geometry is self-contained.
export const getInnerClip = (node: Element, value: string) => {
	if (
		!value.startsWith('url(') ||
		(!(node instanceof SVGClipPathElement) &&
			!isClipShape(node) &&
			!isClipText(node))
	)
		return null;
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

export const hasGeometryBox = (clip: string) =>
	/(?:^| )(?:border|padding|content|fill|stroke|view)-box$/.test(clip);

export const usesCssClipMask = (clip: string) =>
	clip.startsWith('shape(') || hasGeometryBox(clip);

export const getSvgClipForPrecompositing = (
	clipPath: string,
	element: Element,
	filteredSvg: boolean,
): SVGClipPathElement | string | null => {
	if (element instanceof HTMLElement && usesCssClipMask(clipPath))
		return clipPath;
	if (
		element instanceof HTMLElement &&
		clipPath.startsWith('inset(') &&
		clipPath.includes(' round ')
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

	// A single shape normally uses Path2D on SVG targets. A clip on its
	// container needs the mask to intersect both paths, even for one shape.
	if (
		element instanceof HTMLElement ||
		(filteredSvg && children.length === 1) ||
		getInnerClip(resource, getComputedStyle(resource).clipPath)
	) {
		return children.every(
			(node) =>
				isClipShape(node) ||
				(element instanceof HTMLElement && isClipText(node)) ||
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
				ctx.rect(x, y, width, height);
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
