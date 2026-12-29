import type {InternalState} from '../internal-state';
import type {BorderRadiusCorners} from './border-radius';
import {getOutsetRadius, setBorderRadius} from './border-radius';
import {getPaddingBox} from './get-padding-box';
import {isSingleBackgroundFill} from './opacity';
import {
	hasScrollableOverflow,
	needsOverflowClip,
	getBoxContainment,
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

export const setOverflow = ({
	canvasClip,
	fillClips,
	overflowClips,
	...options
}: Parameters<typeof applyOverflow>[0] & {
	canvasClip: {elements: Set<HTMLCanvasElement>; rect: DOMRect} | null;
	overflowClips: InternalState['overflowClips'];
	fillClips: InternalState['fillClips'];
}) => {
	const {ctx, computedStyle, element} = options;
	const hidden = computedStyle.overflow === 'hidden';
	if (!hidden && !needsOverflowClip(element, computedStyle)) return () => {};
	const mayClipFills =
		(hidden || computedStyle.overflow === 'clip') &&
		computedStyle.transform !== 'none' &&
		computedStyle.borderWidth === '0px' &&
		computedStyle.borderRadius === '0px' &&
		computedStyle.overflowClipMargin === '0px' &&
		element instanceof HTMLElement &&
		element.childElementCount > 0 &&
		element.childNodes.length === element.childElementCount &&
		/Chrome\/|Chromium\//.test(navigator.userAgent);
	if (hidden && !mayClipFills && !canvasClip) return applyOverflow(options);

	const branches = new Map<Node, 'mixed' | 'outside'>();
	const whole = hidden || clipsSubtree(element, computedStyle, branches);
	if (whole && !mayClipFills && !canvasClip) return applyOverflow(options);
	if (!whole && !branches.size) return () => {};

	const transform = ctx.getTransform();
	if (whole) {
		// A rectangular canvas clip discards fractional coverage. Defer it
		// to each branch so solid fills can intersect the box before painting.
		if (
			transform.a <= 0 ||
			transform.a !== transform.d ||
			transform.b !== 0 ||
			transform.c !== 0 ||
			[
				options.rect.left * transform.a + transform.e,
				options.rect.right * transform.a + transform.e,
				options.rect.top * transform.d + transform.f,
				options.rect.bottom * transform.d + transform.f,
			].every(Number.isInteger) ||
			(!canvasClip && !element.querySelector(':scope > div:empty'))
		)
			return applyOverflow(options);
		branches.set(element, 'mixed');
		// Keep the per-canvas clip deferred across layout-only ancestors.
		if (canvasClip) {
			for (const child of canvasClip.elements) {
				for (
					let wrapper = child.parentElement;
					wrapper && wrapper !== element;
					wrapper = wrapper.parentElement
				)
					branches.set(wrapper, 'mixed');
			}
		}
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
	};

	overflowClips.add(clip);
	return () => {
		overflowClips.delete(clip);
	};
};
