import type {PaintBox} from '../display-list';
import type {InternalState} from '../internal-state';
import {parseBorderRadius} from './border-radius';
import type {calculateTransforms} from './calculate-transforms';
import {getInsetRect, parseClipPath} from './clip-path';
import {doRectsIntersect} from './do-rects-intersect';
import type {BackdropFilter} from './filter-list';
import {isColorTransparent} from './get-background-fill';
import type {RasterAlignment} from './get-precomposed-layer-geometry';
import {isGradientMask, type MaskImageInfo} from './mask-image';
import {isSingleBackgroundFill, wrapsSingleFill} from './opacity';
import {isTranslation, isUniformScaleAndTranslation} from './transform';
import {transformDOMRect} from './transform-rect-with-matrix';

// CSS content lies on z = 0. Drop depth before inverting so a rotation
// about X or Y does not shrink the input twice. A transform such as
// translateZ() without perspective still has a flat screen projection.
const getBackdropProjection = (m: DOMMatrix) => {
	if (m.is2D) return m;
	if (m.m14 === 0 && m.m24 === 0 && m.m44 === 1)
		return new DOMMatrix([m.a, m.b, m.c, m.d, m.e, m.f]);
	return new DOMMatrix([
		m.m11,
		m.m12,
		0,
		m.m14,
		m.m21,
		m.m22,
		0,
		m.m24,
		0,
		0,
		1,
		0,
		m.m41,
		m.m42,
		0,
		m.m44,
	]);
};

type Surface = {
	rect: DOMRect;
	scale: number;
};

// The two rasters share pixel centers and edges if the panel maps each
// texel to one whole destination pixel, including swaps of the axes and
// reflections. A pointwise filter can then run directly on the local input.
const sharesPixelGrid = (
	projection: DOMMatrix,
	source: Surface,
	target: Surface,
) => {
	if (!projection.is2D) return false;
	const {a, b, c, d, e, f} = projection;
	const step = target.scale / source.scale;
	const aligned =
		b === 0 && c === 0 && Math.abs(a) === step && Math.abs(d) === step;
	const swapped =
		a === 0 && d === 0 && Math.abs(b) === step && Math.abs(c) === step;
	if (!aligned && !swapped) return false;
	const {x, y} = target.rect;
	return (
		Number.isInteger((a * x + c * y + e - source.rect.x) * source.scale) &&
		Number.isInteger((b * x + d * y + f - source.rect.y) * source.scale)
	);
};

export type BackdropInput = {
	// A null owner lets descendants read through the surface. Otherwise
	// only this box can sample the parent, before painting its own content.
	owner: Element | null;
	outer: BackdropInput | null;
	source: Surface & {canvas: OffscreenCanvas};
	target: Surface;
	matrix: DOMMatrix;
	projection: DOMMatrix;
	origin: {x: number; y: number} | null;
	deviceFilter: Extract<BackdropFilter, {type: 'color'}> | null;
	underlay: {context: OffscreenCanvasRenderingContext2D | null} | null;
	[Symbol.dispose]: () => void;
};

type Effects = ReturnType<typeof calculateTransforms>['precompositing'];

export type DeviceMask = {
	resource: string | Extract<MaskImageInfo, {type: 'layers'}>;
	matrix: DOMMatrix;
	rect: DOMRect;
};

// A mask supplies coverage, not source resolution. Paint bitmap content
// straight onto the output grid and map only the alpha of the CSS box.
const planDeviceMask = (
	command: PaintBox | null,
	transforms: ReturnType<typeof calculateTransforms>,
	matrix: DOMMatrix,
	rect: DOMRect,
): DeviceMask | null => {
	const effects = transforms.precompositing;
	if (
		!command?.hasBitmap ||
		!transforms.ownTransformOnly ||
		!matrix.is2D ||
		isTranslation(matrix) ||
		effects.needs3DTransformViaWebGL ||
		effects.needsFilterPrecompositing ||
		effects.needsBlendMode ||
		command.effects.filter ||
		command.effects.backdropFilter ||
		command.effects.readers ||
		command.transform.preserves3d ||
		!rect.width ||
		!rect.height
	)
		return null;
	const clip = effects.needsSvgClip;
	const mask = effects.needsMaskImage;
	const resource =
		!clip &&
		mask?.type === 'layers' &&
		isGradientMask(mask) &&
		!mask.style.maskClip.includes('no-clip')
			? mask
			: !mask &&
				  typeof clip === 'string' &&
				  clip.startsWith('inset(') &&
				  !clip.includes('-')
				? clip
				: null;
	if (!resource) return null;
	return {resource, matrix, rect};
};

const getVisibleInset = (
	clip: string,
	rect: DOMRect,
	matrix: DOMMatrix,
	target: DOMRect,
) => {
	if (
		!matrix.is2D ||
		matrix.b ||
		matrix.c ||
		!matrix.a ||
		!matrix.d ||
		!clip.endsWith(')')
	)
		return null;
	const index = clip.indexOf(' round ');
	if (index === -1) return null;
	const path = clip.slice(0, index) + ')';
	const shape = parseClipPath(path, rect);
	if (shape.type !== 'inset') return null;
	const box = getInsetRect(rect, shape);
	const corners = parseBorderRadius({
		borderRadius: clip.slice(index + 7, -1),
		width: box.width,
		height: box.height,
	});
	const viewport = transformDOMRect({matrix: matrix.inverse(), rect: target});
	const {topLeft, topRight, bottomLeft, bottomRight} = corners;
	const left = viewport.left - box.left;
	const right = box.right - viewport.right;
	const top = viewport.top - box.top;
	const bottom = box.bottom - viewport.bottom;
	return (left >= topLeft.horizontal || top >= topLeft.vertical) &&
		(right >= topRight.horizontal || top >= topRight.vertical) &&
		(left >= bottomLeft.horizontal || bottom >= bottomLeft.vertical) &&
		(right >= bottomRight.horizontal || bottom >= bottomRight.vertical)
		? path
		: null;
};

// Text only influences raster scale if the run can reach this
// destination. A space, hidden label or offscreen caption must not move
// the samples of an otherwise identical image.
const hasTextInView = (
	box: PaintBox | null,
	state: InternalState,
	matrix: DOMMatrix,
	target: DOMRect,
) => {
	const list = state.displayList;
	if (!box || !list || box.textStart === box.textEnd) return false;
	const range = box.node.ownerDocument.createRange();
	for (let i = box.textStart; i < box.textEnd; i++) {
		const {node, paints} = list.text[i];
		if (!paints) continue;
		range.selectNodeContents(node);
		const rect = range.getBoundingClientRect();
		if (
			rect.width &&
			rect.height &&
			doRectsIntersect(transformDOMRect({matrix, rect}), target)
		)
			return true;
	}

	return false;
};

// CSS effects describe what must be grouped. The target also depends on
// the geometry of this replay and on whether the group has a single paint.
export const planRenderPass = ({
	transforms,
	state,
	matrix,
	dimensions,
	parentRect,
	allowDeviceMask,
	textRun,
	unfilteredOpacity,
	hidden,
}: {
	transforms: ReturnType<typeof calculateTransforms>;
	state: InternalState;
	matrix: DOMMatrix;
	dimensions: DOMRect;
	parentRect: DOMRect;
	allowDeviceMask: boolean;
	textRun: boolean;
	unfilteredOpacity: boolean;
	hidden: boolean;
}) => {
	const {
		command,
		element,
		computedStyle: style,
		precompositing: effects,
	} = transforms;
	const {backdropInput: input, visibility} = state;
	const foreground = state.backdropForeground?.element;
	const unitTransform = isTranslation(matrix);
	const backdrop =
		foreground === element ? null : (command?.effects.backdropFilter ?? null);
	const isChromium = /Chrome\/|Chromium\//.test(navigator.userAgent);
	const chromium = Boolean(backdrop && isChromium);
	// A front-facing plane can rasterize text at its exact projected
	// scale. Under perspective Chromium aligns the line to the layout
	// box before projecting it. A simple scale uses the destination grid.
	let alignment: RasterAlignment = null;
	if (isChromium && command?.effects.hasBackdrop) alignment = 'backdrop';
	else if (
		isChromium &&
		effects.needs3DTransformViaWebGL &&
		matrix.m14 === 0 &&
		matrix.m24 === 0 &&
		matrix.m44 > 0 &&
		matrix.a === matrix.d &&
		matrix.a > matrix.m44 &&
		!matrix.b &&
		!matrix.c &&
		!command?.hasBitmap &&
		!command?.effects.readers &&
		(textRun || hasTextInView(command, state, matrix, parentRect))
	) {
		if (matrix.m44 === 1) alignment = 'device';
		else {
			const anchor = textRun
				? (element.parentElement?.getBoundingClientRect() ?? dimensions)
				: dimensions;
			// Inline ink starts at the enclosing column. The baseline
			// snaps to the nearest CSS pixel before applying the scale.
			alignment = {left: Math.floor(anchor.left), top: Math.round(anchor.top)};
		}
	}

	const rounded = style.borderRadius !== '0px';
	const shiftedBackdrop = Boolean(
		backdrop &&
		rounded &&
		unitTransform &&
		(!Number.isInteger(matrix.e) || !Number.isInteger(matrix.f)),
	);
	// A spatial filter needs the panel's axes. Keep a flat color operation
	// in screen space to avoid resampling its input twice.
	// Nested filters read only the panel's foreground. A plain panel on the
	// current grid can capture it directly. Otherwise use a local surface.
	const localBackdrop =
		chromium &&
		backdrop !== null &&
		input?.owner !== element &&
		matrix.is2D &&
		(shiftedBackdrop ||
			(command?.effects.readers &&
				(!matrix.isIdentity ||
					style.boxShadow !== 'none' ||
					style.borderWidth !== '0px')) ||
			(!isUniformScaleAndTranslation(matrix) &&
				(backdrop.type === 'spatial' ||
					rounded ||
					element.childElementCount > 0)));

	const clip = effects.needsSvgClip;
	// A rounded inset is a rectangular clip wherever all four curves
	// lie outside the target. In that region the source can paint directly.
	const directClip =
		typeof clip === 'string' &&
		clip.startsWith('inset(') &&
		!effects.needsMaskImage &&
		!effects.needsIsolation &&
		!effects.needsFilterPrecompositing &&
		!effects.needsBlendMode &&
		!backdrop &&
		!command?.effects.filter &&
		(element.currentCSSZoom ?? 1) === 1
			? getVisibleInset(clip, dimensions, matrix, parentRect)
			: null;
	const needsGroup =
		localBackdrop ||
		effects.needsBlendMode !== null ||
		effects.needsIsolation ||
		effects.needsSvgClip !== null ||
		effects.needsFilterPrecompositing?.includes('url(') === true;
	let opacity: 'fill' | 'child' | 'text' | 'group' = 'group';
	if (unfilteredOpacity && effects.needsIsolation) {
		if (unitTransform && isSingleBackgroundFill(element, style))
			opacity = 'fill';
		else if (unitTransform && wrapsSingleFill(element, style, visibility))
			opacity = 'child';
		else if (
			command?.textLayout &&
			matrix.is2D &&
			style.backgroundClip === 'text' &&
			style.borderWidth === '0px' &&
			style.boxShadow === 'none' &&
			style.outlineStyle === 'none' &&
			style.clipPath === 'none' &&
			style.clip === 'auto' &&
			!backdrop &&
			!hidden
		)
			opacity = 'text';
	}

	// Bound a projected texture before choosing its raster scale. A mask
	// clipped to a CSS box cannot reveal a distant child, but filters may
	// still need its pixels. Flat tiled masks keep their sampling padding.
	const mask = effects.needsMaskImage;
	const boxMask =
		effects.needs3DTransformViaWebGL &&
		mask !== null &&
		!effects.needsFilterPrecompositing &&
		!command?.effects.readers &&
		(mask.type === 'url' ||
			(!mask.style.maskClip.includes('no-clip') &&
				mask.layers.every((layer) => layer?.type !== 'svg-mask')));
	return {
		alignment,
		transforms,
		dimensions,
		matrix,
		parentRect,
		unitTransform,
		unfilteredOpacity,
		boxMask,
		directClip,
		deviceMask:
			allowDeviceMask && !directClip && !hidden && !backdrop
				? planDeviceMask(command, transforms, matrix, dimensions)
				: null,
		backdropFilter: backdrop,
		chromiumBackdrop: chromium,
		localBackdrop,
		shiftedBackdrop,
		needsGroup,
		opacity,
		// A text layout can decline a run (e.g. a document-only font).
		// Preserve the original group as the fallback in that case.
		surface:
			(effects.needsPrecompositing || localBackdrop) &&
			!directClip &&
			opacity !== 'fill' &&
			opacity !== 'child',
	};
};

// The input follows effect ownership, independently of how many canvases
// were allocated. Capture only earlier paint on the active path. Keep a
// group's own filtered source separate from the backdrop it blends with.
export const resolveBackdropInput = ({
	command,
	filter,
	backdrop,
	outer,
	source,
	target,
	matrix,
	origin,
	effects,
}: {
	command: PaintBox | null;
	filter: string | null;
	backdrop: BackdropFilter | null;
	outer: BackdropInput | null;
	source: BackdropInput['source'];
	target: Surface;
	matrix: DOMMatrix;
	origin: BackdropInput['origin'];
	effects: Effects;
}): BackdropInput | null => {
	if (!command) return null;
	// The panel may sample its parent in any render target. The transform
	// and raster density determine the mapping, never the read boundary.
	const own = backdrop !== null;

	// A transform by itself is only a boundary for blending.
	const through =
		command.effects.readers &&
		!command.effects.backdropRoot &&
		!command.effects.blendGroup;
	if (!own && !through) return null;
	// A pointwise operation commutes with coverage, but not with bilinear
	// resampling. Project the panel's coverage and keep its source on the
	// destination grid whenever sampling it locally would move pixel centers.
	const projection = getBackdropProjection(matrix);
	// A single reader at the start of a transparent pass has exactly the
	// same source as the pass itself. Once any paint precedes it, we must
	// sample the combination of the local pixels and the outer backdrop.
	let first = own ? backdrop : null;
	const {readers} = command.effects;
	if (
		through &&
		readers &&
		readers.end === readers.start + 1 &&
		!command.transform.preserves3d
	) {
		const child = command.children[0];
		if (
			child &&
			'effects' in child &&
			child.effects.backdropFilter?.type === 'color' &&
			!child.effects.readers &&
			child.clip === command.clip
		) {
			const style = getComputedStyle(command.node);
			if (
				isColorTransparent(style.backgroundColor) &&
				style.backgroundImage === 'none' &&
				style.borderWidth === '0px' &&
				style.boxShadow === 'none' &&
				style.outlineStyle === 'none' &&
				style.clip === 'auto'
			)
				first = child.effects.backdropFilter;
		}
	}

	const deviceFilter =
		first?.type === 'color' &&
		!filter &&
		!effects.needsBlendMode &&
		!origin &&
		outer?.owner !== null &&
		!sharesPixelGrid(projection, source, target)
			? first
			: null;
	// Blends and nested backdrop filters see the group's foreground,
	// including its tint. Add the filtered backdrop after the group paints.
	const underlay =
		deviceFilter ||
		(own &&
			(readers ||
				effects.needsBlendMode ||
				command.effects.blendGroup ||
				filter))
			? {context: null as OffscreenCanvasRenderingContext2D | null}
			: null;
	return {
		owner: own ? command.node : null,
		outer: outer?.owner === null ? outer : null,
		source,
		target,
		matrix,
		projection,
		origin,
		deviceFilter,
		underlay,
		[Symbol.dispose]() {
			if (underlay?.context) underlay.context.canvas.width = 0;
		},
	};
};
