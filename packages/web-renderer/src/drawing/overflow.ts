import type {OverflowClip} from '../display-list';
import type {InternalState} from '../internal-state';
import type {BorderRadiusCorners} from './border-radius';
import {getOutsetRadius, setBorderRadius} from './border-radius';
import {getPaddingBox} from './get-padding-box';
import {isSingleBackgroundFill} from './opacity';
import {
	hasScrollableOverflow,
	getBoxContainment,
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

// Promoted layers can paint before the clipping box. Both paths must
// resolve its border, background and overflow to the same layout edges.
export const getOverflowRect = ({
	rect,
	computedStyle,
	hasCssTransform,
	scale,
	encloseCanvas,
	snapGradientBox,
}: {
	rect: DOMRect;
	computedStyle: CSSStyleDeclaration;
	hasCssTransform: boolean;
	scale: number;
	encloseCanvas: Set<HTMLCanvasElement> | null;
	snapGradientBox: (box: DOMRect) => DOMRect;
}) => {
	if (
		computedStyle.overflow === 'hidden' &&
		computedStyle.borderRadius !== '0px' &&
		!hasCssTransform &&
		scale === 1 &&
		!encloseCanvas &&
		/Chrome\/|Chromium\//.test(navigator.userAgent) &&
		![rect.left, rect.top, rect.right, rect.bottom].every(Number.isInteger)
	) {
		return snapGradientBox(rect);
	}

	return rect;
};

export const applyOverflow = ({
	element,
	ctx,
	rect,
	borderRadius,
	computedStyle,
}: {
	element: HTMLElement | SVGElement;
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	computedStyle: CSSStyleDeclaration;
}) => {
	const zoom = element.currentCSSZoom ?? 1;
	if (
		computedStyle.overflow !== 'hidden' &&
		!hasScrollableOverflow(computedStyle)
	) {
		const paint = getBoxContainment(element, computedStyle) === 'paint';
		const clipX = paint || computedStyle.overflowX === 'clip';
		const clipY = paint || computedStyle.overflowY === 'clip';
		// Chromium applies the clip margin and corner radii only when
		// both axes clip. A single clipped axis ends at the padding edge.
		if (clipX && clipY) {
			const {box, margin: cssMargin} = parseOverflowClipMargin(
				computedStyle,
				'clip',
			);
			const margin = cssMargin * zoom;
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
				zoom,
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

		const padding = getPaddingBox(rect, computedStyle, zoom);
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
		zoom,
		ctx,
		rect,
		borderRadius,
		forceClipEvenWhenZero: true,
		computedStyle,
		backgroundClip: 'padding-box',
	});
};

// Store the resolved geometry for this target. A positioned descendant
// can use it again after a sibling has painted, without measuring a second
// (potentially differently snapped) box.
export const prepareOverflow = ({
	clip,
	canvasClip,
	fillClips,
	overflowClips,
	...options
}: Parameters<typeof applyOverflow>[0] & {
	clip: OverflowClip;
	canvasClip: {elements: Set<HTMLCanvasElement>; rect: DOMRect} | null;
	overflowClips: InternalState['overflowClips'];
	fillClips: InternalState['fillClips'];
}) => {
	const {ctx, computedStyle, element} = options;
	const hidden = computedStyle.overflow === 'hidden';
	const transform = ctx.getTransform();
	const fractional =
		transform.a > 0 &&
		transform.a === transform.d &&
		transform.b === 0 &&
		transform.c === 0 &&
		![
			options.rect.left * transform.a + transform.e,
			options.rect.right * transform.a + transform.e,
			options.rect.top * transform.d + transform.f,
			options.rect.bottom * transform.d + transform.f,
		].every(Number.isInteger);
	const mayClipFills =
		fractional &&
		(hidden || computedStyle.overflow === 'clip') &&
		computedStyle.transform !== 'none' &&
		computedStyle.borderWidth === '0px' &&
		computedStyle.borderRadius === '0px' &&
		computedStyle.overflowClipMargin === '0px' &&
		element instanceof HTMLElement &&
		element.childElementCount > 0 &&
		element.childNodes.length === element.childElementCount &&
		/Chrome\/|Chromium\//.test(navigator.userAgent);
	let {split} = clip;
	if (fractional && canvasClip) {
		split = new Set(split);
		for (const child of canvasClip.elements) {
			for (
				let wrapper = child.parentElement;
				wrapper && wrapper !== element;
				wrapper = wrapper.parentElement
			)
				split.add(wrapper);
		}
	}

	let active = false;
	overflowClips.set(clip, (node, scope) => {
		if (active || split.has(node) !== (scope === 'box')) return null;
		// A single clip can cover consecutive items unless the clip shape
		// or a containing-block escape depends on the individual descendant.
		if (
			scope === 'siblings' &&
			(clip.escapes || mayClipFills || (fractional && canvasClip))
		)
			return null;
		// Fractional rectangular clips would discard the edge coverage of
		// a solid fill. Intersect its geometry before rasterization.
		if (
			mayClipFills &&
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
		const restore = applyOverflow(
			fractional &&
				canvasClip &&
				node instanceof HTMLCanvasElement &&
				canvasClip.elements.has(node)
				? {...options, rect: canvasClip.rect}
				: options,
		);
		active = true;
		ctx.setTransform(previous);
		return () => {
			active = false;
			restore();
			ctx.setTransform(previous);
		};
	});
};

export const clipBox = (
	element: HTMLElement | SVGElement,
	{displayList, overflowClips}: InternalState,
) => {
	const restores: Array<() => void> = [];
	for (
		let clip = displayList?.boxes.get(element)?.clip;
		clip;
		clip = clip.parent
	) {
		const apply = overflowClips.get(clip);
		if (!apply) break;
		const restore = apply(element, 'box');
		if (restore) restores.push(restore);
	}

	if (restores.length === 0) return null;
	return () => {
		for (const restore of restores.reverse()) restore();
	};
};
