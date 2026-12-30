import {compose} from '../compose';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import type {InternalState} from '../internal-state';
import {scalePixelLengths} from './background-image-rect';
import {getNarrowerRect} from './clamp-rect-to-parent-bounds';
import {
	drawBackdropFilter,
	drawTransformedBackdropColor,
} from './draw-backdrop-filter';
import type {ElementPaint} from './draw-element';
import type {BackdropFilter} from './filter-list';
import {getBoxBasedOnBackgroundClip} from './get-padding-box';
import {hasScrollableOverflow, parseOverflowClipMargin} from './overflow-clip';
import {canRoundBackdrop} from './round-backdrop';
import {isTranslation, isUniformScaleAndTranslation} from './transform';
import {transformDOMRect} from './transform-rect-with-matrix';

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
	const command = state.displayList?.boxes.get(element);
	const readers = command?.effects.readers;
	if (!command || !readers) return null;
	let bounds = getBiggestBoundingClientRect(
		command,
		{
			scope: 'subtree',
			includePaintOutsets: true,
			filterRoot: state.filterRoot,
		},
		'stacked-gradient',
	);
	for (let i = readers.start; i < readers.end; i++) {
		const reader = readers.nodes[i];
		// Overflow clips the output, but each filter needs its full input box.
		const box = reader.getBoundingClientRect();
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

// Resolve the sample and the foreground separately. The sample may
// be cropped or projected while the CSS border box stays in local space.
export const paintBackdrop = async (
	{
		applied,
		clipPath,
		chromiumBackdrop,
		getBackdropState,
		waitForPageResponsiveness,
		computedStyle,
		context,
		drawContent,
		totalMatrix,
		hasCssTransform,
		snapGradientBox,
		parentRect,
		logLevel,
		element,
		internalState,
		scale,
	}: ElementPaint,
	rect: DOMRect,
	filter: BackdropFilter,
) => {
	const command = internalState.displayList?.boxes.get(element);
	const {backdropInput} = internalState;
	const inheritedBackdrop =
		backdropInput?.owner === null ? backdropInput : null;
	const plane =
		chromiumBackdrop && backdropInput?.owner === element ? backdropInput : null;
	const inputPlane = plane ?? inheritedBackdrop;
	const zoom = element.currentCSSZoom ?? 1;
	const colorFilter = filter.type === 'color';
	const uniform = isUniformScaleAndTranslation(totalMatrix);
	const projectColor =
		colorFilter &&
		computedStyle.borderRadius === '0px' &&
		totalMatrix.is2D &&
		!uniform;
	const scaledBackdrop =
		chromiumBackdrop && !plane && uniform && totalMatrix.a !== 1;
	const backdropScale = scaledBackdrop ? scale * totalMatrix.a : scale;
	const paintScale = backdropScale * zoom;
	const rawRadius = parseFloat(computedStyle.borderRadius) * paintScale;
	// CSS reduces overlapping uniform corners to half the shorter side.
	// Limit the painted radius before applying the compositor allocation cap.
	const deviceRadius = scaledBackdrop ? Math.round(rawRadius) : rawRadius;
	const radius =
		chromiumBackdrop && deviceRadius > 0
			? Math.min(
					deviceRadius,
					(Math.min(rect.width, rect.height) * backdropScale) / 2,
				)
			: deviceRadius;

	const eligible =
		context.filter === 'none' &&
		(command?.effects.opacity === 1 || plane) &&
		clipPath === 'none' &&
		(computedStyle.borderRadius === '0px' ||
			(chromiumBackdrop &&
				(applied || !command?.effects.maskImage) &&
				canRoundBackdrop(computedStyle, radius))) &&
		(!command?.effects.filter || plane?.underlay) &&
		(applied || !command?.effects.blendMode) &&
		(projectColor || scaledBackdrop || isTranslation(totalMatrix)) &&
		context.globalAlpha === 1 &&
		context.globalCompositeOperation === 'source-over';
	if (!eligible) return null;
	// A separate underlay must match the foreground's snapped layout
	// edges even when a CSS pixel spans several output pixels.
	const projectedPanel =
		plane && !radius && (scale === 1 || plane.underlay)
			? snapGradientBox(rect)
			: null;
	// A local pass already keeps the filtered backdrop on its own surface.
	const nested =
		chromiumBackdrop && !plane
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
			(internalState.backdropForeground &&
				colorFilter &&
				totalMatrix.isIdentity)) &&
		(internalState.backdropForeground ||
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
	const {backdropForeground} = internalState;
	const root = backdropForeground?.element;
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

	if (root && root.contains(element) && !colorFilter) {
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
			const clip = backdropForeground.snapClip(
				new DOMRect(
					edge.left - margin,
					edge.top - margin,
					edge.width + 2 * margin,
					edge.height + 2 * margin,
				),
			);

			// The scaled panel already includes the scale about the parent origin.
			let matrix = scaledBackdrop
				? new DOMMatrix().translate(totalMatrix.e, totalMatrix.f)
				: totalMatrix;
			// The backdrop root's clip is in viewport coordinates. A local
			// surface carries its transform on the input plane.
			for (let layer = inputPlane; layer; layer = layer.outer)
				matrix = layer.projection.multiply(matrix);
			if (!clipX || !clipY) {
				const viewport = transformDOMRect({
					rect: new DOMRect(
						panel.x + parentRect.x,
						panel.y + parentRect.y,
						panel.width,
						panel.height,
					),
					matrix,
				});
				if (!clipX) {
					clip.x = viewport.x;
					clip.width = viewport.width;
				} else {
					clip.y = viewport.y;
					clip.height = viewport.height;
				}
			}

			const local = transformDOMRect({rect: clip, matrix: matrix.inverse()});
			local.x -= parentRect.x;
			local.y -= parentRect.y;
			const intersection = getNarrowerRect({
				firstRect: panel,
				secondRect: local,
			});
			if (intersection.width > 0 && intersection.height > 0)
				sample = intersection;
		}
	}

	const translated = !plane && !scaledBackdrop && !totalMatrix.isIdentity;
	const enlargedLayer =
		plane?.origin &&
		plane.matrix.is2D &&
		plane.target.scale > plane.source.scale;
	const deviceBox = (region: DOMRect) => {
		// Projected color uses the local box as a clip. Its sample is
		// aligned to whole pixels after the box is mapped to the screen.
		if (projectColor)
			return new DOMRect(
				region.x * scale,
				region.y * scale,
				region.width * scale,
				region.height * scale,
			);

		// Spatial filters use the nearest pixel on both the main and local
		// surfaces. A translated color underlay starts at the containing pixel.
		const snap =
			colorFilter &&
			(translated ||
				(plane?.underlay && !radius && isTranslation(plane.matrix)))
				? Math.floor
				: Math.round;
		// Resolve edges in viewport pixels before subtracting the layer origin
		// so a fractional cutout keeps half-pixel edges on the same grid.
		const toX = (x: number) =>
			snap((parentRect.x + x + totalMatrix.e) * scale - parentRect.x * scale);
		const toY = (y: number) =>
			snap((parentRect.y + y + totalMatrix.f) * scale - parentRect.y * scale);
		const deviceLeft = toX(region.left);
		const deviceTop = toY(region.top);
		return new DOMRect(
			deviceLeft,
			deviceTop,
			toX(region.right) - deviceLeft,
			toY(region.bottom) - deviceTop,
		);
	};

	const panelBox = deviceBox(panel);
	let input = sample === panel ? panelBox : deviceBox(sample);
	// The projected layer can include transparent padding outside the parent.
	// Mirror blur samples at the last visible pixel of the backdrop.
	if (plane?.origin && (radius === 0 || filter.type === 'spatial')) {
		input = getNarrowerRect({
			firstRect: input,
			secondRect: new DOMRect(
				-plane.origin.x,
				-plane.origin.y,
				plane.source.canvas.width,
				plane.source.canvas.height,
			),
		});
	}

	// Crop the blur input to the visible pixels. Keep the original rounded
	// box for the output so the frame edge doesn't become a new corner.
	if (
		chromiumBackdrop &&
		!projectColor &&
		(radius === 0 || filter.type === 'spatial') &&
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

	// Children still sample the panel's foreground if its backdrop is
	// entirely offscreen or the filter exceeds the surface limits.
	const capture = bounds && {type: 'capture' as const, backdrop: bounds};
	if (capture && (input.width <= 0 || input.height <= 0)) return capture;

	const underlay = inputPlane?.underlay;
	const target = underlay
		? new OffscreenCanvas(
				context.canvas.width,
				context.canvas.height,
			).getContext('2d')
		: context;
	if (!target) throw new Error('Could not get backdrop context');
	// CSS rounds border widths to whole pixels in a foreignObject.
	const borderWidth = parseFloat(computedStyle.borderWidth) * paintScale;
	const separateForeground =
		target !== context ||
		computedStyle.backgroundImage !== 'none' ||
		!Number.isInteger(borderWidth);
	const options: Parameters<typeof drawBackdropFilter>[0] = {
		plane: inputPlane,
		enlarged: Boolean((scaledBackdrop && totalMatrix.a > 1) || enlargedLayer),
		roundedBox: radius > 0 && input !== panelBox ? panelBox : null,
		colorState: chromiumBackdrop ? internalState : null,
		paintCaption: separateForeground
			? null
			: overflow && box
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
							draw: async (ctx) => {
								await drawContent({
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
								});
							},
						}
					: null,
		radius,
		tint:
			separateForeground || (bounds && !contained)
				? 'rgba(0, 0, 0, 0)'
				: computedStyle.backgroundColor,
		shadow:
			!separateForeground && radius > 0 && computedStyle.boxShadow !== 'none'
				? scalePixelLengths(computedStyle.boxShadow, paintScale)
				: null,
		border:
			!separateForeground && radius > 0 && computedStyle.borderWidth !== '0px'
				? `${borderWidth}px solid ${computedStyle.borderColor}`
				: null,
		context: target,
		ownerDocument: element.ownerDocument,
		filter,
		left: input.x,
		top: input.y,
		width: input.width,
		height: input.height,
		scale: backdropScale,
	};
	// The input owns this canvas even if filtering or painting a text run throws.
	if (underlay) underlay.context = target;
	const painted = projectColor
		? await drawTransformedBackdropColor(options, totalMatrix, parentRect)
		: await drawBackdropFilter(options);
	if (!painted) {
		if (underlay) {
			underlay.context = null;
			target.canvas.width = 0;
		}

		internalState.onBackdropBlurFailure?.();
		return capture;
	}

	if (capture)
		return contained && !separateForeground
			? {type: 'capture' as const, backdrop: 'painted' as const}
			: capture;
	return {
		type: 'painted' as const,
		borderBox: !projectColor && !scaledBackdrop && radius === 0 ? panel : rect,
		blurred: !separateForeground,
		rounded: radius > 0,
	};
};
