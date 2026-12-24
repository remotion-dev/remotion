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

// Scoped to a single paint traversal. A lifted child may be visited after
// its original clip was unwound to paint an intervening sibling.
export type SplitOverflow = {
	element: HTMLElement;
	replay: (() => (() => void) | null) | null;
};

export const setOverflow = ({
	overflowSurfaces,
	splitOverflow,
	fillClips,
	overflowClips,
	element,
	...options
}: Parameters<typeof applyOverflow>[0] & {
	element: HTMLElement | SVGElement;
	overflowClips: InternalState['overflowClips'];
	overflowSurfaces: InternalState['overflowSurfaces'];
	splitOverflow: SplitOverflow | null;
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
	// Leaf content still needs the hidden clip while drawing the element itself.
	if (
		hidden &&
		!splitOverflow &&
		(!(element instanceof HTMLElement) || !element.childElementCount)
	)
		return applyOverflow(options);

	const branches = new Map<Node, 'mixed' | 'outside'>();
	const whole = clipsSubtree(element, computedStyle, branches);
	if (!splitOverflow && whole && !mayClipFills) return applyOverflow(options);
	if (!whole && !branches.size) return () => {};

	const transform = ctx.getTransform();
	if (whole && splitOverflow) {
		// The clip must follow the child even when a sibling interrupts this subtree.
		branches.set(element, 'mixed');
	} else if (whole) {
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
			(context !== ctx && whole) ||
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

		let matrix = transform;
		if (context !== ctx) {
			// Opacity layers paint in layout coordinates. The outer transform
			// is applied when the completed layer is drawn back to the parent.
			// An intervening transform would itself contain the positioned child.
			const source = overflowSurfaces.get(ctx);
			const target = overflowSurfaces.get(context);
			if (!source || !target) return null;
			matrix = new DOMMatrix()
				.scale(target.scale)
				.translate(
					source.parentRect.x - target.parentRect.x,
					source.parentRect.y - target.parentRect.y,
				);
		}

		const previous = context.getTransform();
		context.setTransform(matrix);
		const restore = applyOverflow({...options, ctx: context});
		active = true;
		context.setTransform(previous);
		return () => {
			active = false;
			restore();
			context.setTransform(previous);
		};
	};

	const register = () => {
		overflowClips.add(clip);
		return () => {
			overflowClips.delete(clip);
		};
	};

	// Reuse the original transform and branch classification when a layer
	// returns after its wrapper has been unwound. Never register it twice.
	if (splitOverflow)
		splitOverflow.replay = () => (overflowClips.has(clip) ? null : register());
	return register();
};
