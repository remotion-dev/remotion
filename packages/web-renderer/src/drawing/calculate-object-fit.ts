import {parsePosition, resolvePosition} from './background-image-rect';

export type ObjectFit = 'fill' | 'contain' | 'cover' | 'none' | 'scale-down';

export type ObjectFitResult = {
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

type ObjectFitParams = {
	containerSize: {width: number; height: number; left: number; top: number};
	intrinsicSize: {width: number; height: number};
};

export const calculateObjectFit = ({
	objectFit,
	objectPosition,
	snapToPixels = false,
	containerSize,
	intrinsicSize,
}: {
	objectFit: ObjectFit;
	objectPosition: string;
	snapToPixels?: boolean;
} & ObjectFitParams): ObjectFitResult => {
	let {width, height} = intrinsicSize;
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
	let left = resolvePosition({
		containerSize: containerSize.width,
		imageSize: width,
		value: position.x,
	});
	let top = resolvePosition({
		containerSize: containerSize.height,
		imageSize: height,
		value: position.y,
	});
	let {left: x, top: y, width: boxWidth, height: boxHeight} = containerSize;
	if (snapToPixels) {
		// Chromium snaps the fitted canvas edges in layout coordinates before
		// clipping. Rounding the cropped source instead changes its sampling scale.
		const startX = Math.round(x + left);
		const startY = Math.round(y + top);
		width = Math.round(x + left + width) - startX;
		height = Math.round(y + top + height) - startY;
		boxWidth = Math.round(x + boxWidth) - Math.round(x);
		boxHeight = Math.round(y + boxHeight) - Math.round(y);
		x = Math.round(x);
		y = Math.round(y);
		left = startX - x;
		top = startY - y;
	}

	const clippedLeft = Math.max(0, left);
	const clippedTop = Math.max(0, top);
	const clippedRight = Math.min(boxWidth, left + width);
	const clippedBottom = Math.min(boxHeight, top + height);
	const destWidth = Math.max(0, clippedRight - clippedLeft);
	const destHeight = Math.max(0, clippedBottom - clippedTop);

	return {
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
