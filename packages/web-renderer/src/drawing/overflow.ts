import type {BorderRadiusCorners} from './border-radius';
import {getOutsetRadius, setBorderRadius} from './border-radius';
import {getPaddingBox} from './get-padding-box';
import {
	canApplyOverflowClip,
	establishesFixedContainingBlock,
	parseOverflowClipMargin,
} from './overflow-clip';

// A canvas clip affects the entire subtree. Do not clip an out-of-flow
// descendant whose containing block lies outside the clipping element.
const hasEscapingChild = (node: Element, positioned: boolean): boolean => {
	for (const child of node.children) {
		const style = getComputedStyle(child);
		if (style.display === 'none') continue;
		if (style.display !== 'contents') {
			if (
				style.position === 'fixed' ||
				(!positioned && style.position === 'absolute')
			)
				return true;
			if (
				!child.childElementCount ||
				establishesFixedContainingBlock(child, style)
			)
				continue;
		}

		if (
			hasEscapingChild(
				child,
				positioned ||
					(style.display !== 'contents' && style.position !== 'static'),
			)
		)
			return true;
	}

	return false;
};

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

export const setOverflow = ({
	ctx,
	rect,
	borderRadius,
	element,
	computedStyle,
	backgroundClip,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	element: HTMLElement | SVGElement;
	computedStyle: CSSStyleDeclaration;
	backgroundClip: string;
}) => {
	if (computedStyle.overflow !== 'hidden') {
		const clipX = computedStyle.overflowX === 'clip';
		const clipY = computedStyle.overflowY === 'clip';
		if (
			(!clipX && !clipY) ||
			!(element instanceof HTMLElement) ||
			!canApplyOverflowClip(element, computedStyle, 'clip')
		)
			return () => {};

		if (
			!establishesFixedContainingBlock(element, computedStyle) &&
			hasEscapingChild(element, computedStyle.position !== 'static')
		)
			return () => {};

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

		const padding = getPaddingBox(rect, computedStyle);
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
		ctx,
		rect,
		borderRadius,
		forceClipEvenWhenZero: true,
		computedStyle,
		backgroundClip,
	});
};
