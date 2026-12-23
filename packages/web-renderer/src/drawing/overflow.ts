import type {InternalState} from '../internal-state';
import type {BorderRadiusCorners} from './border-radius';
import {getOutsetRadius, setBorderRadius} from './border-radius';
import {getPaddingBox} from './get-padding-box';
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
				trackOverflow: true,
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
		trackOverflow: true,
		computedStyle,
		backgroundClip: 'padding-box',
	});
};

export const setOverflow = ({
	overflowClips,
	element,
	...options
}: Parameters<typeof applyOverflow>[0] & {
	element: HTMLElement | SVGElement;
	overflowClips: InternalState['overflowClips'];
}) => {
	const {ctx, computedStyle} = options;
	if (computedStyle.overflow === 'hidden') return applyOverflow(options);
	if (!needsOverflowClip(computedStyle)) return () => {};

	const branches = new Map<Node, 'mixed' | 'outside'>();
	if (clipsSubtree(element, computedStyle, branches))
		return applyOverflow(options);
	if (!branches.size) return () => {};

	const transform = ctx.getTransform();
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
