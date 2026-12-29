import type {BorderRadiusCorners} from './border-radius';
import {appendRoundedBox} from './border-radius';
import {drawRoundedRectPath} from './draw-rounded';

interface BorderSideProperties {
	width: number;
	color: string;
	style: string;
}

const parseBorderWidth = (value: string): number => {
	return parseFloat(value) || 0;
};

const getBorderSideProperties = (
	computedStyle: CSSStyleDeclaration,
): {
	top: BorderSideProperties;
	right: BorderSideProperties;
	bottom: BorderSideProperties;
	left: BorderSideProperties;
} => {
	// Parse individual border properties for each side
	// This handles both shorthand (border: "1px solid red") and longhand (border-top-width: "1px") properties

	return {
		top: {
			width: parseBorderWidth(computedStyle.borderTopWidth),
			color:
				computedStyle.borderTopColor || computedStyle.borderColor || 'black',
			style:
				computedStyle.borderTopStyle || computedStyle.borderStyle || 'solid',
		},
		right: {
			width: parseBorderWidth(computedStyle.borderRightWidth),
			color:
				computedStyle.borderRightColor || computedStyle.borderColor || 'black',
			style:
				computedStyle.borderRightStyle || computedStyle.borderStyle || 'solid',
		},
		bottom: {
			width: parseBorderWidth(computedStyle.borderBottomWidth),
			color:
				computedStyle.borderBottomColor || computedStyle.borderColor || 'black',
			style:
				computedStyle.borderBottomStyle || computedStyle.borderStyle || 'solid',
		},
		left: {
			width: parseBorderWidth(computedStyle.borderLeftWidth),
			color:
				computedStyle.borderLeftColor || computedStyle.borderColor || 'black',
			style:
				computedStyle.borderLeftStyle || computedStyle.borderStyle || 'solid',
		},
	};
};

// Quarter of an ellipse, using Ramanujan's circumference approximation.
const cornerLength = (a: number, b: number) =>
	(Math.PI / 4) * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));

const repeatCount = (length: number, width: number, dotted: boolean) =>
	Math.max(1, Math.round(length / (width * (dotted ? 2 : 3))));

const setSegmentPattern = (
	ctx: OffscreenCanvasRenderingContext2D,
	style: string,
	length: number,
) => {
	const dotted = style === 'dotted';
	ctx.lineCap = dotted && length > 0 ? 'round' : 'butt';
	if (length <= 0 || (!dotted && style !== 'dashed')) {
		ctx.setLineDash([]);
		return;
	}

	// A single dot must also fit between the ends of a short side.
	if (dotted) ctx.lineWidth = Math.min(ctx.lineWidth, length);

	// A separately painted side or corner starts and ends with half a gap.
	const step = length / repeatCount(length, ctx.lineWidth, dotted);
	const dash = dotted ? 0 : (step * 2) / 3;
	ctx.setLineDash([dash, step - dash]);
	ctx.lineDashOffset = -(step - dash) / 2;
};

const drawBorderSide = ({
	ctx,
	side,
	x,
	y,
	width,
	height,
	borderRadius,
	borderProperties,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	side: 'top' | 'right' | 'bottom' | 'left';
	x: number;
	y: number;
	width: number;
	height: number;
	borderRadius: BorderRadiusCorners;
	borderProperties: BorderSideProperties;
}) => {
	const {width: borderWidth, color, style} = borderProperties;

	if (borderWidth <= 0 || style === 'none' || style === 'hidden') {
		return;
	}

	ctx.beginPath();
	ctx.strokeStyle = color;
	ctx.lineWidth = borderWidth;
	let length: number;

	const halfWidth = borderWidth / 2;

	if (side === 'top') {
		// Start point (accounting for left border and top-left radius)
		const startX = x + borderRadius.topLeft.horizontal;
		const startY = y + halfWidth;

		// End point (accounting for top-right radius)
		const endX = x + width - borderRadius.topRight.horizontal;
		const endY = y + halfWidth;

		length = endX - startX;
		ctx.moveTo(startX, startY);
		ctx.lineTo(endX, endY);
	} else if (side === 'right') {
		// Start point (accounting for top border and top-right radius)
		const startX = x + width - halfWidth;
		const startY = y + borderRadius.topRight.vertical;

		// End point (accounting for bottom-right radius)
		const endX = x + width - halfWidth;
		const endY = y + height - borderRadius.bottomRight.vertical;

		length = endY - startY;
		ctx.moveTo(startX, startY);
		ctx.lineTo(endX, endY);
	} else if (side === 'bottom') {
		// Start point (accounting for bottom-left radius)
		const startX = x + borderRadius.bottomLeft.horizontal;
		const startY = y + height - halfWidth;

		// End point (accounting for right border and bottom-right radius)
		const endX = x + width - borderRadius.bottomRight.horizontal;
		const endY = y + height - halfWidth;

		length = endX - startX;
		ctx.moveTo(startX, startY);
		ctx.lineTo(endX, endY);
	} else {
		// Start point (accounting for top-left radius)
		const startX = x + halfWidth;
		const startY = y + borderRadius.topLeft.vertical;

		// End point (accounting for bottom border and bottom-left radius)
		const endX = x + halfWidth;
		const endY = y + height - borderRadius.bottomLeft.vertical;

		length = endY - startY;
		ctx.moveTo(startX, startY);
		ctx.lineTo(endX, endY);
	}

	setSegmentPattern(ctx, style, length);
	ctx.stroke();
};

const drawCorner = ({
	ctx,
	corner,
	x,
	y,
	width,
	height,
	borderRadius,
	topBorder,
	rightBorder,
	bottomBorder,
	leftBorder,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	corner: 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';
	x: number;
	y: number;
	width: number;
	height: number;
	borderRadius: BorderRadiusCorners;
	topBorder: BorderSideProperties;
	rightBorder: BorderSideProperties;
	bottomBorder: BorderSideProperties;
	leftBorder: BorderSideProperties;
}) => {
	const radius = borderRadius[corner];

	if (radius.horizontal <= 0 && radius.vertical <= 0) {
		return;
	}

	let border1: BorderSideProperties;
	let border2: BorderSideProperties;
	let centerX: number;
	let centerY: number;
	let startAngle: number;
	let endAngle: number;

	if (corner === 'topLeft') {
		border1 = leftBorder;
		border2 = topBorder;
		centerX = x + radius.horizontal;
		centerY = y + radius.vertical;
		startAngle = Math.PI;
		endAngle = (Math.PI * 3) / 2;
	} else if (corner === 'topRight') {
		border1 = topBorder;
		border2 = rightBorder;
		centerX = x + width - radius.horizontal;
		centerY = y + radius.vertical;
		startAngle = -Math.PI / 2;
		endAngle = 0;
	} else if (corner === 'bottomRight') {
		border1 = rightBorder;
		border2 = bottomBorder;
		centerX = x + width - radius.horizontal;
		centerY = y + height - radius.vertical;
		startAngle = 0;
		endAngle = Math.PI / 2;
	} else {
		// bottomLeft
		border1 = bottomBorder;
		border2 = leftBorder;
		centerX = x + radius.horizontal;
		centerY = y + height - radius.vertical;
		startAngle = Math.PI / 2;
		endAngle = Math.PI;
	}

	// Draw corner arc - use the average of the two adjacent borders
	// In a more sophisticated implementation, we could blend the two borders
	const avgWidth = (border1.width + border2.width) / 2;
	const useColor =
		border1.width >= border2.width ? border1.color : border2.color;
	const useStyle =
		border1.width >= border2.width ? border1.style : border2.style;

	if (avgWidth > 0 && useStyle !== 'none' && useStyle !== 'hidden') {
		ctx.beginPath();
		ctx.strokeStyle = useColor;
		ctx.lineWidth = avgWidth;

		// Adjust radius for the border width
		const adjustedRadiusH = Math.max(0, radius.horizontal - avgWidth / 2);
		const adjustedRadiusV = Math.max(0, radius.vertical - avgWidth / 2);

		setSegmentPattern(
			ctx,
			useStyle,
			cornerLength(adjustedRadiusH, adjustedRadiusV),
		);
		ctx.ellipse(
			centerX,
			centerY,
			adjustedRadiusH,
			adjustedRadiusV,
			0,
			startAngle,
			endAngle,
		);

		ctx.stroke();
	}
};

// A CSS box can extend far beyond the output. Bound the number of dash pairs
// sent to Canvas, independently of the scale or size of the backing canvas.
const maxDashPairs = 2048;

const drawUniformBorder = ({
	ctx,
	rect,
	borderRadius,
	border,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	border: BorderSideProperties;
}) => {
	ctx.strokeStyle = border.color;
	ctx.lineWidth = border.width;

	const halfWidth = border.width / 2;
	const width = rect.width - border.width;
	const height = rect.height - border.width;
	const inset = ({horizontal, vertical}: BorderRadiusCorners['topLeft']) =>
		horizontal <= halfWidth || vertical <= halfWidth
			? {horizontal: 0, vertical: 0}
			: {horizontal: horizontal - halfWidth, vertical: vertical - halfWidth};
	const topLeft = inset(borderRadius.topLeft);
	const topRight = inset(borderRadius.topRight);
	const bottomRight = inset(borderRadius.bottomRight);
	const bottomLeft = inset(borderRadius.bottomLeft);
	let startOffset = 0;

	if (border.style === 'dashed' || border.style === 'dotted') {
		const dotted = border.style === 'dotted';
		ctx.lineCap = dotted ? 'round' : 'butt';
		const corners = [topLeft, topRight, bottomRight, bottomLeft];
		const arcs = corners.map(
			({horizontal, vertical}) => cornerLength(horizontal, vertical) / 2,
		);

		// Fit a whole number of repeats between adjacent corner midpoints.
		const sides = corners.map((start, i) => {
			const next = (i + 1) % 4;
			const end = corners[next];
			const straight =
				i % 2 === 0
					? width - start.horizontal - end.horizontal
					: height - start.vertical - end.vertical;
			const length = Math.abs(straight) + arcs[i] + arcs[next];
			const count = repeatCount(length, border.width, dotted);
			return {count, length, step: length / count, straight};
		});

		// Reuse one repeat for equal spacing. For oversized patterns, fit it
		// around the entire perimeter instead of enumerating every dash.
		const totalCount = sides.reduce((sum, side) => sum + side.count, 0);
		const regular =
			totalCount > maxDashPairs ||
			sides.every((side) => side.step === sides[0].step);
		const step = regular
			? sides.reduce((sum, side) => sum + side.length, 0) / totalCount
			: sides[0].step;
		const fraction = dotted ? 0 : 2 / 3;
		// Start in a gap so the closing seam cannot split a dot or a corner join.
		if (sides[0].straight > 0) {
			const gap = (Math.round(arcs[0] / step) + 0.5) * step;
			startOffset = Math.min(sides[0].straight, gap - arcs[0]);
		}

		// Join the two halves of each corner dash into one stroke.
		let previous = (regular ? step : sides[3].step) * fraction;
		ctx.lineDashOffset = startOffset + arcs[0] + previous / 2;
		if (regular) {
			ctx.setLineDash([previous, step - previous]);
		} else {
			const pattern: number[] = [];
			for (const side of sides) {
				const dash = fraction * side.step;
				const gap = side.step - dash;
				pattern.push((previous + dash) / 2, gap);
				for (let i = 1; i < side.count; i++) pattern.push(dash, gap);
				previous = dash;
			}

			ctx.setLineDash(pattern);
		}
	} else {
		ctx.setLineDash([]);
	}

	drawRoundedRectPath(
		{
			ctx,
			x: rect.left + halfWidth,
			y: rect.top + halfWidth,
			width,
			height,
			borderRadius: {topLeft, topRight, bottomRight, bottomLeft},
		},
		startOffset,
	);
	ctx.stroke();
};

export const drawBorder = ({
	element,
	ctx,
	rect,
	borderRadius,
	computedStyle,
}: {
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	element: HTMLElement | SVGElement;
	computedStyle: CSSStyleDeclaration;
}) => {
	const borders = getBorderSideProperties(computedStyle);

	// Check if we have any visible border
	const hasBorder =
		borders.top.width > 0 ||
		borders.right.width > 0 ||
		borders.bottom.width > 0 ||
		borders.left.width > 0;

	if (!hasBorder) {
		return;
	}

	// Computed widths are in CSS pixels, while the measured border box
	// already includes zoom from this element and its ancestors.
	const zoom = element.currentCSSZoom ?? 1;
	if (zoom !== 1) {
		borders.top.width *= zoom;
		borders.right.width *= zoom;
		borders.bottom.width *= zoom;
		borders.left.width *= zoom;
	}

	if (
		computedStyle.borderRadius !== '0px' ||
		computedStyle.borderStyle.includes('double')
	) {
		const sides = Object.values(borders).filter((side) => side.width > 0);
		const {color, style} = sides[0];
		if (
			(style === 'solid' || style === 'double') &&
			sides.every((side) => side.style === style && side.color === color)
		) {
			const {left, top, right, bottom} = borders;
			const inset = (fraction: number) =>
				new DOMRect(
					rect.left + left.width * fraction,
					rect.top + top.width * fraction,
					rect.width - (left.width + right.width) * fraction,
					rect.height - (top.width + bottom.width) * fraction,
				);

			// A centered stroke can't preserve both curves when the widths
			// differ or a border is thicker than a corner radius.
			const paintBand = (outer: DOMRect, inner: DOMRect) => {
				if (outer.width <= 0 || outer.height <= 0) return;
				ctx.save();
				ctx.beginPath();
				appendRoundedBox({
					ctx,
					rect,
					boundingRect: outer,
					borderRadius,
					edge: 'outer',
				});
				if (inner.width > 0 && inner.height > 0) {
					appendRoundedBox({
						ctx,
						rect,
						boundingRect: inner,
						borderRadius,
						edge: 'inner',
					});
				}

				ctx.fillStyle = color;
				// The ellipse fallback traces both edges in the same direction.
				ctx.fill(typeof ctx.roundRect === 'function' ? 'nonzero' : 'evenodd');
				ctx.restore();
			};

			if (style === 'double') {
				paintBand(rect, inset(1 / 3));
				paintBand(inset(2 / 3), inset(1));
			} else {
				paintBand(rect, inset(1));
			}

			return;
		}
	}

	ctx.save();

	// The stroke can extend past a tight or elliptical outer corner.
	if (
		computedStyle.borderRadius !== '0px' &&
		(computedStyle.borderStyle.includes('dashed') ||
			computedStyle.borderStyle.includes('dotted'))
	) {
		ctx.beginPath();
		appendRoundedBox({
			ctx,
			rect,
			boundingRect: rect,
			borderRadius,
			edge: 'clip',
		});
		ctx.clip();
	}

	// Check if all borders are uniform (same width, color, and style)
	const allSidesEqual =
		borders.top.width === borders.right.width &&
		borders.top.width === borders.bottom.width &&
		borders.top.width === borders.left.width &&
		borders.top.color === borders.right.color &&
		borders.top.color === borders.bottom.color &&
		borders.top.color === borders.left.color &&
		borders.top.style === borders.right.style &&
		borders.top.style === borders.bottom.style &&
		borders.top.style === borders.left.style &&
		borders.top.width > 0;

	if (allSidesEqual) {
		drawUniformBorder({ctx, rect, borderRadius, border: borders.top});
	} else {
		// Draw corners first (they go underneath the straight edges)
		drawCorner({
			ctx,
			corner: 'topLeft',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			topBorder: borders.top,
			rightBorder: borders.right,
			bottomBorder: borders.bottom,
			leftBorder: borders.left,
		});

		drawCorner({
			ctx,
			corner: 'topRight',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			topBorder: borders.top,
			rightBorder: borders.right,
			bottomBorder: borders.bottom,
			leftBorder: borders.left,
		});

		drawCorner({
			ctx,
			corner: 'bottomRight',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			topBorder: borders.top,
			rightBorder: borders.right,
			bottomBorder: borders.bottom,
			leftBorder: borders.left,
		});

		drawCorner({
			ctx,
			corner: 'bottomLeft',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			topBorder: borders.top,
			rightBorder: borders.right,
			bottomBorder: borders.bottom,
			leftBorder: borders.left,
		});

		// Draw each border side
		drawBorderSide({
			ctx,
			side: 'top',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			borderProperties: borders.top,
		});

		drawBorderSide({
			ctx,
			side: 'right',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			borderProperties: borders.right,
		});

		drawBorderSide({
			ctx,
			side: 'bottom',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			borderProperties: borders.bottom,
		});

		drawBorderSide({
			ctx,
			side: 'left',
			x: rect.left,
			y: rect.top,
			width: rect.width,
			height: rect.height,
			borderRadius,
			borderProperties: borders.left,
		});
	}

	ctx.restore();
};
