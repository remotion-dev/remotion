import type {BorderRadiusCorners} from './border-radius';
import {drawRoundedRectPath} from './draw-rounded';

export const parseOutlineWidth = (value: string): number => {
	return parseFloat(value) || 0;
};

export const parseOutlineOffset = (value: string): number => {
	return parseFloat(value) || 0;
};

const getLineDashPattern = (style: string, width: number): number[] => {
	if (style === 'dashed') {
		return [width * 2, width];
	}

	if (style === 'dotted') {
		return [width, width];
	}

	return [];
};

export const drawOutline = ({
	ctx,
	rect,
	borderRadius,
	computedStyle,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	computedStyle: CSSStyleDeclaration;
}) => {
	const outlineWidth = parseOutlineWidth(computedStyle.outlineWidth);
	const {outlineStyle} = computedStyle;
	const outlineColor = computedStyle.outlineColor || 'black';
	const outlineOffset = parseOutlineOffset(computedStyle.outlineOffset);

	// Check if we have a visible outline
	if (
		outlineWidth <= 0 ||
		outlineStyle === 'none' ||
		outlineStyle === 'hidden'
	) {
		return;
	}

	// Save original canvas state
	const originalStrokeStyle = ctx.strokeStyle;
	const originalLineWidth = ctx.lineWidth;
	const originalLineDash = ctx.getLineDash();

	ctx.strokeStyle = outlineColor;
	ctx.lineWidth = outlineWidth;
	ctx.setLineDash(getLineDashPattern(outlineStyle, outlineWidth));

	// Calculate outline position
	// Outline is drawn outside the border edge, offset by outlineOffset
	const halfWidth = outlineWidth / 2;
	const offset = outlineOffset + halfWidth;

	const outlineX = rect.left - offset;
	const outlineY = rect.top - offset;
	const outlineW = rect.width + offset * 2;
	const outlineH = rect.height + offset * 2;

	// Adjust border radius for the outline offset
	// When outline-offset is positive, we need to expand the radius
	// When outline-offset is negative, we need to shrink the radius
	const adjustedBorderRadius = {
		topLeft: {
			horizontal:
				borderRadius.topLeft.horizontal === 0
					? 0
					: Math.max(0, borderRadius.topLeft.horizontal + offset),
			vertical:
				borderRadius.topLeft.vertical === 0
					? 0
					: Math.max(0, borderRadius.topLeft.vertical + offset),
		},
		topRight: {
			horizontal:
				borderRadius.topRight.horizontal === 0
					? 0
					: Math.max(0, borderRadius.topRight.horizontal + offset),
			vertical:
				borderRadius.topRight.vertical === 0
					? 0
					: Math.max(0, borderRadius.topRight.vertical + offset),
		},
		bottomRight: {
			horizontal:
				borderRadius.bottomRight.horizontal === 0
					? 0
					: Math.max(0, borderRadius.bottomRight.horizontal + offset),
			vertical:
				borderRadius.bottomRight.vertical === 0
					? 0
					: Math.max(0, borderRadius.bottomRight.vertical + offset),
		},
		bottomLeft: {
			horizontal:
				borderRadius.bottomLeft.horizontal === 0
					? 0
					: Math.max(0, borderRadius.bottomLeft.horizontal + offset),
			vertical:
				borderRadius.bottomLeft.vertical === 0
					? 0
					: Math.max(0, borderRadius.bottomLeft.vertical + offset),
		},
	};

	drawRoundedRectPath({
		ctx,
		x: outlineX,
		y: outlineY,
		width: outlineW,
		height: outlineH,
		startOffset: null,
		borderRadius: adjustedBorderRadius,
	});
	ctx.stroke();

	// Restore original canvas state
	ctx.strokeStyle = originalStrokeStyle;
	ctx.lineWidth = originalLineWidth;
	ctx.setLineDash(originalLineDash);
};

export const drawInlineOutline = (
	ctx: OffscreenCanvasRenderingContext2D,
	lines: DOMRect[],
	style: CSSStyleDeclaration,
	bounds: DOMRect,
) => {
	const outlineWidth = parseOutlineWidth(style.outlineWidth);
	const offset = parseOutlineOffset(style.outlineOffset);
	const outset = outlineWidth + offset;
	// Fill the union once so translucent outlines don't darken where lines meet.
	// Clip interiors separately because overlapping holes would cancel under evenodd.
	const path = new Path2D();
	// Clamping can reduce a negative inset on either axis. Reserve the
	// full stroke plus any positive offset and one pixel for snapping.
	const pad = outlineWidth + Math.max(0, offset) + 1;
	const exclude = (x: number, y: number, width: number, height: number) => {
		if (width <= 0 || height <= 0) return;
		const outside = new Path2D();
		outside.rect(
			bounds.left - pad,
			bounds.top - pad,
			bounds.width + 2 * pad,
			bounds.height + 2 * pad,
		);
		outside.rect(x, y, width, height);
		ctx.clip(outside, 'evenodd');
	};

	ctx.save();
	try {
		let previous: DOMRect | null = null;
		for (const line of lines) {
			// Clamp each inset at the center of its axis. Even a collapsed
			// interior has a visible border around it.
			const dx = Math.max(offset, -Math.floor(line.width / 2));
			const dy = Math.max(offset, -Math.floor(line.height / 2));
			const outerX = dx + outlineWidth;
			const outerY = dy + outlineWidth;
			path.rect(
				line.x - outerX,
				line.y - outerY,
				line.width + 2 * outerX,
				line.height + 2 * outerY,
			);
			exclude(
				line.x - dx,
				line.y - dy,
				line.width + 2 * dx,
				line.height + 2 * dy,
			);
			// Remove the seam between adjoining lines over their shared width.
			if (previous && line.top - previous.bottom <= 2 * outset) {
				const start = Math.max(line.left, previous.left) - offset;
				const end = Math.min(line.right, previous.right) + offset;
				exclude(
					start,
					previous.bottom + offset,
					end - start,
					line.top - previous.bottom - 2 * offset,
				);
			}

			previous = line;
		}

		ctx.fillStyle = style.outlineColor;
		ctx.fill(path);
	} finally {
		ctx.restore();
	}
};
