import type {LogLevel} from 'remotion';
import {
	sortsChildrenIn3d,
	recordDisplayList,
	type PaintBox,
	type PaintItem,
} from './display-list';
import {scalePixelLengths} from './drawing/background-image-rect';
import {parseBorderRadius} from './drawing/border-radius';
import {
	calculateTransforms,
	type TransformStyleCache,
} from './drawing/calculate-transforms';
import {drawProjectedGroup} from './drawing/draw-perspective-fill';
import {hasHardImageEdges} from './drawing/has-hard-image-edges';
import {getOverflowRect, prepareOverflow} from './drawing/overflow';
import type {ClipLine} from './drawing/sort-planes';
import {prepareTextMeasurements} from './drawing/text/handle-text-node';
import {setTransform} from './drawing/transform';
import type {InternalState} from './internal-state';
import {planPlanes} from './plan-planes';
import {walkOverNode} from './walk-over-node';

// Straight splits use opposite tie rules for hard and blended edges.
const snapSplit = (coordinate: number) => {
	if (hasHardImageEdges()) return Math.round(coordinate);
	// Chrome's accelerated rasterizer snaps nearby edges to a 1/256px
	// grid. Only snap to a tie when it survives float32 projection roundoff.
	const center = Math.floor(coordinate) + 0.5;
	const roundoff = Math.abs(coordinate) * 2 ** -23;
	if (Math.abs(coordinate - center) + roundoff < 0.5 / 256) {
		return Math.floor(coordinate);
	}

	return Math.ceil(Math.fround(coordinate) - 0.5);
};

const clipPlane = (
	context: OffscreenCanvasRenderingContext2D,
	{from, to, inside}: ClipLine,
	parentRect: DOMRect,
	scale: number,
) => {
	const {width, height} = context.canvas;
	const dx = to[0] - from[0];
	const dy = to[1] - from[1];
	const x = (from[0] - parentRect.x) * scale;
	const y = (from[1] - parentRect.y) * scale;
	const tolerance = Math.hypot(dx, dy) * 1e-10;
	context.beginPath();
	if (Math.abs(dx) < tolerance) {
		const edge = Math.min(width, Math.max(0, snapSplit(x)));
		const outside = inside[0] > from[0] ? width : 0;
		context.rect(edge, 0, outside - edge, height);
	} else if (Math.abs(dy) < tolerance) {
		const edge = Math.min(height, Math.max(0, snapSplit(y)));
		const outside = inside[1] > from[1] ? height : 0;
		context.rect(0, edge, width, outside - edge);
	} else {
		// Canvas antialiases diagonal clips. Follow the boundary at pixel
		// centers so the two fragments never paint the same pixel.
		// Accelerated Chromium snaps the endpoints to its subpixel grid
		// before rasterizing. Snapping each row independently changes which
		// translucent face owns a pixel at shallow diagonal intersections.
		const snap = (v: number) => Math.round(v * 256) / 256;
		const x0 = snap(x);
		const y0 = snap(y);
		const deltaX = snap((to[0] - parentRect.x) * scale) - x0;
		const deltaY = snap((to[1] - parentRect.y) * scale) - y0;
		const useGrid = deltaY !== 0 && !hasHardImageEdges();
		const slope = dx / dy;
		const right = inside[0] - from[0] > (inside[1] - from[1]) * slope;
		const outside = right ? width : 0;
		context.moveTo(outside, 0);
		let previous = outside;
		for (let row = 0; row < height; row++) {
			const cut = useGrid
				? Math.ceil(x0 + ((row + 0.5 - y0) * deltaX) / deltaY - 0.5)
				: snapSplit(x + (row + 0.5 - y) * slope);
			const edge = Math.min(width, Math.max(0, cut));
			if (edge === previous) continue;
			context.lineTo(previous, row);
			context.lineTo(edge, row);
			previous = edge;
		}

		context.lineTo(previous, height);
		context.lineTo(outside, height);
	}

	context.clip();
};

export const compose = async ({
	element,
	context,
	logLevel,
	parentRect,
	internalState: state,
	onlyBackgroundClipText,
	scale,
	waitForPageResponsiveness,
	onlyRoot,
}: {
	element: HTMLElement | SVGElement;
	context: OffscreenCanvasRenderingContext2D;
	logLevel: LogLevel;
	parentRect: DOMRect;
	internalState: InternalState;
	onlyBackgroundClipText: boolean;
	scale: number;
	waitForPageResponsiveness: (() => Promise<void>) | null;
	onlyRoot: boolean;
}) => {
	const displayList =
		state.displayList ?? recordDisplayList(element, state.visibility);
	const root = displayList.boxes.get(element);
	if (!root) throw new Error('Missing display list for layer');
	using _textStyle =
		!state.displayList && displayList.text.length > 0
			? prepareTextMeasurements(element)
			: null;
	const internalState: InternalState = {
		...state,
		displayList,
		overflowClips: new Map(),
	};
	const transformStyleCache: TransformStyleCache = new WeakMap();
	const precedingFloats = new WeakMap<Element, boolean>();
	const captured = new WeakSet<Node>();

	const paint = async (
		item: PaintItem,
		parent: PaintBox | null,
		plane: ReturnType<typeof planPlanes>['planes'][number] | null,
		faces: ReturnType<typeof planPlanes>['faces'],
	): Promise<boolean> => {
		const {node} = item;
		// A 3D sort can promote descendants alongside the root of this pass.
		// A captured root already includes those descendants.
		const boundary = parent?.node ?? element.parentNode;
		for (
			let ancestor = node.parentNode;
			ancestor && ancestor !== boundary;
			ancestor = ancestor.parentNode
		) {
			if (captured.has(ancestor)) return false;
		}

		if (
			!plane &&
			!onlyRoot &&
			'children' in item &&
			sortsChildrenIn3d(item, element)
		) {
			const group = planPlanes({
				group: item,
				paint: internalState,
				snapTextures:
					scale === 1 &&
					!state.layoutTranslation.x &&
					!state.layoutTranslation.y,
				projectedOrigin:
					state.projectedOrigin?.root === element
						? state.projectedOrigin
						: null,
				parentRect,
				rootElement: element,
				transformStyleCache,
			});
			for (const fragment of group.planes) {
				if (
					await paint(
						fragment.item.command,
						parent,
						fragment,
						fragment === group.planes[0] ? group.faces : null,
					)
				)
					break;
			}

			return false;
		}

		const restores: Array<() => void> = [];
		try {
			if (plane && plane.clip.length > 0) {
				const transform = context.getTransform();
				context.save();
				restores.push(() => context.restore());
				context.resetTransform();
				for (const line of plane.clip)
					clipPlane(context, line, parentRect, scale);
				context.setTransform(transform);
			}

			// A layer can precede its clipping ancestor's own paint. Resolve
			// those clips against the current render target, in layout space.
			if (!onlyBackgroundClipText) {
				for (let {clip} = item; clip; clip = clip.parent) {
					const owner = clip.element;
					if (!internalState.overflowClips.has(clip)) {
						// An outer clip normally applies to the completed layer. When
						// a descendant escapes it, clip each box inside the layer instead.
						// The outer pass already accounts for the ancestor transforms.
						const split = clip.split.has(element);
						if (!split && (clip === root.clip || owner.contains(element)))
							break;
						using layout = calculateTransforms({
							element: owner,
							rootElement: split ? owner : element,
							transformStyleCache,
							layoutTranslation: state.layoutTranslation,
							isolated: false,
							paint: internalState,
							textMeasurement: null,
						});
						const {dimensions, computedStyle} = layout;
						const origin =
							state.projectedOrigin?.root === element
								? state.projectedOrigin
								: null;
						const rect = getOverflowRect({
							hasCssTransform: layout.hasCssTransform,
							scale,
							computedStyle,
							encloseCanvas: null,
							snapGradientBox: (box) =>
								layout.snapGradientBox(
									box,
									origin
										? new DOMRect(
												parentRect.x - origin.x,
												parentRect.y - origin.y,
												parentRect.width,
												parentRect.height,
											)
										: parentRect,
									state.layoutTranslation,
									origin,
								),
							rect: new DOMRect(
								dimensions.x - parentRect.x,
								dimensions.y - parentRect.y,
								dimensions.width,
								dimensions.height,
							),
						});
						const previous = context.getTransform();
						try {
							setTransform({
								ctx: context,
								transform: layout.totalMatrix,
								parentRect,
								scale,
							});
							prepareOverflow({
								clip,
								canvasClip: null,
								fillClips: internalState.fillClips,
								overflowClips: internalState.overflowClips,
								element: owner,
								ctx: context,
								rect,
								computedStyle,
								borderRadius: parseBorderRadius({
									borderRadius: scalePixelLengths(
										computedStyle.borderRadius,
										owner.currentCSSZoom ?? 1,
									),
									width: rect.width,
									height: rect.height,
								}),
							});
						} finally {
							context.setTransform(previous);
						}
					}

					const restore = internalState.overflowClips.get(clip)!(
						node,
						'subtree',
					);
					if (restore) restores.push(restore);
				}
			}

			const result = await walkOverNode({
				precedingFloats,
				node,
				splitAcrossPaint: Boolean(
					plane?.item.paintedBackdrop && plane.clip.length > 0,
				),
				context,
				logLevel,
				parentRect,
				internalState,
				rootElement: element,
				onlyBackgroundClipText,
				scale,
				waitForPageResponsiveness,
				transformStyleCache,
			});
			if (result.type === 'captured-subtree') captured.add(node);
			if (result.type !== 'continue') return false;
			if (result.cleanupAfterChildren)
				restores.push(result.cleanupAfterChildren);
			if (
				faces &&
				!result.cleanupAfterChildren &&
				(await drawProjectedGroup({
					faces,
					context,
					parentRect,
					scale,
					projectedFill: state.projectedFill,
				}))
			)
				return true;
			if (!onlyRoot && !plane?.item.ownBoxOnly && 'children' in item) {
				const {children} = item;
				for (let i = 0; i < children.length; ) {
					const child = children[i];
					const {clip} = child;
					const release =
						clip && children[i + 1]?.clip === clip
							? internalState.overflowClips.get(clip)?.(child.node, 'siblings')
							: null;
					try {
						do {
							await paint(children[i++], item, null, null);
							if (!release) break;
						} while (children[i]?.clip === clip);
					} finally {
						release?.();
					}
				}
			}

			return false;
		} finally {
			for (const restore of restores.reverse()) restore();
			if (waitForPageResponsiveness) await waitForPageResponsiveness();
		}
	};

	if (onlyBackgroundClipText) {
		for (let i = root.textStart; i < root.textEnd; i++) {
			await paint(displayList.text[i], null, null, null);
		}
	} else {
		await paint(root, null, null, null);
	}
};
