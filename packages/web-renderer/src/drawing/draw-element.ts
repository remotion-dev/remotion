import type {LogLevel} from 'remotion';
import {compose} from '../compose';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {clipsToBoxes, scalePixelLengths} from './background-image-rect';
import {parseBorderRadius, setBorderRadius} from './border-radius';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {getInsetRect, parseClipPath, setClipPath} from './clip-path';
import {
	drawBackdropBlur,
	drawBackdropColor,
	drawRotatedBackdrop,
	isBackdropColorFilter,
} from './draw-backdrop-filter';
import {drawBackground} from './draw-background';
import {drawBorder} from './draw-border';
import {drawBorderRadius} from './draw-box-shadow';
import {
	drawInlineOutline,
	drawOutline,
	parseOutlineWidth,
	parseOutlineOffset,
} from './draw-outline';
import type {DrawFn} from './drawn-fn';
import {setFilter} from './filter';
import {drawGeneratedBoxes, hasGeneratedBoxes} from './generated-boxes';
import {getBoxBasedOnBackgroundClip} from './get-padding-box';
import {hasHardImageEdges} from './has-hard-image-edges';
import {needsGradientRaster} from './inset-paint';
import {hasPreserve3dParent} from './isolation';
import {getLinearLayers} from './linear-layers';
import {setOverflow} from './overflow';
import {hasScrollableOverflow, parseOverflowClipMargin} from './overflow-clip';
import {needsPremultipliedGradient} from './parse-linear-gradient';
import {canRoundBackdrop} from './round-backdrop';
import {
	drawRoundedFill,
	inlineDirection,
	needsCssGradient,
} from './rounded-fill';
import {setTransform} from './transform';
import {transformDOMRect} from './transform-rect-with-matrix';

export {prepareShadowBox} from './paint-shadow-box';

const isTranslation = (m: DOMMatrix) =>
	m.is2D && m.a === 1 && m.d === 1 && m.b === 0 && m.c === 0;

const snapCanvasBox = (
	box: DOMRect,
	{a, b, c, d, e, f}: DOMMatrix,
	hardEdges: boolean,
) => {
	if (a <= 1 || a >= 2 || a !== d || b !== 0 || c !== 0) return box;
	const start = hardEdges ? Math.round : Math.floor;
	const end = hardEdges ? Math.round : Math.ceil;
	const x = start(box.left * a + e);
	const y = start(box.top * d + f);
	return new DOMRect(
		(x - e) / a,
		(y - f) / d,
		(end(box.right * a + e) - x) / a,
		(end(box.bottom * d + f) - y) / d,
	);
};

// A wrapper can have children that escape an ancestor's overflow clip.
// Clip its own paint, including pre-rendered shadows, separately.
const clipBox = (
	context: OffscreenCanvasRenderingContext2D,
	element: HTMLElement | SVGElement,
	{overflowClips}: InternalState,
) => {
	if (!overflowClips.size) return null;
	const restores: Array<() => void> = [];
	for (const clip of overflowClips) {
		const restore = clip(context, element, 'box');
		if (restore) restores.push(restore);
	}

	return () => {
		for (const restore of restores.reverse()) restore();
	};
};

// The leading flex item paints before the child filter. Its position and
// size must not depend on the sibling omitted by the generated-box painter.
const hasLeadingDecoration = (element: Element, style: CSSStyleDeclaration) => {
	if (
		!(element instanceof HTMLDivElement) ||
		style.contentVisibility === 'hidden' ||
		style.display !== 'flex' ||
		style.flexDirection !== 'row' ||
		style.flexWrap !== 'nowrap' ||
		!['normal', 'flex-start', 'start'].includes(style.justifyContent) ||
		element.childNodes.length !== 1 ||
		!element.firstElementChild
	)
		return false;
	const before = getComputedStyle(element, '::before');
	return (
		before.content === '""' &&
		// A sibling can move the shared flex baseline in either direction.
		!(
			before.alignSelf === 'auto' ? style.alignItems : before.alignSelf
		).includes('baseline') &&
		before.flexGrow === '0' &&
		before.flexShrink === '0' &&
		before.position === 'static' &&
		before.order === '0' &&
		getComputedStyle(element.firstElementChild).order === '0' &&
		getComputedStyle(element, '::after').content === 'none'
	);
};

// A child filter samples the current backdrop root's foreground, including
// previous siblings, but never the already filtered scene behind the root.
const nestedBounds = ({
	element,
	parent,
	state,
	scale,
	getPaintBox,
}: {
	element: HTMLElement | SVGElement;
	parent: DOMRect;
	state: InternalState;
	scale: number;
	getPaintBox: () => DOMRect;
}) => {
	if (!element.firstElementChild) return null;
	let bounds: DOMRect | null = null;
	const descendants = element.getElementsByTagName('*');
	for (let i = 0; i < descendants.length; i++) {
		const style = getComputedStyle(descendants[i]);
		if (
			!style.backdropFilter ||
			style.backdropFilter === 'none' ||
			style.display === 'none'
		)
			continue;
		bounds ??= getBiggestBoundingClientRect(
			element,
			{
				scope: 'subtree',
				includePaintOutsets: true,
				filterRoot: state.filterRoot,
			},
			'stacked-gradient',
		);
		// Overflow clips the output, but each filter needs its full input box.
		const box = descendants[i].getBoundingClientRect();
		if (!box.width || !box.height) continue;
		const left = Math.min(box.left, bounds.left);
		const top = Math.min(box.top, bounds.top);
		bounds = new DOMRect(
			left,
			top,
			Math.max(box.right, bounds.right) - left,
			Math.max(box.bottom, bounds.bottom) - top,
		);
	}

	if (!bounds) return null;
	// Generated flex items can extend below a max-height without adding
	// any DOM rectangles to the subtree measurement.
	if (
		element instanceof HTMLElement &&
		getComputedStyle(element).overflowY === 'visible' &&
		element.scrollHeight > element.clientHeight
	) {
		const paintBottom =
			element.getBoundingClientRect().bottom +
			(element.scrollHeight - element.clientHeight) *
				(element.currentCSSZoom ?? 1);
		bounds.height = Math.max(bounds.height, paintBottom - bounds.top);
	}

	// Include the root's snapped layout edges as well as overflowing paint.
	// At double resolution a half CSS pixel can add a whole device column.
	// A descendant can round its layout edge by half a CSS pixel before
	// its translation is applied, even if the root itself is integral.
	const outset = scale > 1 ? 0.5 : 0;
	const root = getPaintBox();
	const x = Math.max(
		0,
		Math.floor(Math.min(bounds.left - outset - parent.left, root.left) * scale),
	);
	const y = Math.max(
		0,
		Math.floor(Math.min(bounds.top - outset - parent.top, root.top) * scale),
	);
	const right = Math.ceil(
		Math.min(
			Math.max(bounds.right + outset - parent.left, root.right),
			parent.width,
		) * scale,
	);
	const bottom = Math.ceil(
		Math.min(
			Math.max(bounds.bottom + outset - parent.top, root.bottom),
			parent.height,
		) * scale,
	);
	const width = right - x;
	const height = bottom - y;
	if (
		!(
			width > 0 &&
			height > 0 &&
			width <= 16384 &&
			height <= 16384 &&
			width * height <= 16 * 1024 ** 2
		)
	)
		return null;
	return {
		raw: bounds,
		outset,
		panel: root,
		cutout: new DOMRect(
			parent.left + x / scale,
			parent.top + y / scale,
			width / scale,
			height / scale,
		),
	};
};

export const drawElement = async ({
	encloseCanvas,
	inlineFragments,
	getBackdropState,
	waitForPageResponsiveness,
	shadowBox,
	rect,
	computedStyle,
	context,
	draw,
	drawContent,
	totalMatrix,
	hasCssTransform,
	snapGradientBox,
	parentRect,
	logLevel,
	element,
	internalState,
	scale,
	hidden = false,
}: {
	encloseCanvas: boolean;
	inlineFragments: DOMRectList | null;
	getBackdropState: (tinted: boolean) => InternalState;
	shadowBox: (() => void) | null;
	rect: DOMRect;
	computedStyle: CSSStyleDeclaration;
	context: OffscreenCanvasRenderingContext2D;
	totalMatrix: DOMMatrix;
	hasCssTransform: boolean;
	snapGradientBox: (box: DOMRect) => DOMRect;
	draw: DrawFn;
	drawContent: DrawFn | null;
	parentRect: DOMRect;
	logLevel: LogLevel;
	element: HTMLElement | SVGElement;
	internalState: InternalState;
	scale: number;
	hidden?: boolean;
	waitForPageResponsiveness: Parameters<
		typeof compose
	>[0]['waitForPageResponsiveness'];
}) => {
	// A pseudo-element may explicitly restore visibility on a hidden host.
	const decorated =
		hasGeneratedBoxes(element) ||
		(internalState.backdropRoot?.element === element &&
			hasLeadingDecoration(element, computedStyle));
	if (shadowBox) {
		if (!hidden) {
			const restore = clipBox(context, element, internalState);
			try {
				shadowBox();
			} finally {
				restore?.();
			}
		}

		// Continue through the transform and overflow clip for generated boxes, text and children.
		if (!decorated && !element.hasChildNodes())
			return {cleanupAfterChildren: null};
	}

	if (
		scale > 1 &&
		internalState.backdropRoot?.element === element &&
		totalMatrix.isIdentity &&
		!hasCssTransform
	)
		rect = snapGradientBox(rect);
	const layoutRect = rect;
	const matchCanvas = encloseCanvas && !decorated;
	// Snap in layout space before painting. The border, background and
	// overflow clip need the same edges even when the border is dashed.
	if (
		computedStyle.overflow === 'hidden' &&
		computedStyle.borderRadius !== '0px' &&
		!hasCssTransform &&
		scale === 1 &&
		!matchCanvas &&
		/Chrome\/|Chromium\//.test(navigator.userAgent) &&
		![rect.left, rect.top, rect.right, rect.bottom].every(Number.isInteger)
	) {
		rect = snapGradientBox(rect);
	}

	let borderBox = rect;
	let blurred =
		internalState.backdropRoot?.element === element &&
		internalState.backdropRoot.tinted;
	const backdropFilter =
		internalState.backdropRoot?.element === element
			? 'none'
			: computedStyle.backdropFilter;
	// Skip the user-agent check and list parsing on ordinary elements.
	const chromiumBackdrop =
		backdropFilter &&
		backdropFilter !== 'none' &&
		/Chrome\/|Chromium\//.test(
			element.ownerDocument.defaultView?.navigator.userAgent ?? '',
		);
	const plane =
		chromiumBackdrop && internalState.projectedBackdrop?.element === element
			? internalState.projectedBackdrop
			: null;
	const colorFilter = chromiumBackdrop && isBackdropColorFilter(backdropFilter);
	const rotated =
		chromiumBackdrop &&
		computedStyle.borderRadius === '0px' &&
		totalMatrix.is2D &&
		(totalMatrix.a !== 1 || totalMatrix.b !== 0) &&
		totalMatrix.a === totalMatrix.d &&
		totalMatrix.b === -totalMatrix.c &&
		// Percentage translations can force a CSSOM matrix rounded to six digits.
		Math.abs(Math.hypot(totalMatrix.a, totalMatrix.b) - 1) < 1e-6;
	const scaledBackdrop =
		chromiumBackdrop &&
		!rotated &&
		!plane &&
		totalMatrix.a > 0 &&
		totalMatrix.a !== 1 &&
		totalMatrix.a === totalMatrix.d &&
		totalMatrix.b === 0 &&
		totalMatrix.c === 0;
	const zoom = element.currentCSSZoom ?? 1;
	const backdropScale = scaledBackdrop ? scale * totalMatrix.a : scale;
	const paintScale = backdropScale * zoom;
	const rawRadius = parseFloat(computedStyle.borderRadius) * paintScale;
	const radius = scaledBackdrop ? Math.round(rawRadius) : rawRadius;

	if (
		!hidden &&
		(colorFilter ||
			backdropFilter?.startsWith('blur(') ||
			(chromiumBackdrop && backdropFilter.includes('blur('))) &&
		context.filter === 'none' &&
		(computedStyle.opacity === '1' || plane?.masked) &&
		computedStyle.clipPath === 'none' &&
		(computedStyle.borderRadius === '0px' ||
			(chromiumBackdrop &&
				(computedStyle.maskImage === 'none' || plane?.masked) &&
				canRoundBackdrop(computedStyle, radius, paintScale))) &&
		computedStyle.filter === 'none' &&
		computedStyle.mixBlendMode === 'normal' &&
		totalMatrix.is2D &&
		(rotated ||
			scaledBackdrop ||
			(totalMatrix.a === 1 &&
				totalMatrix.d === 1 &&
				totalMatrix.b === 0 &&
				totalMatrix.c === 0)) &&
		context.globalAlpha === 1 &&
		context.globalCompositeOperation === 'source-over'
	) {
		const drawBackdrop = colorFilter ? drawBackdropColor : drawBackdropBlur;
		const projectedPanel =
			plane && scale === 1 && !radius ? snapGradientBox(rect) : null;
		const plainBackdrop =
			computedStyle.boxShadow === 'none' &&
			computedStyle.borderWidth === '0px' &&
			!shadowBox;
		const nested =
			chromiumBackdrop && totalMatrix.isIdentity && plainBackdrop
				? nestedBounds({
						element,
						parent: parentRect,
						state: internalState,
						scale,
						getPaintBox: () => (hasCssTransform ? rect : snapGradientBox(rect)),
					})
				: null;
		const bounds = nested?.cutout ?? null;
		// Map the panel around the parent origin before clipping the sample.
		const scaledPanel = scaledBackdrop
			? new DOMRect(
					rect.x + (totalMatrix.a - 1) * (parentRect.x + rect.x),
					rect.y + (totalMatrix.d - 1) * (parentRect.y + rect.y),
					rect.width * totalMatrix.a,
					rect.height * totalMatrix.d,
				)
			: null;
		// Chromium snaps layout edges before sampling the backdrop. Keep CSS
		// transforms separate so subpixel translations retain their displacement.
		const panel =
			scaledPanel ??
			projectedPanel ??
			nested?.panel ??
			(!hasCssTransform &&
			(scale === 1 ||
				(internalState.backdropRoot &&
					colorFilter &&
					totalMatrix.isIdentity)) &&
			(internalState.backdropRoot ||
				(chromiumBackdrop &&
					// Individual translations can already land on an integral sample box.
					![
						rect.x + totalMatrix.e,
						rect.y + totalMatrix.f,
						rect.width,
						rect.height,
					].every(Number.isInteger)))
				? snapGradientBox(rect)
				: rect);
		const left = panel.x + totalMatrix.e;
		const top = panel.y + totalMatrix.f;
		const box =
			bounds && radius > 0
				? new DOMRect(
						panel.x + parentRect.x,
						panel.y + parentRect.y,
						panel.width,
						panel.height,
					)
				: null;
		// Outward rounding adds transparent padding to the cutout. Test actual
		// paint bounds before deciding to draw the tint in a separate layer.
		const contained =
			nested &&
			box &&
			nested.raw.left >= parentRect.left + rect.left &&
			nested.raw.top >= parentRect.top + rect.top &&
			nested.raw.right <= parentRect.left + rect.right &&
			nested.raw.bottom <= parentRect.top + rect.bottom;
		// Contained paint can still cross a snapped edge by half a CSS pixel.
		// Pad only the foreground. Changing the blur box changes corner coverage.
		const overflow = contained
			? {
					left: Math.max(
						0,
						Math.ceil((box.left - nested.raw.left + nested.outset) * scale),
					),
					top: Math.max(
						0,
						Math.ceil((box.top - nested.raw.top + nested.outset) * scale),
					),
					right: Math.max(
						0,
						Math.ceil((nested.raw.right - box.right + nested.outset) * scale),
					),
					bottom: Math.max(
						0,
						Math.ceil((nested.raw.bottom - box.bottom + nested.outset) * scale),
					),
				}
			: null;
		// Chromium mirrors blur samples at a clipping backdrop root's edge.
		// Transparent padding outside that edge would fade the visible tint.
		let sample = panel;
		const {backdropRoot} = internalState;
		const root = backdropRoot?.element;
		// The filter surface can clip a snapped edge that extends past the
		// rounded CSS size. Keep the box used to paint the element unchanged.
		if (
			root &&
			colorFilter &&
			!radius &&
			totalMatrix.isIdentity &&
			scale === 1 &&
			!hasCssTransform
		) {
			sample = new DOMRect(
				panel.x,
				panel.y,
				Math.min(panel.width, Math.round(rect.width)),
				Math.min(panel.height, Math.round(rect.height)),
			);
		}

		if (
			root &&
			root.contains(element) &&
			!colorFilter &&
			(totalMatrix.a === 0 || totalMatrix.b === 0)
		) {
			const style = getComputedStyle(root);
			const clipBoth =
				style.overflow === 'hidden' || hasScrollableOverflow(style);
			const clipX = clipBoth || style.overflowX === 'clip';
			const clipY = clipBoth || style.overflowY === 'clip';
			if (clipX || clipY) {
				const {box: clipBoxType, margin} = parseOverflowClipMargin(
					style,
					style.overflow,
				);
				const edge = getBoxBasedOnBackgroundClip(
					root.getBoundingClientRect(),
					style,
					clipBoxType,
					1,
				);
				const clip = backdropRoot.snapClip(
					new DOMRect(
						edge.left - margin,
						edge.top - margin,
						edge.width + 2 * margin,
						edge.height + 2 * margin,
					),
				);

				// The scaled panel already includes the scale about the parent origin.
				const matrix = scaledBackdrop
					? new DOMMatrix().translate(
							parentRect.left + totalMatrix.e,
							parentRect.top + totalMatrix.f,
						)
					: totalMatrix.translate(parentRect.left, parentRect.top);
				const viewport = transformDOMRect({rect: panel, matrix});
				if (rotated) {
					viewport.x = Math.round(viewport.x * scale) / scale;
					viewport.y = Math.round(viewport.y * scale) / scale;
				}

				const intersection = getNarrowerRect({
					firstRect: viewport,
					secondRect: new DOMRect(
						clipX ? clip.left : viewport.left,
						clipY ? clip.top : viewport.top,
						clipX ? clip.width : viewport.width,
						clipY ? clip.height : viewport.height,
					),
				});
				if (intersection.width > 0 && intersection.height > 0) {
					sample = transformDOMRect({
						rect: intersection,
						matrix: matrix.inverse(),
					});
				}
			}
		}

		// A precomposed layer can absorb the transform into its origin or scale.
		// Align the sample edges without moving the foreground or its clip.
		const axisAligned = chromiumBackdrop && !rotated;
		const translated = !plane && !scaledBackdrop && !totalMatrix.isIdentity;
		const transformedLayer =
			internalState.layoutRoot !== null &&
			((!plane && hasCssTransform) || (scale > 1 && radius === 0));
		// Rounded panels paint the tint, border and shadow into the sample itself.
		const scaledMask =
			plane?.masked &&
			plane.matrix.is2D &&
			plane.matrix.a === scale &&
			scale !== 1;
		const alignEdges =
			(plane?.masked && !plane.matrix.isIdentity) ||
			scaledBackdrop ||
			plane?.origin ||
			(axisAligned &&
				!bounds &&
				(translated || transformedLayer) &&
				(radius === 0 ||
					(plainBackdrop &&
						computedStyle.backgroundColor === 'rgba(0, 0, 0, 0)')));
		const deviceBox = (region: DOMRect) => {
			const x = (region.x + (rotated ? 0 : totalMatrix.e)) * scale;
			const y = (region.y + (rotated ? 0 : totalMatrix.f)) * scale;
			const width = region.width * scale;
			const height = region.height * scale;
			if (!alignEdges) return new DOMRect(x, y, width, height);

			// Chromium floors translated color samples in screen space only.
			const snap = colorFilter && translated ? Math.floor : Math.round;
			const deviceLeft = snap(x);
			const deviceTop = snap(y);
			return new DOMRect(
				deviceLeft,
				deviceTop,
				snap(x + width) - deviceLeft,
				snap(y + height) - deviceTop,
			);
		};

		let input = deviceBox(sample);
		// The projected layer can include transparent padding outside the parent.
		// Mirror blur samples at the last visible pixel of the backdrop.
		if (plane?.origin && radius === 0) {
			input = getNarrowerRect({
				firstRect: input,
				secondRect: new DOMRect(
					-plane.origin.x,
					-plane.origin.y,
					plane.canvas.width,
					plane.canvas.height,
				),
			});
		}

		// Cropping a rounded box would create new corners at the frame edge.
		if (
			axisAligned &&
			(!bounds || projectedPanel) &&
			radius === 0 &&
			(input.left < 0 ||
				input.top < 0 ||
				input.right > context.canvas.width ||
				input.bottom > context.canvas.height)
		) {
			input = getNarrowerRect({
				firstRect: input,
				secondRect: new DOMRect(
					0,
					0,
					context.canvas.width,
					context.canvas.height,
				),
			});
		}

		const options: Parameters<typeof drawBackdrop>[0] = {
			plane,
			enlarged: Boolean(
				(scaledBackdrop && totalMatrix.a > 1) || (scaledMask && scale > 1),
			),
			roundedBox: radius > 0 && sample !== panel ? deviceBox(panel) : null,
			colorState: chromiumBackdrop ? internalState : null,
			paintCaption:
				overflow && box
					? {
							element,
							overflow,
							draw: (ctx) =>
								compose({
									element,
									context: ctx,
									parentRect: new DOMRect(
										box.x - overflow.left / scale,
										box.y - overflow.top / scale,
										ctx.canvas.width / scale,
										ctx.canvas.height / scale,
									),
									scale,
									internalState: getBackdropState(true),
									logLevel,
									onlyBackgroundClipText: false,
									onlyRoot: false,
									waitForPageResponsiveness,
								}),
						}
					: !scaledBackdrop &&
						  drawContent &&
						  scale === 1 &&
						  element instanceof HTMLDivElement &&
						  computedStyle.overflow === 'visible' &&
						  computedStyle.display === 'block' &&
						  computedStyle.writingMode === 'horizontal-tb' &&
						  element.firstChild instanceof Text &&
						  element.firstChild === element.lastChild
						? {
								element,
								overflow: null,
								draw: (ctx) =>
									drawContent({
										computedStyle,
										dimensions: rect,
										contextToDraw: ctx,
										snapLayoutBox: null,
										backdrop: {
											dx: panel.x - rect.x,
											dy: panel.y - rect.y,
											left,
											top,
										},
									}),
							}
						: null,
			radius,
			tint:
				bounds && !contained
					? 'rgba(0, 0, 0, 0)'
					: computedStyle.backgroundColor,
			shadow:
				radius > 0 && computedStyle.boxShadow !== 'none'
					? scalePixelLengths(computedStyle.boxShadow, paintScale)
					: null,
			border:
				radius > 0 && computedStyle.borderWidth !== '0px'
					? `${parseFloat(computedStyle.borderWidth) * paintScale}px solid ${computedStyle.borderColor}`
					: null,
			context,
			ownerDocument: element.ownerDocument,
			filter: scalePixelLengths(computedStyle.backdropFilter, zoom),
			left: input.x,
			top: input.y,
			width: input.width,
			height: input.height,
			scale: backdropScale,
		};
		blurred = rotated
			? await drawRotatedBackdrop(
					options,
					totalMatrix,
					parentRect,
					Boolean(colorFilter),
				)
			: await drawBackdrop(options);
		if (blurred && !rotated && !scaledBackdrop && radius === 0)
			borderBox = panel;
		if (!blurred) internalState.onBackdropBlurFailure?.();
		if (bounds && blurred)
			return {
				cleanupAfterChildren: null,
				backdrop: contained ? ('painted' as const) : bounds,
			};
	}

	const {backgroundImage, backgroundColor} = computedStyle;
	// The linear gradient parser paints the first layer. Use the same
	// clip for its rounded corners and its paint bounds.
	const backgroundClip = backgroundImage.startsWith('linear-gradient(')
		? computedStyle.backgroundClip.split(',')[0].trim()
		: computedStyle.backgroundClip;
	// The measured box includes CSS zoom. Scale lengths but leave percentage
	// bases relative to that box, including inside calculated radii.
	const borderRadius = parseBorderRadius({
		borderRadius: scalePixelLengths(computedStyle.borderRadius, zoom),
		width: rect.width,
		height: rect.height,
	});

	const finishTransform = setTransform({
		ctx: context,
		transform: totalMatrix,
		parentRect,
		scale,
	});

	// Canvas clips snap rectangular edges to pixels. For a plain color
	// fill, draw the intersection directly to retain fractional coverage.
	// An inset must clip the generated paint as well as the background.
	let fillRect: DOMRect | null = null;
	let circle: Extract<
		ReturnType<typeof parseClipPath>,
		{type: 'circle'}
	> | null = null;
	if (
		internalState.promotedClip !== element &&
		!decorated &&
		(computedStyle.clipPath.startsWith('inset(') ||
			computedStyle.clipPath.startsWith('circle(')) &&
		!computedStyle.clipPath.includes('round') &&
		element instanceof HTMLDivElement &&
		!element.hasChildNodes() &&
		backgroundImage === 'none' &&
		backgroundClip === 'border-box' &&
		computedStyle.borderWidth === '0px' &&
		computedStyle.borderRadius === '0px' &&
		computedStyle.boxShadow === 'none' &&
		computedStyle.outlineStyle === 'none' &&
		computedStyle.filter === 'none'
	) {
		const shape = parseClipPath(computedStyle.clipPath, rect);
		if (
			shape.type === 'circle' &&
			// drawBackground composites translucent 3D planes from a premultiplied pixel.
			!(backgroundColor.startsWith('rgba(') && hasPreserve3dParent(element)) &&
			!shadowBox &&
			!hidden &&
			!blurred &&
			totalMatrix.is2D &&
			totalMatrix.a === 1 &&
			totalMatrix.d === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0 &&
			(!backdropFilter || backdropFilter === 'none') &&
			/Chrome\/|Chromium\//.test(
				element.ownerDocument.defaultView?.navigator.userAgent ?? '',
			)
		) {
			const {cx, cy} = shape;
			// Compare in raster precision so a 50% circle fits an odd-sized square.
			const r = Math.fround(shape.radius);
			if (
				r > 0 &&
				cx - r >= rect.left &&
				cy - r >= rect.top &&
				cx + r <= rect.right &&
				cy + r <= rect.bottom
			)
				circle = {...shape, radius: r};
		}

		if (shape.type === 'inset') {
			fillRect = getNarrowerRect({
				firstRect: rect,
				secondRect: getInsetRect(rect, shape),
			});
		}
	}

	const finishClipPath = setClipPath({
		ctx: context,
		clipPath:
			fillRect || circle || internalState.promotedClip === element
				? 'none'
				: computedStyle.clipPath,
		element,
		rect: layoutRect,
	});

	// Skip filters retained for inheritance. Keep the existing identity
	// surface on leaves to preserve fractional gradient edge rounding.
	const finishFilter = setFilter({
		ctx: context,
		filter:
			internalState.filteredLayer === element &&
			computedStyle.filter !== 'opacity(1)'
				? 'none'
				: computedStyle.filter,
		scale,
	});

	const restoreBoxClip = shadowBox
		? null
		: clipBox(context, element, internalState);
	const outlined = computedStyle.outlineStyle !== 'none';
	const filtered =
		internalState.filteredLayer === element &&
		computedStyle.filter.includes('blur(');
	// Reuse the CSS background raster for complex gradients and varying-alpha stops. The box
	// paints only its own background, so children can still paint separately.
	const nativeGradient =
		backgroundImage !== 'none' &&
		!decorated &&
		!outlined &&
		computedStyle.borderRadius === '0px' &&
		((!hasCssTransform && computedStyle.borderWidth === '0px') ||
			needsGradientRaster(backgroundImage)) &&
		(needsCssGradient(backgroundImage)
			? clipsToBoxes(computedStyle.backgroundClip)
			: computedStyle.backgroundClip === 'border-box' &&
				needsPremultipliedGradient(backgroundImage));
	const needsInlinePath = outlined
		? computedStyle.outlineStyle === 'solid' &&
			computedStyle.borderRadius === '0px' &&
			computedStyle.backgroundImage === 'none' &&
			computedStyle.writingMode === 'horizontal-tb'
		: computedStyle.borderRadius !== '0px' ||
			computedStyle.backgroundImage !== 'none';
	const lines =
		inlineFragments &&
		inlineFragments.length > 1 &&
		!decorated &&
		needsInlinePath
			? Array.from(inlineFragments, (line) =>
					snapGradientBox(
						new DOMRect(
							line.left - parentRect.x,
							line.top - parentRect.y,
							line.width,
							line.height,
						),
					),
				)
			: null;
	const outlineLines = outlined ? lines : null;
	const slices = outlined ? null : lines;
	// Snap the whole background and individual gradient layers to the same edges.
	const getFillRect = () =>
		!hasCssTransform &&
		scale === 1 &&
		![rect.left, rect.top, rect.width, rect.height].every(Number.isInteger)
			? snapGradientBox(rect)
			: rect;
	const paintedRoundedFill =
		!outlineLines &&
		!shadowBox &&
		!hidden &&
		// Generated children can cover inset outlines. Keep their paint order
		// in the generated box pass.
		(nativeGradient ||
			slices ||
			(outlined ? !decorated : computedStyle.borderRadius !== '0px')) &&
		// Measurement spans draw glyphs in the box pass that this replaces.
		(!element.hasChildNodes() || drawContent !== null) &&
		(await drawRoundedFill({
			background: null,
			slices,
			ctx: context,
			element,
			style: computedStyle,
			filtered,
			rect: getFillRect(),
			corners: borderRadius,
		}));
	let overflowRect = rect;
	// A software canvas and its backing share the same pixel centers.
	// Accelerated canvases supply their own fractional edge coverage.
	const hardCanvas = matchCanvas && hasHardImageEdges();
	if (!hidden && !paintedRoundedFill && !shadowBox) {
		// Rounded backdrops already include the shadow on their foreground layer.
		if (!blurred || radius === 0)
			drawBorderRadius({
				element,
				ctx: context,
				computedStyle,
				rect: borderBox,
				borderRadius,
				inset: false,
			});
		const layers = getLinearLayers(computedStyle);
		const last = (layers?.length ?? 1) - 1;
		// Keep the raster tile and its overlay on the same pixel grid.
		const layerRect = layers && nativeGradient ? getFillRect() : rect;
		let finishBorderRadius = () => {};
		// Paint back to front. Only the bottom image clips the background color.
		for (let i = last; i >= 0; i--) {
			const layer = layers?.[i] ?? computedStyle;
			const clip = layers ? layer.backgroundClip : backgroundClip;
			finishBorderRadius = setBorderRadius({
				zoom: 1,
				ctx: context,
				rect,
				borderRadius,
				forceClipEvenWhenZero: false,
				computedStyle,
				backgroundClip: clip,
			});
			// Chromium rasterizes a filled arc differently from a rectangular
			// fill through an antialiased clip. A fully contained solid circle
			// needs only the arc, with no second coverage mask.
			if (circle) {
				const previous = context.fillStyle;
				context.fillStyle = backgroundColor;
				context.beginPath();
				context.arc(circle.cx, circle.cy, circle.radius, 0, 2 * Math.PI);
				context.fill();
				context.fillStyle = previous;
				continue;
			}

			// Paint a CSS-only fill after the outer shadow, or a gradient on
			// its own when a raster URL needs the normal image loader.
			if (
				(layers ||
					hasCssTransform ||
					computedStyle.boxShadow !== 'none' ||
					computedStyle.borderWidth !== '0px') &&
				!decorated &&
				!outlined &&
				(needsGradientRaster(layer.backgroundImage) ||
					(layers &&
						computedStyle.borderWidth === '0px' &&
						computedStyle.borderRadius === '0px' &&
						/^(radial|repeating-linear)-gradient\(/.test(
							layer.backgroundImage,
						))) &&
				(await drawRoundedFill({
					background: {
						index: i,
						count: last + 1,
						fill: layers
							? {
									...layers[i],
									backgroundColor:
										i === last ? backgroundColor : 'rgba(0, 0, 0, 0)',
								}
							: computedStyle,
					},
					slices,
					ctx: context,
					element,
					style: computedStyle,
					filtered,
					rect: getFillRect(),
					corners: borderRadius,
				}))
			) {
				if (i > 0) finishBorderRadius();
				continue;
			}

			const paintBackground = (paintRect: DOMRect) =>
				drawBackground({
					maskTransform:
						internalState.textPivotRoot === element &&
						scale === 1 &&
						totalMatrix.is2D &&
						(totalMatrix.b || totalMatrix.c)
							? totalMatrix
							: null,
					layer,
					blurred,
					hasCssTransform,
					snapGradientBox:
						hardCanvas && backgroundImage === 'none'
							? (box) =>
									snapCanvasBox(
										snapGradientBox(box),
										context.getTransform(),
										true,
									)
							: snapGradientBox,
					backgroundImage: layer.backgroundImage,
					context,
					// Resolve padding and content insets before snapping the fill.
					rect: paintRect,
					inlineFragments:
						computedStyle.borderRadius === '0px' && backgroundImage === 'none'
							? inlineFragments
							: null,
					backgroundColor:
						i === last && !(blurred && radius > 0)
							? backgroundColor
							: 'transparent',
					backgroundClip: clip,
					element,
					logLevel,
					internalState,
					computedStyle,
					offsetLeft: parentRect.left,
					offsetTop: parentRect.top,
					scale,
				});
			if (
				slices &&
				layers &&
				clip !== 'text' &&
				computedStyle.writingMode === 'horizontal-tb' &&
				(element.currentCSSZoom ?? 1) === 1 &&
				slices.every(
					(line) => line.height === slices[0].height && line.width > 0,
				)
			) {
				// Inline backgrounds continue across line breaks unless each
				// fragment has its own cloned decoration.
				const clone =
					computedStyle.getPropertyValue('box-decoration-break') === 'clone';
				const width = slices.reduce((sum, line) => sum + line.width, 0);
				const rtl = inlineDirection(element, computedStyle) === 'rtl';
				let offset = 0;
				for (const line of slices) {
					const x = rtl ? width - offset - line.width : offset;
					context.save();
					try {
						const path = new Path2D();
						path.rect(line.x, line.y, line.width, line.height);
						context.clip(path);
						await paintBackground(
							clone
								? line
								: new DOMRect(line.x - x, line.y, width, line.height),
						);
					} finally {
						context.restore();
					}

					offset += line.width;
				}
			} else {
				const snappedBox = await paintBackground(fillRect ?? layerRect);
				if (!layers && snappedBox) overflowRect = snappedBox;
			}

			if (i > 0) finishBorderRadius();
		}

		if (
			(!blurred || radius === 0) &&
			computedStyle.boxShadow.includes('inset')
		) {
			finishBorderRadius();

			drawBorderRadius({
				element,
				ctx: context,
				computedStyle,
				rect: borderBox,
				borderRadius,
				inset: true,
			});

			finishBorderRadius = setBorderRadius({
				zoom: 1,
				ctx: context,
				rect,
				borderRadius,
				forceClipEvenWhenZero: false,
				computedStyle,
				backgroundClip,
			});
		}

		// Round in layout space before applying a translation, including
		// scale(1) at the start of a zoom. A precomposed layer can have
		// a local identity matrix while its parent projects the bitmap.
		const snapCanvasFill =
			hasCssTransform &&
			element instanceof HTMLCanvasElement &&
			!internalState.layoutRoot &&
			scale === 1 &&
			isTranslation(totalMatrix) &&
			computedStyle.objectFit === 'fill' &&
			computedStyle.objectPosition === '50% 50%' &&
			isTranslation(context.getTransform());
		await draw({
			// Images and canvases apply their own layout rounding in calculateObjectFit.
			dimensions:
				element instanceof HTMLCanvasElement ||
				element instanceof HTMLImageElement
					? layoutRect
					: rect,
			computedStyle,
			contextToDraw: context,
			backdrop: null,
			snapLayoutBox:
				!hasCssTransform || snapCanvasFill ? snapGradientBox : null,
		});

		finishBorderRadius();

		if (!blurred || radius === 0)
			drawBorder({
				element,
				ctx: context,
				rect: borderBox,
				borderRadius,
				computedStyle,
			});
	} else if (element instanceof SVGSVGElement) {
		// A hidden root suppresses its own box paint, but <use> can resolve
		// visibility differently in each instance. Let the SVG paint its contents.
		const finishRadius = setBorderRadius({
			zoom: 1,
			ctx: context,
			rect,
			borderRadius,
			forceClipEvenWhenZero: false,
			computedStyle,
			backgroundClip,
		});
		await draw({
			dimensions: rect,
			computedStyle,
			contextToDraw: context,
			backdrop: null,
			snapLayoutBox: hasCssTransform ? null : snapGradientBox,
		});
		finishRadius();
	}

	const drawBoxOutline =
		!hidden && !paintedRoundedFill && !shadowBox && outlined;
	let paintedInset = false;
	if (decorated && element instanceof HTMLDivElement) {
		paintedInset =
			(await drawGeneratedBoxes({
				paintInsetOutline:
					drawBoxOutline && parseOutlineOffset(computedStyle.outlineOffset) < 0,
				generatedOpacity: internalState.generatedOpacity,
				projectedFill: internalState.projectedFill,
				parentRect,
				hostMatrix: internalState.generatedHostMatrix ?? totalMatrix,
				element,
				context,
				style: computedStyle,
				rect,
				layoutRect,
				scale,
			})) === true;
	}

	// Negative offsets can cover glyphs. Paint after the children in this element's coordinate space.
	const outlineTransform =
		drawBoxOutline && outlineLines ? context.getTransform() : null;
	if (drawBoxOutline && !outlineLines) {
		const outline = () =>
			drawOutline({ctx: context, rect, borderRadius, computedStyle});
		if (!paintedInset) outline();
		else {
			// The replica ends at the border box. Paint only the portion of
			// a partially inset outline that extends outside that box.
			const width = parseOutlineWidth(computedStyle.outlineWidth);
			if (width + parseOutlineOffset(computedStyle.outlineOffset) > 0) {
				const exterior = new Path2D();
				exterior.rect(
					rect.left - width,
					rect.top - width,
					rect.width + 2 * width,
					rect.height + 2 * width,
				);
				exterior.rect(rect.left, rect.top, rect.width, rect.height);
				context.save();
				try {
					context.clip(exterior, 'evenodd');
					outline();
				} finally {
					context.restore();
				}
			}
		}
	}

	restoreBoxClip?.();

	if (matchCanvas) {
		overflowRect = snapCanvasBox(
			overflowRect,
			context.getTransform(),
			hardCanvas,
		);
	}

	const applyOverflow = () =>
		setOverflow({
			fillClips: internalState.fillClips,
			overflowClips: internalState.overflowClips,
			ctx: context,
			rect: overflowRect,
			borderRadius,
			element,
			computedStyle,
		});

	// SVG text already carries overflow: clip and its margin. Applying a
	// second canvas clip darkens antialiased corners. Preserve the existing
	// hidden clip for text and defer other clips until child traversal.
	const hiddenClip =
		computedStyle.overflow === 'hidden' ? applyOverflow() : null;
	// A hidden box may still contain explicitly visible descendants.
	if (drawContent) {
		await drawContent({
			dimensions: rect,
			computedStyle,
			contextToDraw: context,
			backdrop: null,
			snapLayoutBox: hasCssTransform ? null : snapGradientBox,
		});
	}

	const finishOverflow = hiddenClip ?? applyOverflow();
	finishTransform();

	return {
		cleanupAfterChildren: () => {
			// overflow: hidden saves the canvas state after the filter is set.
			// Restore it first so it does not reapply the filter after it is reset.
			finishOverflow();
			if (outlineTransform && outlineLines) {
				context.setTransform(outlineTransform);
				// A fixed descendant can escape an ancestor clip. Restore that
				// clip for the outline alone after painting the children.
				const restore = clipBox(context, element, internalState);
				try {
					drawInlineOutline(context, outlineLines, computedStyle, rect);
				} finally {
					restore?.();
				}
			}

			finishFilter();
			finishClipPath();
			// Both clips save the canvas state while this element's transform is
			// set, so restoring them brings it back. Reset it again, because masks
			// and clip paths are drawn onto the finished layer in canvas pixels.
			finishTransform();
		},
	};
};
