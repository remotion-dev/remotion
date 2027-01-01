import type {LogLevel} from 'remotion';
import type {compose} from '../compose';
import type {InternalState} from '../internal-state';
import {scalePixelLengths} from './background-image-rect';
import {parseBorderRadius, setBorderRadius} from './border-radius';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {getInsetRect, parseClipPath, setClipPath} from './clip-path';
import {drawBackground} from './draw-background';
import {drawBorder} from './draw-border';
import {drawBorderRadius} from './draw-box-shadow';
import {drawCollapsedBorder, getCollapsedBorder} from './draw-collapsed-border';
import {drawInlineOutline, drawOutline} from './draw-outline';
import type {DrawFn} from './drawn-fn';
import {setFilter} from './filter';
import type {BackdropFilter} from './filter-list';
import {hasHardImageEdges} from './has-hard-image-edges';
import {getLinearLayers} from './linear-layers';
import {
	applyOverflow,
	clipBox,
	getOverflowRect,
	prepareOverflow,
} from './overflow';
import {paintBackdrop} from './paint-backdrop';
import {drawRoundedFill, needsCssGradient} from './rounded-fill';
import {isTranslation, setTransform} from './transform';

export {prepareShadowBox} from './paint-shadow-box';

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

export type ElementPaint = {
	applied: InternalState['layerEffects'];
	clipPath: string;
	backdropFilter: BackdropFilter | null;
	chromiumBackdrop: boolean;
	encloseCanvas: Set<HTMLCanvasElement> | null;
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
	drawContent: ((args: Parameters<DrawFn>[0]) => Promise<boolean>) | null;
	parentRect: DOMRect;
	logLevel: LogLevel;
	element: HTMLElement | SVGElement;
	internalState: InternalState;
	scale: number;
	hidden: boolean;
	waitForPageResponsiveness: Parameters<
		typeof compose
	>[0]['waitForPageResponsiveness'];
};

export const drawElement = async (options: ElementPaint) => {
	const {
		applied,
		clipPath,
		backdropFilter: filter,
		encloseCanvas,
		inlineFragments,
		shadowBox,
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
		hidden,
	} = options;
	let {rect} = options;
	const command = internalState.displayList?.boxes.get(element);
	if (shadowBox) {
		if (!hidden) {
			const restore = clipBox(element, internalState);
			try {
				shadowBox();
			} finally {
				restore?.();
			}
		}

		if (!element.hasChildNodes()) return {cleanupAfterChildren: null};
	}

	if (
		scale > 1 &&
		internalState.backdropForeground?.element === element &&
		totalMatrix.isIdentity &&
		!hasCssTransform
	)
		rect = snapGradientBox(rect);
	const layoutRect = rect;
	rect = getOverflowRect({
		rect,
		computedStyle,
		hasCssTransform,
		scale,
		encloseCanvas,
		snapGradientBox,
	});

	const backdrop =
		filter && !hidden ? await paintBackdrop(options, rect, filter) : null;
	if (backdrop?.type === 'capture')
		return {cleanupAfterChildren: null, backdrop: backdrop.backdrop};
	const borderBox = backdrop?.borderBox ?? rect;
	const blurred =
		backdrop?.blurred ??
		(internalState.backdropForeground?.element === element &&
			internalState.backdropForeground.tinted);
	const roundedBackdrop =
		blurred &&
		(backdrop?.rounded ?? parseFloat(computedStyle.borderRadius) > 0);
	const zoom = element.currentCSSZoom ?? 1;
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
	let fillRect: DOMRect | null = null;
	let circle: Extract<
		ReturnType<typeof parseClipPath>,
		{type: 'circle'}
	> | null = null;
	if (
		(clipPath.startsWith('inset(') || clipPath.startsWith('circle(')) &&
		!clipPath.includes('round') &&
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
		const shape = parseClipPath(clipPath, rect);
		if (
			shape.type === 'circle' &&
			// drawBackground composites translucent 3D planes from a premultiplied pixel.
			!(backgroundColor.startsWith('rgba(') && command?.transform.context3d) &&
			!shadowBox &&
			!hidden &&
			!blurred &&
			totalMatrix.is2D &&
			totalMatrix.a === 1 &&
			totalMatrix.d === 1 &&
			totalMatrix.b === 0 &&
			totalMatrix.c === 0 &&
			!filter &&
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
		clipPath: fillRect || circle ? 'none' : clipPath,
		element,
		rect: layoutRect,
	});

	// CSS retains the authored filter for inheritance. A grouped filter
	// consumes the completed source and must not affect its individual paints.
	const paintFilter = applied?.filter ? null : command?.effects.filter;
	const finishFilter = setFilter({
		ctx: context,
		filter: paintFilter?.value ?? 'none',
		scale,
	});

	const restoreBoxClip = shadowBox ? null : clipBox(element, internalState);
	const outlined = computedStyle.outlineStyle !== 'none';
	// Keep the CSS gradient stack together in the box's own coordinates.
	const nativeGradient = needsCssGradient(computedStyle);
	const needsInlinePath = outlined
		? computedStyle.outlineStyle === 'solid' &&
			computedStyle.borderRadius === '0px' &&
			computedStyle.backgroundImage === 'none' &&
			computedStyle.writingMode === 'horizontal-tb'
		: computedStyle.borderRadius !== '0px' ||
			computedStyle.boxShadow !== 'none' ||
			computedStyle.backgroundImage !== 'none';
	const lines =
		inlineFragments && inlineFragments.length > 1 && needsInlinePath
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
	// A collapsed cell's measured box ends halfway through each shared border.
	const collapsedCell =
		element instanceof HTMLTableCellElement &&
		computedStyle.borderCollapse === 'collapse' &&
		computedStyle.borderWidth !== '0px';
	const collapsed =
		collapsedCell && !hidden && !shadowBox
			? getCollapsedBorder({
					cell: element,
					style: computedStyle,
					rect: borderBox,
					cache: internalState.uniformCellBorders,
					snap: snapGradientBox,
				})
			: null;
	const paintedRoundedFill =
		(!collapsedCell || collapsed !== null) &&
		!outlineLines &&
		!shadowBox &&
		!hidden &&
		(nativeGradient ||
			slices ||
			outlined ||
			computedStyle.borderRadius !== '0px') &&
		// Only replace the box paint if its contents have a separate pass.
		(!element.hasChildNodes() || drawContent !== null) &&
		(await drawRoundedFill({
			decoration: {
				slices,
				corners: borderRadius,
				hasFilter: Boolean(paintFilter),
				clipPath,
			},
			backgroundColor,
			ctx: context,
			element,
			style: computedStyle,
			rasterImageLoaderState: internalState.rasterImageLoaderState,
			// Snap the outline and fill together without shifting the glyphs.
			rect:
				collapsed?.box ??
				((!hasCssTransform || totalMatrix.isIdentity) &&
				(scale === 1 ||
					(!nativeGradient && computedStyle.borderRadius !== '0px')) &&
				![rect.left, rect.top, rect.width, rect.height].every(Number.isInteger)
					? snapGradientBox(rect)
					: rect),
		}));
	let overflowRect = rect;
	// A software canvas and its backing share the same pixel centers.
	// Accelerated canvases supply their own fractional edge coverage.
	const hardCanvas = encloseCanvas !== null && hasHardImageEdges();
	if (!hidden && !paintedRoundedFill && !shadowBox) {
		// Rounded backdrops already include the shadow on their foreground layer.
		if (!roundedBackdrop)
			drawBorderRadius({
				element,
				ctx: context,
				computedStyle,
				rect: borderBox,
				borderRadius,
				inset: false,
			});
		const layers = getLinearLayers(computedStyle);
		const cssBackground = nativeGradient && !layers && !slices;
		const last = (layers?.length ?? 1) - 1;
		let finishBorderRadius = () => {};
		// Paint back to front. Only the bottom image clips the background color.
		for (let i = last; i >= 0; i--) {
			const layer = layers?.[i] ?? computedStyle;
			// Each CSS layer has its own clip. Applying the top layer's inset
			// to the whole stack would clip the photo underneath it too.
			const clip = layers
				? layer.backgroundClip
				: cssBackground && !computedStyle.backgroundClip.includes('text')
					? 'border-box'
					: backgroundClip;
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

			// Paint a fragmented text fill with its glyphs. If the formatting
			// context needs separate compositing, fall back to the mask pass.
			if (
				clip === 'text' &&
				!layers &&
				drawContent &&
				(await drawContent({
					dimensions: rect,
					computedStyle,
					contextToDraw: context,
					backdrop: null,
					snapLayoutBox: hasCssTransform ? null : snapGradientBox,
				}))
			)
				continue;
			const snappedBox = await drawBackground({
				cssBackground,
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
				rect: fillRect ?? rect,
				inlineFragments:
					computedStyle.borderRadius === '0px' && backgroundImage === 'none'
						? inlineFragments
						: null,
				backgroundColor:
					i === last && !roundedBackdrop ? backgroundColor : 'transparent',
				backgroundClip: clip,
				element,
				logLevel,
				internalState,
				computedStyle,
				offsetLeft: parentRect.left,
				offsetTop: parentRect.top,
				scale,
			});
			if (!layers && snappedBox) overflowRect = snappedBox;
			if (i > 0) finishBorderRadius();
		}

		if (!roundedBackdrop && computedStyle.boxShadow.includes('inset')) {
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

		if (!roundedBackdrop) {
			if (collapsed) drawCollapsedBorder({ctx: context, ...collapsed});
			else
				drawBorder({
					element,
					ctx: context,
					rect: borderBox,
					borderRadius,
					computedStyle,
				});
		}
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
	// Negative offsets can cover glyphs. Paint after the children in this element's coordinate space.
	const outlineTransform =
		drawBoxOutline && outlineLines ? context.getTransform() : null;
	if (drawBoxOutline && !outlineLines)
		drawOutline({ctx: context, rect, borderRadius, computedStyle});

	restoreBoxClip?.();

	const overflowClip = command?.overflow;
	const overflowBox = {
		ctx: context,
		rect: overflowRect,
		borderRadius,
		element,
		computedStyle,
	};
	if (overflowClip) {
		prepareOverflow({
			clip: overflowClip,
			...overflowBox,
			canvasClip: encloseCanvas
				? {
						elements: encloseCanvas,
						rect: snapCanvasBox(
							overflowRect,
							context.getTransform(),
							hardCanvas,
						),
					}
				: null,
			fillClips: internalState.fillClips,
			overflowClips: internalState.overflowClips,
		});
	}

	// SVG text already carries overflow: clip and its margin. Applying a
	// second canvas clip darkens antialiased corners. Preserve the existing
	// hidden clip for text and defer other clips until child traversal.
	if (drawContent) {
		using _clip =
			computedStyle.overflow === 'hidden'
				? {[Symbol.dispose]: applyOverflow(overflowBox)}
				: null;
		await drawContent({
			dimensions: rect,
			computedStyle,
			contextToDraw: context,
			backdrop: null,
			snapLayoutBox: hasCssTransform ? null : snapGradientBox,
		});
	}

	finishTransform();

	return {
		cleanupAfterChildren: () => {
			if (outlineTransform && outlineLines) {
				context.setTransform(outlineTransform);
				// A fixed descendant can escape an ancestor clip. Restore that
				// clip for the outline alone after painting the children.
				const restore = clipBox(element, internalState);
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
