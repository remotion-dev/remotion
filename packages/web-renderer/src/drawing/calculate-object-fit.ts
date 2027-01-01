import {parsePosition, resolvePosition} from './background-image-rect';

export type ObjectFit = 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';

export type ObjectFitResult = {
	pixelAligned: boolean;
	// The bitmap before clipping, to preserve its sampling grid.
	bitmap: {x: number; y: number; width: number; height: number};
	// Source rectangle (which part of the image to draw)
	sourceX: number;
	sourceY: number;
	sourceWidth: number;
	sourceHeight: number;
	// Destination rectangle (where to draw on canvas)
	destX: number;
	destY: number;
	destWidth: number;
	destHeight: number;
};

export const getIntrinsicSize = (
	drawable: HTMLCanvasElement | HTMLImageElement,
) =>
	drawable instanceof HTMLImageElement
		? {width: drawable.naturalWidth, height: drawable.naturalHeight}
		: {width: drawable.width, height: drawable.height};

export const isSvgImage = (drawable: HTMLImageElement | HTMLCanvasElement) =>
	drawable instanceof HTMLImageElement &&
	(/^data:image\/svg\+xml[\t\n\f\r ]*[;,]/i.test(drawable.currentSrc) ||
		(drawable.currentSrc !== '' &&
			new URL(drawable.currentSrc).pathname.toLowerCase().endsWith('.svg')));

type ObjectFitParams = {
	zoom: number;
	contentOffset: {left: number; top: number} | null;
	containerSize: {width: number; height: number; left: number; top: number};
	intrinsicSize: {width: number; height: number};
};

// Percentages depend on the remaining space. Resolve fixed lengths and
// mixed calc() expressions in CSS pixels before snapping layout coordinates.
const resolveObjectPosition = ({
	zoom,
	containerSize,
	imageSize,
	value,
}: {
	zoom: number;
	containerSize: number;
	imageSize: number;
	value: string;
}) =>
	zoom *
	resolvePosition({
		containerSize: containerSize / zoom,
		imageSize: imageSize / zoom,
		value,
	});

export const calculateObjectFit = ({
	visibleOverflow,
	objectFit,
	quantizePosition,
	objectPosition,
	snapOrigin,
	containerSize,
	contentOffset,
	zoom,
	intrinsicSize,
}: {
	objectFit: ObjectFit;
	visibleOverflow: {x: boolean; y: boolean} | null;
	quantizePosition: boolean | null;
	objectPosition: string;
	snapOrigin: {left: number; top: number} | null;
} & ObjectFitParams): ObjectFitResult => {
	let width = intrinsicSize.width * zoom;
	let height = intrinsicSize.height * zoom;
	if (objectFit === 'fill') {
		width = containerSize.width;
		height = containerSize.height;
	} else if (objectFit !== 'none') {
		const widthScale = containerSize.width / width;
		const heightScale = containerSize.height / height;
		const scale =
			objectFit === 'cover'
				? Math.max(widthScale, heightScale)
				: Math.min(
						widthScale,
						heightScale,
						objectFit === 'scale-down' ? 1 : Infinity,
					);
		width = scale === widthScale ? containerSize.width : width * scale;
		height = scale === heightScale ? containerSize.height : height * scale;
	}

	const position = parsePosition(objectPosition);
	let left = resolveObjectPosition({
		zoom,
		containerSize: containerSize.width,
		imageSize: width,
		value: position.x,
	});
	let top = resolveObjectPosition({
		zoom,
		containerSize: containerSize.height,
		imageSize: height,
		value: position.y,
	});
	// Blink stores image offsets in 1/64 CSS pixel layout units before
	// rounding the fitted rectangle to device pixels.
	if (quantizePosition) {
		left = Math.trunc(left * 64) / 64;
		top = Math.trunc(top * 64) / 64;
	}

	let {left: x, top: y, width: boxWidth, height: boxHeight} = containerSize;
	// Native paint can reuse the original canvas when neither the content
	// box nor its unclipped fitted image needs subpixel snapping.
	const pixelAligned = [
		x,
		y,
		boxWidth,
		boxHeight,
		left,
		top,
		width,
		height,
	].every(Number.isInteger);
	if (snapOrigin) {
		// Chromium snaps the fitted canvas edges in layout coordinates before
		// clipping. Rounding the cropped source instead changes its sampling scale.
		// The layer origin can be fractional at non-integer render scales.
		// Snap in layout space and apply only the resulting delta to the local box.
		// The DOM rectangle starts at the border edge. Apply the same
		// content inset in layout and layer coordinates before snapping.
		const layoutX = snapOrigin.left + (contentOffset?.left ?? 0);
		const layoutY = snapOrigin.top + (contentOffset?.top ?? 0);
		const startX = Math.round(layoutX + left);
		const startY = Math.round(layoutY + top);
		width = Math.round(layoutX + left + width) - startX;
		height = Math.round(layoutY + top + height) - startY;
		const boxX = Math.round(layoutX);
		const boxY = Math.round(layoutY);
		boxWidth = Math.round(layoutX + boxWidth) - boxX;
		boxHeight = Math.round(layoutY + boxHeight) - boxY;
		x += boxX - layoutX;
		y += boxY - layoutY;
		left = startX - boxX;
		top = startY - boxY;
	}

	const clippedLeft = visibleOverflow?.x ? left : Math.max(0, left);
	const clippedTop = visibleOverflow?.y ? top : Math.max(0, top);
	const clippedRight = visibleOverflow?.x
		? left + width
		: Math.min(boxWidth, left + width);
	const clippedBottom = visibleOverflow?.y
		? top + height
		: Math.min(boxHeight, top + height);
	const destWidth = Math.max(0, clippedRight - clippedLeft);
	const destHeight = Math.max(0, clippedBottom - clippedTop);

	return {
		pixelAligned,
		bitmap: {x: x + left, y: y + top, width, height},
		sourceX:
			width === 0 ? 0 : ((clippedLeft - left) * intrinsicSize.width) / width,
		sourceY:
			height === 0 ? 0 : ((clippedTop - top) * intrinsicSize.height) / height,
		// Keep exact intrinsic extents when the corresponding destination edges were not clipped.
		sourceWidth:
			width === 0 || (clippedLeft === left && clippedRight === left + width)
				? intrinsicSize.width
				: (destWidth * intrinsicSize.width) / width,
		sourceHeight:
			height === 0 || (clippedTop === top && clippedBottom === top + height)
				? intrinsicSize.height
				: (destHeight * intrinsicSize.height) / height,
		destX: x + clippedLeft,
		destY: y + clippedTop,
		destWidth,
		destHeight,
	};
};

/**
 * Parse an object-fit CSS value string into our ObjectFit type.
 * Returns 'fill' as the default if the value is not recognized.
 */
export const parseObjectFit = (value: string | null | undefined): ObjectFit => {
	if (!value) {
		return 'fill';
	}

	const normalized = value.trim().toLowerCase();

	switch (normalized) {
		case 'fill':
		case 'contain':
		case 'cover':
		case 'none':
		case 'scale-down':
			return normalized;
		default:
			return 'fill';
	}
};

// WebKit reports visible overflow even when it clips replaced content.
export const getVisibleOverflow = (
	style: CSSStyleDeclaration,
	userAgent: string,
) => {
	const x = style.overflowX === 'visible';
	const y = style.overflowY === 'visible';
	return (x || y) && /Chrome\/|Chromium\/|Firefox\//.test(userAgent)
		? {x, y}
		: null;
};
