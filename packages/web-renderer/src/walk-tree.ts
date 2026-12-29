import {scalePixelLengths} from './drawing/background-image-rect';
import {getInsetBorderRadius, parseBorderRadius} from './drawing/border-radius';
import {
	calculateTransforms,
	type TransformStyleCache,
	type ProjectedOrigin,
} from './drawing/calculate-transforms';
import type {GroupFace} from './drawing/draw-perspective-fill';
import {isColorTransparent} from './drawing/get-background-fill';
import {getBoxBasedOnBackgroundClip} from './drawing/get-padding-box';
import {supportsProjectedGroups} from './drawing/has-hard-image-edges';
import {
	canApplyCssTransforms,
	hasTransformCssValue,
	hasAnyTransformCssValue,
} from './drawing/has-transform';
import {isHiddenInComposition} from './drawing/is-hidden-in-composition';
import {
	hasApplicableAnimation,
	getStackLevel,
	isFlexOrGridContainer,
	createsStackingContext,
	preserves3d,
} from './drawing/isolation';
import {hasPlainBoxPaint, isPlainBox, isWebKit} from './drawing/opacity';
import {
	hasPaintContainment,
	parseOverflowClipMargin,
	needsOverflowClip,
} from './drawing/overflow-clip';
import {getProjectedFill} from './drawing/process-node';
import {
	sortPlanes,
	splitPolygon,
	type ClipLine,
	type Plane,
} from './drawing/sort-planes';
import type {VisibilitySnapshot} from './internal-state';

// A transformed child can show its own front face even when the parent
// faces away. Ordinary content is painted on the parent's hidden face.
const hasIndependentFace = (element: HTMLElement | SVGElement) => {
	const style = getComputedStyle(element);
	if (!canApplyCssTransforms({element, computedStyle: style})) return false;
	if (preserves3d(element, style) || hasTransformCssValue(style)) return true;
	// A perspective container may project an independently visible descendant.
	if (style.perspective !== 'none' && element.childElementCount > 0)
		return true;
	// Firefox also promotes individual transforms and motion paths.
	const firefox = /Firefox\//.test(navigator.userAgent);
	if (
		firefox &&
		(hasAnyTransformCssValue(style) ||
			style.translate !== 'none' ||
			style.offsetPath !== 'none' ||
			style.transformStyle === 'preserve-3d')
	)
		return true;
	// During a none-to-none interval the computed transform can be absent
	// while an applicable animation still promotes the face.
	if (hasApplicableAnimation(element, (keyframe) => 'transform' in keyframe))
		return true;
	return style.willChange
		.split(',')
		.some(
			(token) =>
				token.trim() === 'transform' ||
				token.trim() === 'offset-path' ||
				(firefox && ['rotate', 'scale', 'translate'].includes(token.trim())),
		);
};

export function skipToNextNonDescendant(
	treeWalker: TreeWalker,
	nextSibling: (() => Node | null) | null = null,
): boolean {
	const advanceSibling = nextSibling ?? (() => treeWalker.nextSibling());
	// Try to go to next sibling
	if (advanceSibling()) {
		return true;
	}

	// No sibling, go up to parent and try to find ancestor's sibling
	while (treeWalker.parentNode()) {
		if (advanceSibling()) {
			return true;
		}
	}

	// No more nodes
	return false;
}

const projectRect = (
	left: number,
	top: number,
	right: number,
	bottom: number,
	matrix: DOMMatrix,
) => {
	const corners = [
		[left, top],
		[right, top],
		[right, bottom],
		[left, bottom],
	].map(([x, y]) => {
		const point = matrix.transformPoint({x, y});
		return [point.x, point.y, point.z, point.w];
	});
	// The part of a plane behind the viewer is not visible.
	return splitPolygon(
		corners,
		corners.map((corner) => corner[3] - 1e-4),
	).front.map(([x, y, z, w]) => [x / w, y / w, z / w]);
};

const containmentBounds = (
	rect: DOMRect,
	style: CSSStyleDeclaration,
	zoom: number,
) => {
	const {box, margin} = parseOverflowClipMargin(style, 'clip');
	const bounds = getBoxBasedOnBackgroundClip(rect, style, box, zoom);
	const inset = margin * zoom;
	return inset
		? new DOMRect(
				bounds.left - inset,
				bounds.top - inset,
				bounds.width + 2 * inset,
				bounds.height + 2 * inset,
			)
		: bounds;
};

// Chromium captures a tilted paint container as a layer, but culls
// parallel child planes against the original view before flattening.
// In layer coordinates the eye is inverse * (0, 0, 1, 0). Intersect
// rays from the clip edges to that eye with the child's depth plane.
const samplingClip = (eye: DOMMatrix, bounds: DOMRect, child: DOMMatrix) => {
	if (
		!child.m43 ||
		child.m13 ||
		child.m23 ||
		child.m14 ||
		child.m24 ||
		child.m44 !== 1 ||
		!Number.isFinite(eye.m33) ||
		Math.abs(eye.m33) < 1e-8
	)
		return null;
	const depth = child.m43 / eye.m33;
	const factor = 1 - depth * eye.m34;
	const left = Math.floor(bounds.left * factor + depth * eye.m31);
	const top = Math.floor(bounds.top * factor + depth * eye.m32);
	const right = Math.ceil(bounds.right * factor + depth * eye.m31);
	const bottom = Math.ceil(bounds.bottom * factor + depth * eye.m32);
	const path = new Path2D();
	if (factor > 0 && right > left && bottom > top)
		path.rect(left, top, right - left, bottom - top);
	return path;
};

// Depth sorting separates a containing box from its children. Project
// the clip with the box's matrix, before applying child depth.
const projectContainment = (
	rect: DOMRect,
	style: CSSStyleDeclaration,
	matrix: DOMMatrix,
	zoom: number,
) => {
	const bounds = containmentBounds(rect, style, zoom);
	const path = new Path2D();
	if (bounds.width <= 0 || bounds.height <= 0) return path;
	// A front-facing plane has constant homogeneous depth even under
	// perspective. Its rounded clip can be transformed as a 2D path.
	const w = matrix.m44;
	if (
		style.borderRadius !== '0px' &&
		!parseOverflowClipMargin(style, 'clip').margin &&
		!matrix.m14 &&
		!matrix.m24 &&
		w > 1e-4
	) {
		const radii = getInsetBorderRadius(
			rect,
			bounds,
			parseBorderRadius({
				width: rect.width,
				height: rect.height,
				borderRadius: scalePixelLengths(style.borderRadius, zoom),
			}),
		);
		const local = new Path2D();
		local.roundRect(
			bounds.left,
			bounds.top,
			bounds.width,
			bounds.height,
			[radii.topLeft, radii.topRight, radii.bottomRight, radii.bottomLeft].map(
				(c) => ({x: c.horizontal, y: c.vertical}),
			),
		);
		path.addPath(local, {
			a: matrix.a / w,
			b: matrix.b / w,
			c: matrix.c / w,
			d: matrix.d / w,
			e: matrix.e / w,
			f: matrix.f / w,
		});
		return path;
	}

	const {left, top, right, bottom} = bounds;
	for (const [x, y] of projectRect(left, top, right, bottom, matrix))
		path.lineTo(x, y);
	path.closePath();
	return path;
};

const isPaintBox = (node: Node): node is HTMLElement | SVGSVGElement =>
	node instanceof HTMLElement || node instanceof SVGSVGElement;

type Fragment = {
	containment: Path2D[];
	face: GroupFace | null;
	projected: boolean;
	node: Node;
	ownBoxOnly: boolean;
	paintedBackdrop: boolean;
};

export const createPaintOrderTraversal = ({
	containmentCameras,
	projectedOrigin,
	interleavedGroups,
	visibility,
	treeWalker,
	parentRect,
	rootElement,
	acceptNode,
	onlyBackgroundClipText,
	transformStyleCache,
	isolatedElements,
}: {
	containmentCameras: WeakMap<Element, DOMMatrix>;
	projectedOrigin: ProjectedOrigin | null;
	interleavedGroups: WeakSet<Element>;
	visibility: VisibilitySnapshot;
	treeWalker: TreeWalker;
	parentRect: DOMRect;
	rootElement: HTMLElement | SVGElement;
	acceptNode: (node: Node) => number;
	onlyBackgroundClipText: boolean;
	transformStyleCache: TransformStyleCache;
	isolatedElements: WeakSet<Element>;
}) => {
	const is3dContext = (node: Node): node is HTMLElement | SVGElement =>
		!onlyBackgroundClipText &&
		(node instanceof HTMLElement || node instanceof SVGElement) &&
		!isolatedElements.has(node) &&
		preserves3d(node);

	const orderedChildren = new WeakMap<Node, Node[] | null>();
	const paintParents = new WeakMap<Node, Node>();
	const collectBoxChildren = (parent: Node, children: Node[]): Node[] => {
		for (const child of parent.childNodes) {
			if (
				!(child instanceof Element || child instanceof Text) ||
				acceptNode(child) !== NodeFilter.FILTER_ACCEPT
			)
				continue;
			if (
				child instanceof HTMLElement &&
				getComputedStyle(child).display === 'contents'
			) {
				// Boxless wrappers share their parent's paint group.
				collectBoxChildren(child, children);
			} else {
				children.push(child);
			}
		}

		return children;
	};

	// Out-of-flow children do not participate as flex or grid items.
	const itemOrder = (style: CSSStyleDeclaration) =>
		style.position === 'absolute' || style.position === 'fixed'
			? 0
			: Number(style.order);

	// An already ordered wrapper can also be a candidate at every level
	// above it. Reuse the descendant classification within this traversal.
	type Layers = 'flow' | 'zero' | 'nonzero' | 'unsupported';
	const webKit = isWebKit(navigator.userAgent);
	const chromium = /Chrome\/|Chromium\//.test(navigator.userAgent);
	const layerCache = new WeakMap<Element, Layers>();
	const nestedLayers = (wrapper: Element): Layers => {
		const cached = layerCache.get(wrapper);
		if (cached) return cached;
		let result: Layers = 'flow';
		for (const child of wrapper.children) {
			if (acceptNode(child) !== NodeFilter.FILTER_ACCEPT) continue;
			if (!isPaintBox(child)) {
				result = 'unsupported';
				break;
			}

			const style = getComputedStyle(child);
			if (style.display !== 'contents') {
				if (style.float !== 'none') {
					result = 'unsupported';
					break;
				}

				if (getStackLevel(child, style)) result = 'nonzero';
				else if (
					result === 'flow' &&
					(style.position !== 'static' || createsStackingContext(child))
				)
					result = 'zero';
			}

			// SVG and canvas contents are rendered as part of their image.
			if (
				!child.childElementCount ||
				child instanceof SVGSVGElement ||
				child instanceof HTMLCanvasElement
			)
				continue;
			const nested = nestedLayers(child);
			if (nested === 'unsupported') {
				result = nested;
				break;
			}

			if (nested === 'nonzero' || result === 'flow') result = nested;
		}

		layerCache.set(wrapper, result);
		return result;
	};

	const getChildren = (
		parent: Node,
		flattenContents: boolean | null,
	): Node[] | null => {
		if (orderedChildren.has(parent)) return orderedChildren.get(parent)!;
		orderedChildren.set(parent, null);
		if (
			onlyBackgroundClipText ||
			!(parent instanceof HTMLElement || parent instanceof SVGElement)
		)
			return null;
		const style = getComputedStyle(parent);
		const staticParent =
			parent instanceof HTMLElement && style.position === 'static';
		const preserve3d = is3dContext(parent);
		const outsideContext =
			parent !== rootElement &&
			(style.display !== 'contents' || preserve3d) &&
			!createsStackingContext(parent);
		if (
			outsideContext &&
			(preserve3d ||
				(style.position !== 'relative' &&
					style.position !== 'absolute' &&
					!staticParent))
		)
			return null;
		if (!preserve3d && style.perspective !== 'none') return null;
		const children =
			preserve3d && !flattenContents
				? Array.from(parent.childNodes).filter(
						(node) => acceptNode(node) === NodeFilter.FILTER_ACCEPT,
					)
				: collectBoxChildren(parent, []);
		if (!preserve3d && children.length === 1 && children[0] instanceof Text)
			return null;
		const flexOrGrid = isFlexOrGridContainer(parent);
		const splitsOrder = (node: HTMLElement) =>
			chromium && flexOrGrid && isFlexOrGridContainer(node);
		const wrappers: HTMLElement[] = [];
		let lastFlow: Node | null = null;
		let firstLayerOrder = Infinity;
		const levels = new Map<
			Node,
			{level: number; order: number; inFlow: boolean; run: number | null}
		>();
		for (const child of children) {
			if (!(child instanceof HTMLElement || child instanceof SVGElement)) {
				if (child instanceof Text) lastFlow = child;
				if (preserve3d || child instanceof Text) continue;
				return null;
			}

			const childStyle = getComputedStyle(child);
			const atomic = !preserve3d && createsStackingContext(child);
			if (!preserve3d && !atomic) {
				if (!isPaintBox(child) || childStyle.float !== 'none') return null;
				if (childStyle.position === 'static') lastFlow = child;
				if (child instanceof HTMLElement && child.childElementCount > 0)
					wrappers.push(child);
			}

			const level =
				childStyle.zIndex === 'auto' ||
				(childStyle.position === 'static' && !flexOrGrid)
					? 0
					: Number(childStyle.zIndex);
			// A negative layer can paint behind the parent's background. Positive
			// levels still sort above zero among these siblings, even when the
			// parent does not establish its own stacking context.
			if (outsideContext && level < 0) return null;
			const order = itemOrder(childStyle);
			const inFlow = !preserve3d && !atomic && childStyle.position === 'static';
			if (flexOrGrid && level === 0 && !inFlow) {
				firstLayerOrder = Math.min(firstLayerOrder, order);
			}

			levels.set(child, {level, order, inFlow, run: null});
		}

		// Direct text participates in normal flow, including anonymous flex items.
		const unordered = {run: 0, level: 0, order: 0, inFlow: !preserve3d};
		const compare = (a: Node, b: Node) => {
			const first = levels.get(a) ?? unordered;
			const second = levels.get(b) ?? unordered;
			return (
				first.level - second.level ||
				// Normal flow precedes positioned auto and zero layers.
				Number(second.inFlow) - Number(first.inFlow) ||
				(first.run ?? 0) - (second.run ?? 0) ||
				(flexOrGrid && (!webKit || first.inFlow || preserve3d)
					? first.order - second.order
					: 0)
			);
		};

		// Avoid indexing siblings if paint order already
		// matches the tree. Boxless wrappers still need their paint parent.
		const alreadySorted =
			!preserve3d &&
			!interleavedGroups.has(parent) &&
			children.every(
				(child, i) =>
					child.parentNode === parent &&
					(i === 0 || compare(children[i - 1], child) <= 0),
			);
		// A positioned auto or zero layer inside a static wrapper still
		// paints above later in-flow siblings, even if the boxes are sorted.
		let interleave = interleavedGroups.has(parent) && !preserve3d;
		const onlyZeroLayer =
			wrappers.length === 1 &&
			children.every(
				(child) =>
					child === wrappers[0] || (levels.get(child)?.level ?? 0) !== 0,
			);
		for (const wrapper of wrappers) {
			if (alreadySorted) {
				const item = levels.get(wrapper)!;
				if (!item.inFlow) continue;
				// The last in-flow box can still have a caption that paints
				// after a positioned sibling with a lower CSS order. A nested
				// flex or grid container orders its own children separately.
				// WebKit keeps lifted layers in DOM order.
				if (
					wrapper === lastFlow &&
					(item.order <= firstLayerOrder || splitsOrder(wrapper) || webKit)
				)
					continue;
			}

			const movesWithZeroLayers = onlyZeroLayer || !levels.get(wrapper)!.inFlow;
			const layers = nestedLayers(wrapper);
			if (layers === 'unsupported') return null;
			if (layers === 'nonzero' || (!movesWithZeroLayers && layers === 'zero'))
				interleave = true;
		}

		if (alreadySorted && !interleave) return null;
		let sorted: Node[];
		if (interleave) {
			// Collect ordinary backgrounds with their nearest positioned box.
			// Keep positioned children in preorder so ties respect DOM order.
			const groups: Node[][] = [];
			let layerRun = 0;
			const split: HTMLElement[] = [];
			const append = (
				node: Node,
				order: number,
				flow: Node[] | null,
			): boolean => {
				const item = levels.get(node);
				if (item && !item.inFlow) item.run = layerRun;
				const group = flow ?? [];
				if (!flow) groups.push(group);
				group.push(node);
				if (
					!(node instanceof HTMLElement) ||
					!node.childElementCount ||
					createsStackingContext(node)
				)
					return true;
				// A split wrapper cannot carry a clip or a compositing effect
				// across intervening siblings.
				const layout = getComputedStyle(node);
				// A transparent clip with one positioned layer can move as a unit.
				// Sorting the wrapper retains the overflow clip on the child.
				const only = node.firstChild;
				if (
					!flow &&
					(layout.overflow === 'hidden' || needsOverflowClip(layout)) &&
					only instanceof HTMLElement &&
					!only.nextSibling &&
					hasPlainBoxPaint(node, layout) &&
					isColorTransparent(layout.backgroundColor) &&
					!isolatedElements.has(node) &&
					(visibility.get(node) ?? layout.visibility) === 'visible'
				) {
					const paint = getComputedStyle(only);
					// A stacking context is indivisible. A positioned leaf
					// with auto z-index has no descendants to lift separately.
					const positionedLeaf =
						paint.display !== 'contents' &&
						paint.display !== 'none' &&
						(paint.position === 'relative' || paint.position === 'absolute') &&
						!only.childElementCount;
					if (createsStackingContext(only) || positionedLeaf) {
						const level = getStackLevel(only, paint);
						if (outsideContext && level < 0) return false;
						levels.set(node, {level, order, inFlow: false, run: layerRun});
						return true;
					}
				}

				if (
					!isPlainBox(node, layout) ||
					layout.overflow !== 'visible' ||
					layout.clip !== 'auto' ||
					layout.writingMode !== 'horizontal-tb' ||
					(visibility.get(node) ?? layout.visibility) !== 'visible' ||
					isolatedElements.has(node)
				)
					return false;
				split.push(node);
				// Visit each wrapper in its own order-modified document order.
				// The stable stack-level sort then keeps that order for ties without
				// comparing local item orders across unrelated containers.
				// In Chromium a static flex or grid container starts an independent
				// order for its layers. Don't compare item orders across it.
				const separate =
					item?.inFlow && splitsOrder(node) && nestedLayers(node) !== 'flow';
				if (separate) layerRun++;
				const nested = collectBoxChildren(node, []);
				if (nested.length > 1 && isFlexOrGridContainer(node)) {
					const orders = new Map<Node, number>();
					for (const child of nested) {
						if (isPaintBox(child))
							orders.set(child, itemOrder(getComputedStyle(child)));
					}

					nested.sort((a, b) => (orders.get(a) ?? 0) - (orders.get(b) ?? 0));
				}

				for (const child of nested) {
					if (child instanceof Text) {
						// Keep the original DOM parent for font and range measurement.
						group.push(child);
						continue;
					}

					if (!isPaintBox(child)) return false;
					const paint = getComputedStyle(child);
					if (paint.float !== 'none') return false;
					const ordinary =
						paint.position === 'static' && !createsStackingContext(child);
					if (!ordinary) {
						const level = getStackLevel(child, paint);
						if (outsideContext && level < 0) return false;
						levels.set(child, {level, order, inFlow: false, run: null});
					}

					if (!append(child, order, ordinary ? group : null)) return false;
				}

				if (separate) layerRun++;
				return true;
			};

			for (const child of children)
				if (!append(child, levels.get(child)?.order ?? 0, null)) return null;
			// Commit only after every subtree can be split safely.
			for (const wrapper of split) orderedChildren.set(wrapper, []);
			// WebKit breaks ties between lifted layers in DOM order, even
			// when a flex or grid item wrapping a layer has its own order.
			sorted = groups
				.sort(([a], [b]) => {
					const order = compare(a, b);
					if (order || !webKit || a === b) return order;
					return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
						? -1
						: 1;
				})
				.flat();
		} else {
			sorted = children.sort(compare);
		}

		orderedChildren.set(parent, sorted);
		for (const child of sorted) {
			if (child.parentNode !== parent) paintParents.set(child, parent);
		}

		return sorted;
	};

	const eye = containmentCameras.get(rootElement);
	let samplingBounds: DOMRect | null = null;
	const collectPlanes = (
		element: HTMLElement | SVGElement,
		planes: Plane<Fragment>[],
		containment: Path2D[],
	) => {
		let clips = containment;
		let descendantClips = containment;
		let preserve3d = is3dContext(element);
		let hideContent: boolean;
		let polygon: number[][];
		let projected: boolean;
		let face: GroupFace | null = null;
		{
			using transforms = calculateTransforms({
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
				element,
				rootElement,
				transformStyleCache,
				isolated: false,
			});
			// A translucent solid uses the same snapped geometry as the paint
			// pass, but cannot join a batch of opaque faces.
			const fill =
				isolatedElements.has(element) && transforms.opacity === 1
					? null
					: getProjectedFill(element, transforms, projectedOrigin);
			// Depth sorting, partition clips and batched draws use layout coordinates.
			// Move only snapped faces back from their raster grid before mixing them
			// with measured polygons. Apply the offset after perspective projection.
			if (
				fill &&
				projectedOrigin &&
				fill.dimensions !== transforms.dimensions
			) {
				fill.matrix = new DOMMatrix()
					.translate(projectedOrigin.x, projectedOrigin.y)
					.multiply(fill.matrix);
			}

			const style = transforms.computedStyle;
			const view = transforms.totalMatrix;
			if (
				preserve3d &&
				element !== rootElement &&
				element instanceof HTMLElement &&
				hasPaintContainment(style) &&
				(Math.abs(view.m14) > 1e-10 || Math.abs(view.m24) > 1e-10)
			) {
				isolatedElements.add(element);
				preserve3d = false;
				containmentCameras.set(element, view.inverse());
			}

			if (eye && element.parentElement === rootElement) {
				samplingBounds ??= containmentBounds(
					rootElement.getBoundingClientRect(),
					getComputedStyle(rootElement),
					rootElement.currentCSSZoom ?? 1,
				);
				const clip = samplingClip(eye, samplingBounds, view);
				if (clip) {
					clips = [...containment, clip];
					descendantClips = clips;
				}
			}

			if (
				preserve3d &&
				element instanceof HTMLElement &&
				hasPaintContainment(style)
			)
				descendantClips = [
					...clips,
					projectContainment(
						transforms.dimensions,
						style,
						transforms.totalMatrix,
						element.currentCSSZoom ?? 1,
					),
				];
			hideContent =
				preserve3d &&
				style.backfaceVisibility === 'hidden' &&
				!isWebKit(navigator.userAgent) &&
				transforms.totalMatrix.inverse().m33 < 0;
			if (
				fill?.in3DGroup &&
				fill.opacity === 1 &&
				!preserve3d &&
				style.backfaceVisibility === 'visible' &&
				(visibility.has(element)
					? visibility.get(element) === 'visible'
					: !isHiddenInComposition(element, rootElement, style))
			) {
				face = {
					matrix: fill.matrix,
					dimensions: fill.dimensions,
					color: style.backgroundColor,
				};
			}

			const {left, top, right, bottom} =
				fill?.dimensions ?? transforms.dimensions;
			const matrix = fill?.matrix ?? transforms.totalMatrix;
			projected =
				transforms.totalMatrix.m14 !== 0 || transforms.totalMatrix.m24 !== 0;
			polygon = projectRect(left, top, right, bottom, matrix);
		}

		planes.push({
			item: {
				projected,
				face,
				node: element,
				ownBoxOnly: preserve3d,
				containment: clips,
				paintedBackdrop: false,
			},
			polygon,
			clip: [],
		});
		if (!preserve3d) return;
		// A display: contents wrapper has no face. Flatten it before sorting
		// so independently transformed children still honor z-index and order.
		const children = getChildren(element, hideContent);
		for (const child of children ?? []) {
			if (child instanceof HTMLElement || child instanceof SVGElement) {
				if (!hideContent || hasIndependentFace(child))
					collectPlanes(child, planes, descendantClips);
			} else if (!hideContent) {
				planes.push({
					item: {
						face: null,
						projected: false,
						node: child,
						ownBoxOnly: false,
						containment: descendantClips,
						paintedBackdrop: false,
					},
					polygon,
					clip: [],
				});
			}
		}
	};

	const contexts: {root: Node; planes: Plane<Fragment>[]; index: number}[] = [];
	let enteredPlane: {
		containment: Path2D[];
		faces: GroupFace[] | null;
		root: Node;
		clip: ClipLine[];
		paintedBackdrop: boolean;
	} | null = null;
	const enterPlane = () => {
		const context = contexts[contexts.length - 1];
		const plane = context.planes[context.index];
		treeWalker.currentNode = plane.item.node;
		enteredPlane = {
			faces: null,
			root: context.root,
			clip: plane.clip,
			containment: plane.item.containment,
			paintedBackdrop: plane.item.paintedBackdrop,
		};
	};

	// The transparent root still partitions its children. Only expand a
	// split solid quad if an earlier flat plane contributed paint. Use
	// paint order here, before the fragments move into depth order.
	const markPaintedBackdrops = (planes: Plane<Fragment>[]) => {
		const root = planes[0];
		const depth = root.polygon[0]?.[2];
		let painted = false;
		for (const {item, polygon} of planes) {
			const {node} = item;
			if (node !== root.item.node && node.parentNode !== root.item.node)
				continue;
			if (painted) {
				item.paintedBackdrop = true;
				continue;
			}

			if (
				!(node instanceof HTMLElement) ||
				polygon.length !== 4 ||
				!polygon.every((point) => point[2] === depth)
			)
				continue;
			const [a, b, c] = polygon;
			if ((b[0] - a[0]) * (c[1] - a[1]) === (b[1] - a[1]) * (c[0] - a[0]))
				continue;
			if (
				polygon.every(([x]) => x <= parentRect.left) ||
				polygon.every(([x]) => x >= parentRect.right) ||
				polygon.every(([, y]) => y <= parentRect.top) ||
				polygon.every(([, y]) => y >= parentRect.bottom)
			)
				continue;
			const style = getComputedStyle(node);
			if (
				style.opacity === '0' ||
				style.clipPath !== 'none' ||
				(visibility.has(node)
					? visibility.get(node) !== 'visible'
					: isHiddenInComposition(node, rootElement, style))
			)
				continue;
			painted =
				!isColorTransparent(style.backgroundColor) ||
				(node.childNodes.length === 1 &&
					node.firstChild instanceof Text &&
					node.firstChild.data.trim().length > 0);
		}
	};

	const arrive = () => {
		const node = treeWalker.currentNode;
		if (is3dContext(node)) {
			const planes: Plane<Fragment>[] = [];
			collectPlanes(node, planes, []);
			// A transparent wrapper contributes no dividing surface. Clipping
			// descendants against it twice leaves seams on antialiased edges.
			// Keep the existing partition for older software compositors and depth shears.
			const rootStyle = getComputedStyle(node);
			const sorted =
				(eye && node === rootElement) ||
				(planes.some(({item}) => item.projected) &&
					supportsProjectedGroups(
						node.ownerDocument.defaultView?.navigator.userAgent ?? '',
					) &&
					rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
					isPlainBox(node, rootStyle))
					? [planes[0], ...sortPlanes(planes.slice(1))]
					: sortPlanes(planes);
			if (sorted.length > planes.length) markPaintedBackdrops(planes);
			contexts.push({root: node, planes: sorted, index: 0});
			enterPlane();
			if (
				sorted[0] === planes[0] &&
				sorted.length === planes.length &&
				sorted.length > 2 &&
				rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
				isPlainBox(node, rootStyle) &&
				sorted.some(({polygon}) =>
					polygon.some(
						([x, y]) =>
							x < parentRect.left ||
							x > parentRect.right ||
							y < parentRect.top ||
							y > parentRect.bottom,
					),
				)
			) {
				const faces: GroupFace[] = [];
				for (const {item, clip} of sorted.slice(1)) {
					if (
						!item.face ||
						item.containment.length ||
						clip.length ||
						item.node.parentNode !== node
					)
						return true;
					faces.push(item.face);
				}

				if (enteredPlane) enteredPlane.faces = faces;
			}
		}

		return true;
	};

	const nextSibling = (): Node | null => {
		if (treeWalker.currentNode === rootElement) return null;
		const node = treeWalker.currentNode;
		const parent = paintParents.get(node) ?? node.parentNode!;
		const children = getChildren(parent, null);
		if (children === null) return treeWalker.nextSibling();
		const index = children.indexOf(treeWalker.currentNode);
		if (index === children.length - 1) return null;
		treeWalker.currentNode = children[index + 1];
		return treeWalker.currentNode;
	};

	const skipChildren = (): boolean => {
		while (true) {
			const context = contexts[contexts.length - 1];
			if (
				context &&
				treeWalker.currentNode === context.planes[context.index].item.node
			) {
				context.index++;
				if (context.index < context.planes.length) {
					enterPlane();
					return true;
				}

				contexts.pop();
				treeWalker.currentNode = context.root;
				continue;
			}

			if (nextSibling()) return arrive();
			const parent = paintParents.get(treeWalker.currentNode);
			if (parent) {
				treeWalker.currentNode = parent;
			} else if (!treeWalker.parentNode()) {
				return false;
			}
		}
	};

	arrive();
	return {
		skipChildren: (capturedSubtree: boolean) => {
			// Culling an individual back face must keep its front-facing descendants.
			if (!capturedSubtree) return skipChildren();
			// An explicit subtree skip (for example, after capturing vertical
			// text) also consumes descendants already queued as separate planes.
			// Normal own-box traversal still advances to those planes below.
			const context = contexts.at(-1);
			const node = treeWalker.currentNode;
			// A captured text block already includes its inline runs, even if
			// interleaving queued those descendants as separate paint siblings.
			if (orderedChildren.get(node)?.length === 0) {
				const parent = paintParents.get(node) ?? node.parentNode;
				const siblings = parent && orderedChildren.get(parent);
				if (parent && siblings) {
					orderedChildren.set(
						parent,
						siblings.filter((child) => child === node || !node.contains(child)),
					);
				}
			}

			const plane = context?.planes[context.index].item;
			if (context && plane?.ownBoxOnly && plane.node === node) {
				context.planes = context.planes.filter(
					({item}, index) =>
						index <= context.index ||
						item.node === node ||
						!node.contains(item.node),
				);
			}

			return skipChildren();
		},
		takeEnteredPlane: () => {
			const plane = enteredPlane;
			enteredPlane = null;
			return plane;
		},
		nextNode: (): boolean => {
			const context = contexts[contexts.length - 1];
			const plane = context?.planes[context.index].item;
			if (plane?.ownBoxOnly && plane.node === treeWalker.currentNode) {
				return skipChildren();
			}

			const parent = treeWalker.currentNode;
			if (!treeWalker.firstChild()) return skipChildren();
			const children = getChildren(parent, null);
			if (children === null) return arrive();
			if (children.length === 0) {
				treeWalker.currentNode = parent;
				return skipChildren();
			}

			treeWalker.currentNode = children[0];
			return arrive();
		},
	};
};
