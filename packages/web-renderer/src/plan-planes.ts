import {
	requiresIsolation,
	sortsChildrenIn3d,
	type PaintBox,
	type PaintItem,
} from './display-list';
import {
	calculateTransforms,
	type TransformStyleCache,
	type ProjectedOrigin,
} from './drawing/calculate-transforms';
import type {GroupFace} from './drawing/draw-perspective-fill';
import {isColorTransparent} from './drawing/get-background-fill';
import {hasApplicableAnimation} from './drawing/has-applicable-animation';
import {supportsProjectedGroups} from './drawing/has-hard-image-edges';
import {
	canApplyCssTransforms,
	hasTransformCssValue,
	hasAnyTransformCssValue,
} from './drawing/has-transform';
import {isHiddenInComposition} from './drawing/is-hidden-in-composition';
import {isPlainBox, isWebKit} from './drawing/opacity';
import {getProjectedFill, getTexturePlacement} from './drawing/plane-geometry';
import {sortPlanes, splitPolygon, type Plane} from './drawing/sort-planes';
import {getFaceMatrix} from './drawing/transform';
import type {InternalState} from './internal-state';

// A transformed child can show its own front face even when the parent
// faces away. Ordinary content is painted on the parent's hidden face.
const hasIndependentFace = ({node: element, transform}: PaintBox) => {
	const style = getComputedStyle(element);
	if (!canApplyCssTransforms({element, computedStyle: style})) return false;
	if (transform.preserves3d || hasTransformCssValue(transform)) return true;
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

type Fragment = {
	face: GroupFace | null;
	projected: boolean;
	command: PaintItem;
	ownBoxOnly: boolean;
	paintedBackdrop: boolean;
};

// Resolve plane geometry in the current target's coordinates. A layer can
// change the raster origin and scale without changing CSS paint order.
export const planPlanes = ({
	group,
	paint,
	snapTextures,
	projectedOrigin,
	parentRect,
	rootElement,
	transformStyleCache,
}: {
	group: PaintBox;
	paint: InternalState;
	snapTextures: boolean;
	projectedOrigin: ProjectedOrigin | null;
	parentRect: DOMRect;
	rootElement: HTMLElement | SVGElement;
	transformStyleCache: TransformStyleCache;
}) => {
	const {visibility, faceTransform: orientation} = paint;
	const collectPlanes = (command: PaintBox, planes: Plane<Fragment>[]) => {
		const {node: element} = command;
		const preserve3d = sortsChildrenIn3d(command, rootElement);
		let hideContent: boolean;
		let polygon: number[][];
		let projected: boolean;
		let face: GroupFace | null = null;
		{
			using transforms = calculateTransforms({
				layoutTranslation: null,
				paint,
				textMeasurement: null,
				element,
				rootElement,
				transformStyleCache,
				isolated: false,
			});
			// A translucent solid uses the same snapped geometry as the paint
			// pass, but cannot join a batch of opaque faces.
			const fill =
				requiresIsolation(command.effects) && transforms.opacity === 1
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
			hideContent =
				preserve3d &&
				style.backfaceVisibility === 'hidden' &&
				!isWebKit(navigator.userAgent) &&
				getFaceMatrix(command, transforms.totalMatrix, orientation).inverse()
					.m33 < 0;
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

			// Snapping a child independently can put it behind its own parent.
			// Only a face with its own depth transform needs a separate plane.
			const snap = snapTextures && !projectedOrigin;
			const onParentPlane = snap && !transforms.changesPlane();
			const solid = onParentPlane ? null : fill;
			const texture =
				snap && !onParentPlane && !preserve3d && !fill
					? getTexturePlacement(element, transforms, null)
					: null;
			const {left, top, right, bottom} =
				solid?.dimensions ?? transforms.dimensions;
			const matrix =
				solid?.matrix ?? texture?.measure ?? transforms.totalMatrix;
			projected =
				transforms.totalMatrix.m14 !== 0 || transforms.totalMatrix.m24 !== 0;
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
			polygon = splitPolygon(
				corners,
				corners.map((corner) => corner[3] - 1e-4),
			).front.map(([x, y, z, w]) => [x / w, y / w, z / w]);
		}

		planes.push({
			item: {
				projected,
				face,
				command,
				ownBoxOnly: preserve3d,
				paintedBackdrop: false,
			},
			polygon,
			clip: [],
		});
		if (!preserve3d) return;
		for (const child of command.children) {
			if ('children' in child) {
				if (!hideContent || hasIndependentFace(child))
					collectPlanes(child, planes);
			} else if (!hideContent) {
				planes.push({
					item: {
						face: null,
						projected: false,
						command: child,
						ownBoxOnly: false,
						paintedBackdrop: false,
					},
					polygon,
					clip: [],
				});
			}
		}
	};

	// The transparent root still partitions its children. Only expand a
	// split solid quad if an earlier flat plane contributed paint. Use
	// paint order here, before the fragments move into depth order.
	const markPaintedBackdrops = (planes: Plane<Fragment>[]) => {
		const root = planes[0];
		const depth = root.polygon[0]?.[2];
		let painted = false;
		for (const {item, polygon} of planes) {
			const {node} = item.command;
			if (
				node !== root.item.command.node &&
				node.parentNode !== root.item.command.node
			)
				continue;
			if (painted) {
				item.paintedBackdrop = true;
				continue;
			}

			if (
				!('effects' in item.command) ||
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
				item.command.effects.opacity === 0 ||
				item.command.effects.clipPath !== 'none' ||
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

	const {node: groupElement} = group;
	const unsorted: Plane<Fragment>[] = [];
	collectPlanes(group, unsorted);
	// A transparent wrapper contributes no dividing surface. Clipping
	// descendants against it twice leaves seams on antialiased edges.
	// Keep the existing partition for older software compositors and depth shears.
	const rootStyle = getComputedStyle(groupElement);
	const sorted =
		unsorted.some(({item}) => item.projected) &&
		supportsProjectedGroups(
			groupElement.ownerDocument.defaultView?.navigator.userAgent ?? '',
		) &&
		rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
		isPlainBox(groupElement, rootStyle)
			? [unsorted[0], ...sortPlanes(unsorted.slice(1))]
			: sortPlanes(unsorted);
	if (sorted.length > unsorted.length) markPaintedBackdrops(unsorted);

	if (
		sorted[0] === unsorted[0] &&
		sorted.length === unsorted.length &&
		sorted.length > 2 &&
		rootStyle.backgroundColor === 'rgba(0, 0, 0, 0)' &&
		isPlainBox(groupElement, rootStyle) &&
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
				clip.length ||
				item.command.node.parentNode !== groupElement
			)
				return {planes: sorted, faces: null};
			faces.push(item.face);
		}

		return {planes: sorted, faces};
	}

	return {planes: sorted, faces: null};
};
