import type {InternalState} from '../internal-state';
import type {BorderRadiusCorners} from './border-radius';
import {getOutsetRadius, setBorderRadius} from './border-radius';
import {hasGeneratedBoxes} from './generated-boxes';
import {getPaddingBox} from './get-padding-box';
import {isSingleBackgroundFill} from './opacity';
import {
	hasScrollableOverflow,
	needsOverflowClip,
	clipsSubtree,
	parseOverflowClipMargin,
} from './overflow-clip';

// Bound the visible axis by the canvas in local coordinates. This also
// covers clips under rotation or scale without an arbitrary large rectangle.
const extent = (
	ctx: OffscreenCanvasRenderingContext2D,
	horizontal: boolean,
) => {
	const m = ctx.getTransform().inverse();
	const x = (horizontal ? m.a : m.b) * ctx.canvas.width;
	const y = (horizontal ? m.c : m.d) * ctx.canvas.height;
	const origin = horizontal ? m.e : m.f;
	return {
		start: origin + Math.min(0, x) + Math.min(0, y) - 1,
		size: Math.abs(x) + Math.abs(y) + 2,
	};
};

const applyOverflow = ({
	ctx,
	rect,
	borderRadius,
	computedStyle,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	computedStyle: CSSStyleDeclaration;
}) => {
	if (
		computedStyle.overflow !== 'hidden' &&
		!hasScrollableOverflow(computedStyle)
	) {
		const clipX = computedStyle.overflowX === 'clip';
		const clipY = computedStyle.overflowY === 'clip';
		// Chromium applies the clip margin and corner radii only when
		// both axes clip. A single clipped axis ends at the padding edge.
		if (clipX && clipY) {
			const {box, margin} = parseOverflowClipMargin(computedStyle, 'clip');
			const expanded = margin
				? new DOMRect(
						rect.x - margin,
						rect.y - margin,
						rect.width + 2 * margin,
						rect.height + 2 * margin,
					)
				: rect;
			const expand = (corner: BorderRadiusCorners['topLeft']) => ({
				horizontal: getOutsetRadius(corner.horizontal, margin),
				vertical: getOutsetRadius(corner.vertical, margin),
			});
			return setBorderRadius({
				zoom: 1,
				ctx,
				rect: expanded,
				borderRadius: margin
					? {
							topLeft: expand(borderRadius.topLeft),
							topRight: expand(borderRadius.topRight),
							bottomLeft: expand(borderRadius.bottomLeft),
							bottomRight: expand(borderRadius.bottomRight),
						}
					: borderRadius,
				forceClipEvenWhenZero: true,
				computedStyle,
				backgroundClip: box,
			});
		}

		const padding = getPaddingBox(rect, computedStyle, 1);
		const x = clipX
			? {start: padding.left, size: padding.width}
			: extent(ctx, true);
		const y = clipY
			? {start: padding.top, size: padding.height}
			: extent(ctx, false);
		const path = new Path2D();
		path.rect(x.start, y.start, Math.max(0, x.size), Math.max(0, y.size));
		ctx.save();
		ctx.clip(path);
		return () => ctx.restore();
	}

	return setBorderRadius({
		zoom: 1,
		ctx,
		rect,
		borderRadius,
		forceClipEvenWhenZero: true,
		computedStyle,
		backgroundClip: 'padding-box',
	});
};

// A rectangular clip discards fractional edge coverage. A single
// undecorated image filling the padding box can paint those edges itself.
const fittedImage = (
	element: Element,
	style: CSSStyleDeclaration,
	rect: DOMRect,
	ctx: OffscreenCanvasRenderingContext2D,
) => {
	const image = element.firstChild;
	if (
		!(image instanceof HTMLImageElement) ||
		image.nextSibling ||
		// Density descriptors can make naturalWidth smaller than the decoded bitmap.
		image.srcset ||
		image.currentSrc !== image.src ||
		element.currentCSSZoom !== 1 ||
		image.currentCSSZoom !== 1 ||
		style.borderRadius !== '0px' ||
		style.transform === 'none' ||
		element.scrollLeft ||
		element.scrollTop ||
		!/Chrome\/|Chromium\//.test(navigator.userAgent)
	)
		return null;
	const {a, b, c, d, e, f} = ctx.getTransform();
	if (a !== d || a <= 1 || a >= 2 || b !== 0 || c !== 0) return null;
	const box = getPaddingBox(rect, style, 1);
	if (Number.isInteger(box.x * a + e) && Number.isInteger(box.y * d + f))
		return null;
	const child = getComputedStyle(image);
	if (
		child.position !== 'absolute' ||
		child.left !== '0px' ||
		child.top !== '0px' ||
		child.margin !== '0px' ||
		child.width !== box.width + 'px' ||
		child.height !== box.height + 'px' ||
		child.padding !== '0px' ||
		child.borderWidth !== '0px' ||
		child.transform !== 'none' ||
		child.translate !== 'none' ||
		child.rotate !== 'none' ||
		child.scale !== 'none' ||
		child.offsetPath !== 'none' ||
		// A separate surface would need its clip in local coordinates.
		child.maskImage !== 'none' ||
		child.mixBlendMode !== 'normal' ||
		child.clipPath !== 'none' ||
		child.backdropFilter !== 'none' ||
		child.filter !== 'none' ||
		child.boxShadow !== 'none' ||
		child.outlineStyle !== 'none' ||
		child.objectFit !== 'fill' ||
		child.objectPosition !== '50% 50%' ||
		child.opacity !== '1' ||
		child.imageRendering !== 'auto' ||
		image.naturalWidth !== 2 * box.width ||
		image.naturalHeight !== 2 * box.height ||
		hasGeneratedBoxes(element)
	)
		return null;
	return {image, box};
};

export const setOverflow = ({
	fillClips,
	overflowClips,
	element,
	...options
}: Parameters<typeof applyOverflow>[0] & {
	element: HTMLElement | SVGElement;
	overflowClips: InternalState['overflowClips'];
	fillClips: InternalState['fillClips'];
}) => {
	const {ctx, computedStyle} = options;
	const hidden = computedStyle.overflow === 'hidden';
	if (!hidden && !needsOverflowClip(computedStyle)) return () => {};
	const mayClipFills =
		(hidden || computedStyle.overflow === 'clip') &&
		computedStyle.transform !== 'none' &&
		computedStyle.borderWidth === '0px' &&
		computedStyle.borderRadius === '0px' &&
		computedStyle.overflowClipMargin === '0px' &&
		element instanceof HTMLDivElement &&
		element.childElementCount > 0 &&
		element.childNodes.length === element.childElementCount &&
		/Chrome\/|Chromium\//.test(navigator.userAgent);
	const fitted = hidden
		? fittedImage(element, computedStyle, options.rect, ctx)
		: null;
	if (fitted) {
		// Enclose the padding box in device pixels. The fill itself supplies
		// fractional coverage, including the final row and column.
		const {a, d, e, f} = ctx.getTransform();
		const {box} = fitted;
		const left = Math.floor(box.left * a + e);
		const top = Math.floor(box.top * d + f);
		const bounds = new Path2D();
		bounds.rect(
			(left - e) / a,
			(top - f) / d,
			(Math.ceil(box.right * a + e) - left) / a,
			(Math.ceil(box.bottom * d + f) - top) / d,
		);
		ctx.save();
		ctx.clip(bounds);
		fillClips.set(fitted.image, fitted.box);
		return () => {
			fillClips.delete(fitted.image);
			ctx.restore();
		};
	}

	if (hidden && !mayClipFills) return applyOverflow(options);

	const branches = new Map<Node, 'mixed' | 'outside'>();
	const whole = hidden || clipsSubtree(element, computedStyle, branches);
	if (whole && !mayClipFills) return applyOverflow(options);
	if (!whole && !branches.size) return () => {};

	const transform = ctx.getTransform();
	if (whole) {
		// A rectangular canvas clip discards fractional coverage. Defer it
		// to each branch so solid fills can intersect the box before painting.
		if (
			transform.a <= 1 ||
			transform.a !== transform.d ||
			transform.b !== 0 ||
			transform.c !== 0 ||
			[
				options.rect.left * transform.a + transform.e,
				options.rect.right * transform.a + transform.e,
				options.rect.top * transform.d + transform.f,
				options.rect.bottom * transform.d + transform.f,
			].every(Number.isInteger) ||
			!element.querySelector(':scope > div:empty') ||
			hasGeneratedBoxes(element)
		)
			return applyOverflow(options);
		branches.set(element, 'mixed');
	}

	let active = false;
	const clip = (
		context: OffscreenCanvasRenderingContext2D,
		node: Node,
		scope: 'box' | 'subtree',
	) => {
		if (
			context !== ctx ||
			active ||
			(scope === 'box' ? branches.get(node) !== 'mixed' : branches.has(node))
		)
			return null;
		// A positioned descendant can paint after its wrapper's clip was
		// restored. Reapply it unless the descendant belongs to an escaping branch.
		let ancestor = node.parentNode;
		while (ancestor && !branches.has(ancestor)) ancestor = ancestor.parentNode;
		if (!ancestor || branches.get(ancestor) !== 'mixed') return null;
		if (
			whole &&
			scope === 'subtree' &&
			node.parentNode === element &&
			node instanceof HTMLDivElement &&
			!node.hasChildNodes()
		) {
			const fill = getComputedStyle(node);
			if (
				fill.transform === 'none' &&
				fill.offsetPath === 'none' &&
				fill.translate === 'none' &&
				fill.rotate === 'none' &&
				fill.scale === 'none' &&
				fill.filter === 'none' &&
				fill.opacity === '1' &&
				fill.maskImage === 'none' &&
				fill.mixBlendMode === 'normal' &&
				fill.display === 'block' &&
				isSingleBackgroundFill(node, fill)
			) {
				fillClips.set(node, options.rect);
				return () => {
					fillClips.delete(node);
				};
			}
		}

		const previous = ctx.getTransform();
		ctx.setTransform(transform);
		const restore = applyOverflow(options);
		active = true;
		ctx.setTransform(previous);
		return () => {
			active = false;
			restore();
			ctx.setTransform(previous);
		};
	};

	overflowClips.add(clip);
	return () => {
		overflowClips.delete(clip);
	};
};
