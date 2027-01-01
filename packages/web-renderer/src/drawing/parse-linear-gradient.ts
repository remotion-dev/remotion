import {NoReactInternals} from 'remotion/no-react';

const isValidColor = (color: string): boolean => {
	try {
		const result = NoReactInternals.processColor(color);
		if (result !== null && result !== undefined) {
			return true;
		}
	} catch {
		// Fall through to CSS.supports for CSS Color 4 formats
	}

	return typeof CSS !== 'undefined' && CSS.supports('color', color);
};

export interface ColorStop {
	color: string; // Normalized CSS color
	position: number; // Fraction of the gradient line, may be outside 0-1
}

export interface UnresolvedColorStop {
	color: string;
	position: {value: number; unit: '%' | 'px'} | null;
}

export interface LinearGradientInfo {
	angle: number; // Degrees, 0 = to top, 90 = to right, 180 = to bottom, 270 = to left
	colorStops: UnresolvedColorStop[];
}

const parseDirection = (directionStr: string): number => {
	const trimmed = directionStr.trim().toLowerCase();

	// Handle keywords like "to right", "to bottom", etc.
	if (trimmed.startsWith('to ')) {
		const direction = trimmed.substring(3).trim();
		switch (direction) {
			case 'top':
				return 0;
			case 'right':
				return 90;
			case 'bottom':
				return 180;
			case 'left':
				return 270;
			case 'top right':
			case 'right top':
				return 45;
			case 'bottom right':
			case 'right bottom':
				return 135;
			case 'bottom left':
			case 'left bottom':
				return 225;
			case 'top left':
			case 'left top':
				return 315;
			default:
				return 180; // Default to bottom
		}
	}

	// Handle angle values: deg, rad, grad, turn
	const angleMatch = trimmed.match(/^(-?\d+\.?\d*)(deg|rad|grad|turn)$/);
	if (angleMatch) {
		const value = parseFloat(angleMatch[1]);
		const unit = angleMatch[2];

		switch (unit) {
			case 'deg':
				return value;
			case 'rad':
				return (value * 180) / Math.PI;
			case 'grad':
				return (value * 360) / 400;
			case 'turn':
				return value * 360;
			default:
				return value;
		}
	}

	// Default: to bottom
	return 180;
};

type RgbaStop = {position: number; r: number; g: number; b: number; a: number};

const getRgbaStop = (color: string, position: number): RgbaStop | null => {
	try {
		const packed = NoReactInternals.processColor(color);
		// processColor returns ((normalizedColor << 24) | (normalizedColor >>> 8)) >>> 0
		// which is ARGB packed as a 32-bit unsigned integer
		const a = ((packed >>> 24) & 255) / 255;
		const r = (packed >>> 16) & 255;
		const g = (packed >>> 8) & 255;
		const b = packed & 255;
		return {position, r, g, b, a};
	} catch {
		return null;
	}
};

// Canvas interpolates RGB separately from alpha. For one interval the
// largest error after compositing is |Δcolor × Δalpha| / 4, at its midpoint.
// Split there until the error is at most half a channel level.
const addPremultipliedStops = (
	stops: ColorStop[],
	left: RgbaStop,
	right: RgbaStop,
) => {
	const delta = Math.max(
		Math.abs(left.r - right.r),
		Math.abs(left.g - right.g),
		Math.abs(left.b - right.b),
	);
	if ((delta * Math.abs(left.a - right.a)) / 4 <= 0.5) return;
	const sum = left.a + right.a;
	const mid = {
		position: (left.position + right.position) / 2,
		r: (left.r * left.a + right.r * right.a) / sum,
		g: (left.g * left.a + right.g * right.a) / sum,
		b: (left.b * left.a + right.b * right.a) / sum,
		a: sum / 2,
	};
	addPremultipliedStops(stops, left, mid);
	stops.push({
		position: mid.position,
		color: `rgba(${mid.r}, ${mid.g}, ${mid.b}, ${mid.a})`,
	});
	addPremultipliedStops(stops, mid, right);
};

const parseColorStops = (
	colorStopsStr: string,
): UnresolvedColorStop[] | null => {
	// Split by comma, but respect parentheses in rgba(), rgb(), hsl(), hsla()
	const parts = colorStopsStr.split(/,(?![^(]*\))/);

	const stops: UnresolvedColorStop[] = [];

	for (const part of parts) {
		const trimmed = part.trim();
		if (!trimmed) continue;

		// Extract color: can be rgb(), rgba(), hsl(), hsla(), oklab(), oklch(), lab(), lch(), color(), hex, or named color
		const colorMatch = trimmed.match(
			/((?:rgba?|hsla?|oklab|oklch|lab|lch|color)\([^)]+\)|#[0-9a-f]{3,8}|[a-z]+)/i,
		);

		if (!colorMatch) {
			continue;
		}

		const color = colorMatch[0];

		// Validate that this is actually a valid CSS color
		if (!isValidColor(color)) {
			continue;
		}

		const remaining = trimmed
			.substring(colorMatch.index! + color.length)
			.trim();

		// A stop may have up to two positions: `red 10% 30%` is `red 10%, red 30%`.
		const positions = Array.from(
			remaining.matchAll(/(-?\d*\.?\d+)(%|px)?/g),
			(match) => ({
				value: parseFloat(match[1]),
				unit: match[2] === '%' ? ('%' as const) : ('px' as const),
			}),
		);

		if (positions.length === 0) {
			stops.push({color, position: null});
		}

		for (const position of positions.slice(0, 2)) {
			stops.push({color, position});
		}
	}

	if (stops.length === 0) {
		return null;
	}

	return stops;
};

// https://drafts.csswg.org/css-images-4/#color-stop-fixup
export const resolveColorStops = (
	stops: UnresolvedColorStop[],
	gradientLength: number,
): ColorStop[] => {
	const positions = stops.map((stop) => {
		if (stop.position === null) {
			return null;
		}

		return stop.position.unit === '%'
			? stop.position.value / 100
			: gradientLength === 0
				? 0
				: stop.position.value / gradientLength;
	});

	if (positions[0] === null) {
		positions[0] = 0;
	}

	if (positions[positions.length - 1] === null) {
		positions[positions.length - 1] = 1;
	}

	let largest = -Infinity;
	for (let i = 0; i < positions.length; i++) {
		const position = positions[i];
		if (position !== null) {
			largest = Math.max(largest, position);
			positions[i] = largest;
		}
	}

	for (let i = 0; i < positions.length; i++) {
		if (positions[i] !== null) {
			continue;
		}

		const start = i - 1;
		let end = i;
		while (positions[end] === null) {
			end++;
		}

		const from = positions[start]!;
		const to = positions[end]!;
		for (let j = i; j < end; j++) {
			positions[j] = from + ((to - from) * (j - start)) / (end - start);
		}
	}

	const resolved: ColorStop[] = [];
	let previous: RgbaStop | null = null;
	for (let i = 0; i < stops.length; i++) {
		const position = positions[i]!;
		let {color} = stops[i];
		const current = getRgbaStop(color, position);
		if (
			previous &&
			current &&
			previous.a !== current.a &&
			position > previous.position
		) {
			// At zero alpha, each side of the stop takes its own neighbor's RGB.
			if (current.a === 0) {
				color = `rgba(${previous.r}, ${previous.g}, ${previous.b}, 0)`;
			} else if (previous.a === 0) {
				const start = resolved[resolved.length - 1];
				const from = `rgba(${current.r}, ${current.g}, ${current.b}, 0)`;
				if (i === 1) start.color = from;
				else if (start.color !== from)
					resolved.push({position: start.position, color: from});
			} else {
				addPremultipliedStops(resolved, previous, current);
			}
		}

		resolved.push({color, position});
		previous = current;
	}

	return resolved;
};

// Canvas gradients only accept stops between 0 and 1. Stretch the gradient
// line so stops outside that range keep their place.
export const getCanvasGradientRange = (stops: ColorStop[]) => {
	const start = Math.min(0, stops[0].position);
	const end = Math.max(1, stops[stops.length - 1].position);
	return {
		start,
		end,
		toCanvasOffset: (position: number) =>
			end === start ? 0 : (position - start) / (end - start),
	};
};

const extractGradientContent = (backgroundImage: string): string | null => {
	const prefix = 'linear-gradient(';
	const startIndex = backgroundImage.toLowerCase().indexOf(prefix);
	if (startIndex === -1) {
		return null;
	}

	// Find matching closing parenthesis, handling nested parens from rgb(), rgba(), etc.
	let depth = 0;
	const contentStart = startIndex + prefix.length;
	for (let i = contentStart; i < backgroundImage.length; i++) {
		const char = backgroundImage[i];
		if (char === '(') {
			depth++;
		} else if (char === ')') {
			if (depth === 0) {
				return backgroundImage.substring(contentStart, i).trim();
			}

			depth--;
		}
	}

	return null;
};

export const parseLinearGradient = (
	backgroundImage: string,
): LinearGradientInfo | null => {
	if (!backgroundImage || backgroundImage === 'none') {
		return null;
	}

	const content = extractGradientContent(backgroundImage);

	if (!content) {
		return null;
	}

	// Try to identify the direction/angle part vs color stops
	// Direction/angle is optional and comes first
	// It can be: "to right", "45deg", etc.

	// Split into parts, respecting parentheses
	const parts = content.split(/,(?![^(]*\))/);

	let angle = 180; // Default: to bottom
	let colorStopsStart = 0;

	// Check if first part is a direction/angle
	if (parts.length > 0) {
		const firstPart = parts[0].trim();
		// Check if it looks like a direction or angle (not a color)
		const isDirection =
			firstPart.startsWith('to ') ||
			/^-?\d+\.?\d*(deg|rad|grad|turn)$/.test(firstPart);

		if (isDirection) {
			angle = parseDirection(firstPart);
			colorStopsStart = 1;
		}
	}

	// Parse color stops
	const colorStopsStr = parts.slice(colorStopsStart).join(',');
	const colorStops = parseColorStops(colorStopsStr);

	if (!colorStops || colorStops.length === 0) {
		return null;
	}

	return {
		angle,
		colorStops,
	};
};

export const createCanvasGradient = ({
	tileEngine,
	ctx,
	rect,
	gradientInfo,
	offsetLeft,
	offsetTop,
	cssPixelsPerUnit,
}: {
	tileEngine: 'webkit' | 'chromium' | null;
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	gradientInfo: LinearGradientInfo;
	offsetLeft: number;
	offsetTop: number;
	// How many units of `rect` make up one CSS pixel, for resolving px stops.
	cssPixelsPerUnit: number;
}): CanvasGradient => {
	// Convert angle to radians
	// CSS angles: 0deg = to top, 90deg = to right, 180deg = to bottom, 270deg = to left
	// We need to calculate the gradient line that spans the rectangle at the given angle

	const angleRad = ((gradientInfo.angle - 90) * Math.PI) / 180;

	const centerX = rect.left - offsetLeft + rect.width / 2;
	const centerY = rect.top - offsetTop + rect.height / 2;

	// Calculate gradient line endpoints
	// The gradient line passes through the center and has the specified angle
	const cos = Math.cos(angleRad);
	const sin = Math.sin(angleRad);

	// Find the intersection of the gradient line with the rectangle edges
	const halfWidth = rect.width / 2;
	const halfHeight = rect.height / 2;

	// Calculate the length from center to edge along the gradient line.
	// Primary formula should always be > 0 for valid angles and non-zero rects;
	// fall back to diagonal length only for degenerate or invalid cases.
	let length = Math.abs(cos) * halfWidth + Math.abs(sin) * halfHeight;
	if (!Number.isFinite(length) || length === 0) {
		length = Math.sqrt(halfWidth ** 2 + halfHeight ** 2);
	}

	const stops = resolveColorStops(
		gradientInfo.colorStops,
		(length * 2) / cssPixelsPerUnit,
	);
	const {start, end, toCanvasOffset} = getCanvasGradientRange(stops);

	let halfX = cos * length;
	let halfY = sin * length;
	if (tileEngine && gradientInfo.angle % 90 !== 0) {
		// Blink and WebKit intersect the gradient line with the
		// perpendicular through the end corner in single precision. Projecting
		// in double precision shifts individual color values on scaled tiles.
		const angle = ((gradientInfo.angle % 360) + 360) % 360;
		const radiansPerDegree = Math.fround(Math.PI / 180);
		const slope = Math.fround(
			Math.tan(Math.fround((90 - angle) * radiansPerDegree)),
		);
		const perpendicular = Math.fround(-1 / slope);
		const cornerX = cos < 0 ? -halfWidth : halfWidth;
		const cornerY = sin < 0 ? halfHeight : -halfHeight;
		// WebKit rounds the multiply-add once. Blink rounds the product first.
		const product = (value: number) =>
			tileEngine === 'webkit'
				? perpendicular * value
				: Math.fround(perpendicular * value);
		const intercept = Math.fround(cornerY - product(cornerX));
		const x = Math.fround(intercept / Math.fround(slope - perpendicular));
		const y = Math.fround(product(x) + intercept);
		if (Number.isFinite(x) && Number.isFinite(y) && (x !== 0 || y !== 0)) {
			halfX = x;
			halfY = -y;
		}
	}

	const x0 = centerX - halfX;
	const y0 = centerY - halfY;
	const dx = halfX * 2;
	const dy = halfY * 2;

	const gradient = ctx.createLinearGradient(
		x0 + dx * start,
		y0 + dy * start,
		x0 + dx * end,
		y0 + dy * end,
	);

	for (const stop of stops) {
		gradient.addColorStop(toCanvasOffset(stop.position), stop.color);
	}

	return gradient;
};
