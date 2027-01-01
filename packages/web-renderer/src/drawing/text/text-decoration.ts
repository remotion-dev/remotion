import {resolveLengthPercentage} from '../background-image-rect';

type TextDecorationLine = 'underline' | 'overline' | 'line-through';
export type TextDecorationStyle =
	| 'solid'
	| 'double'
	| 'dotted'
	| 'dashed'
	| 'wavy';

export type TextDecoration = {
	lines: TextDecorationLine[];
	underlineOffset: number | null;
	underlineThickness: number;
	strikeThickness: number | null;
	doubleUnderlineGap: number;
	color: string;
	thickness: number;
	style: TextDecorationStyle;
};

const textDecorationLines: TextDecorationLine[] = [
	'underline',
	'overline',
	'line-through',
];

const currentColorValues = new Set(['currentcolor', 'currentColor']);

const getDefaultTextDecorationThickness = (fontSizePx: number) => {
	return Math.max(1, Number.isFinite(fontSizePx) ? fontSizePx / 16 : 1);
};

const getTextDecorationStyle = (style: string): TextDecorationStyle => {
	if (
		style === 'double' ||
		style === 'dotted' ||
		style === 'dashed' ||
		style === 'wavy'
	) {
		return style;
	}

	return 'solid';
};

export const parseTextDecoration = ({
	onlyBackgroundClipText,
	style,
}: {
	onlyBackgroundClipText: boolean;
	style: CSSStyleDeclaration;
}): TextDecoration | null => {
	const textDecorationStyle = getTextDecorationStyle(
		style.getPropertyValue('text-decoration-style').trim(),
	);

	const textDecorationLine = style.getPropertyValue('text-decoration-line');
	const lineParts = textDecorationLine.split(/\s+/);
	const lines = textDecorationLines.filter((line) => lineParts.includes(line));

	if (lines.length === 0) {
		return null;
	}

	const textDecorationThickness = style.getPropertyValue(
		'text-decoration-thickness',
	);
	const thicknessValue = parseFloat(textDecorationThickness);
	const thickness =
		textDecorationThickness.includes('%') ||
		textDecorationThickness.includes('(')
			? resolveLengthPercentage({
					percentageBasis: parseFloat(style.fontSize),
					value: textDecorationThickness,
				})
			: Number.isFinite(thicknessValue)
				? thicknessValue
				: getDefaultTextDecorationThickness(parseFloat(style.fontSize));

	if (thickness <= 0) {
		return null;
	}

	const offset = style.getPropertyValue('text-underline-offset');
	let underlineOffset =
		lines.includes('underline') && offset && offset !== 'auto'
			? resolveLengthPercentage({
					percentageBasis: parseFloat(style.fontSize),
					value: offset,
				})
			: null;
	// Chromium computes the gap before truncating automatic thickness to
	// whole pixels. Explicit thickness is rounded before computing the gap.
	const used =
		textDecorationThickness === 'auto'
			? Math.max(1, parseFloat(style.fontSize) / 10)
			: Math.max(1, Math.round(thickness));
	let underlineThickness = thickness;
	let doubleUnderlineGap = 1;
	if (
		lines.includes('underline') &&
		(textDecorationStyle === 'solid' || textDecorationStyle === 'double') &&
		style.getPropertyValue('text-underline-position') === 'auto' &&
		textDecorationThickness !== 'from-font'
	) {
		underlineThickness = Math.floor(used);
		// Chrome rounds the distance between the two top edges before
		// truncating the individual strokes to whole pixels.
		doubleUnderlineGap = Math.round(used) + 1 - underlineThickness;
		underlineOffset ??= Math.ceil(used / 2);
	}

	const textDecorationColor = style.getPropertyValue('text-decoration-color');

	return {
		lines,
		strikeThickness:
			lines.includes('line-through') &&
			textDecorationStyle === 'solid' &&
			textDecorationThickness !== 'from-font' &&
			/Chrome\/|Chromium\//.test(navigator.userAgent)
				? used
				: null,
		underlineOffset,
		color:
			onlyBackgroundClipText ||
			!textDecorationColor ||
			currentColorValues.has(textDecorationColor)
				? onlyBackgroundClipText
					? 'black'
					: style.color
				: textDecorationColor,
		thickness,
		underlineThickness,
		doubleUnderlineGap,
		style: textDecorationStyle,
	};
};

const stopsAtFloat = (element: Element) => {
	// Firefox keeps the computed float on flex and grid items but still propagates lines. WebKit computes it as none.
	if (!/Firefox\//.test(navigator.userAgent)) return true;
	for (
		let parent = element.parentElement;
		parent;
		parent = parent.parentElement
	) {
		const {display} = getComputedStyle(parent);
		if (display === 'contents') continue;
		return (
			display !== 'flex' &&
			display !== 'inline-flex' &&
			display !== 'grid' &&
			display !== 'inline-grid'
		);
	}

	return true;
};

export const getTextDecorations = ({
	computedStyle,
	onlyBackgroundClipText,
	span,
}: {
	computedStyle: CSSStyleDeclaration;
	onlyBackgroundClipText: boolean;
	span: Element;
}) => {
	const before: TextDecoration[] = [];
	const after: TextDecoration[] = [];
	const collect = (source: CSSStyleDeclaration) => {
		const decoration = parseTextDecoration({
			onlyBackgroundClipText,
			style: source,
		});
		if (!decoration) return;
		if (decoration.underlineOffset === null) {
			after.push(decoration);
			return;
		}

		// Paint underlines beneath the glyphs, including negative offsets.
		// Other lines on the same element keep their original positions and order.
		before.push({
			...decoration,
			thickness: decoration.underlineThickness,
			lines: ['underline'],
		});
		const remaining = decoration.lines.filter((line) => line !== 'underline');
		if (remaining.length) after.push({...decoration, lines: remaining});
	};

	let node: Element | null = span;
	let style = computedStyle;
	while (node) {
		// Keep the box's own decoration. An ancestor's lines do not reach
		// inside an atomic inline box or an out-of-flow descendant.
		collect(style);
		const {display, position} = style;
		if (
			display !== 'contents' &&
			(position === 'absolute' ||
				position === 'fixed' ||
				(style.cssFloat !== 'none' && stopsAtFloat(node)) ||
				display === 'inline-block' ||
				display === 'inline-flex' ||
				display === 'inline-grid' ||
				display === 'inline-table')
		)
			break;
		node = node.parentElement;
		if (node) style = getComputedStyle(node);
	}

	return {before, after};
};

const getTextDecorationY = ({
	underlineOffset,
	line,
	measurements,
	y,
	thickness,
	fontSizePx,
}: {
	line: TextDecorationLine;
	underlineOffset: number | null;
	measurements: TextMetrics;
	y: number;
	thickness: number;
	fontSizePx: number;
}) => {
	const fontAscent =
		measurements.fontBoundingBoxAscent ||
		measurements.actualBoundingBoxAscent ||
		fontSizePx;
	const fontDescent =
		measurements.fontBoundingBoxDescent ||
		measurements.actualBoundingBoxDescent ||
		fontSizePx * 0.2;
	const actualAscent = measurements.actualBoundingBoxAscent || fontAscent;

	if (line === 'underline') {
		if (underlineOffset !== null) {
			// Chrome rounds half pixels away from zero. CSS positions the top edge,
			// while the canvas stroke is centered on its path.
			const offset =
				Math.sign(underlineOffset) * Math.round(Math.abs(underlineOffset));
			return y + offset + thickness / 2;
		}

		return y + Math.max(thickness, fontDescent * 0.4);
	}

	if (line === 'overline') {
		return y - fontAscent + thickness / 2;
	}

	return y - actualAscent * 0.35;
};

const getTextDecorationLineDashPattern = (
	style: TextDecorationStyle,
	thickness: number,
): number[] => {
	if (style === 'dashed') {
		return [thickness * 2, thickness];
	}

	if (style === 'dotted') {
		return [thickness, thickness];
	}

	return [];
};

const drawWavyTextDecorationLine = ({
	contextToDraw,
	endX,
	lineY,
	startX,
	thickness,
}: {
	contextToDraw: OffscreenCanvasRenderingContext2D;
	endX: number;
	lineY: number;
	startX: number;
	thickness: number;
}) => {
	// Approximates native wavy rendering with quadratic Bézier curves.
	// A quadratic curve peaks at half the control point offset, so control
	// points at 2 * amplitude produce waves that peak at one amplitude.
	const step = Math.max(2, thickness);
	const amplitude = step;
	const halfWavelength = step * 2;
	const wavelength = halfWavelength * 2;

	// Decorations are drawn per word token. Anchoring the wave phase to an
	// absolute x grid keeps the wave continuous across adjacent tokens
	// instead of restarting at every word boundary.
	const phaseStartX = Math.floor(startX / wavelength) * wavelength;

	contextToDraw.save();
	contextToDraw.beginPath();
	contextToDraw.rect(
		startX,
		lineY - amplitude - thickness,
		endX - startX,
		(amplitude + thickness) * 2,
	);
	contextToDraw.clip();

	contextToDraw.beginPath();
	contextToDraw.moveTo(phaseStartX, lineY);

	let x = phaseStartX;
	let direction = 1;
	while (x < endX) {
		contextToDraw.quadraticCurveTo(
			x + halfWavelength / 2,
			lineY + direction * amplitude * 2,
			x + halfWavelength,
			lineY,
		);
		x += halfWavelength;
		direction = -direction;
	}

	contextToDraw.stroke();
	contextToDraw.restore();
};

const strokeTextDecorationLine = ({
	contextToDraw,
	endX,
	lineY,
	startX,
}: {
	contextToDraw: OffscreenCanvasRenderingContext2D;
	endX: number;
	lineY: number;
	startX: number;
}) => {
	contextToDraw.beginPath();
	contextToDraw.moveTo(startX, lineY);
	contextToDraw.lineTo(endX, lineY);
	contextToDraw.stroke();
};

export const drawTextDecoration = ({
	contextToDraw,
	fontSizePx,
	measurements,
	parentRect,
	textDecoration,
	decorationTokens,
	getLineFragments,
	baseline,
}: {
	contextToDraw: OffscreenCanvasRenderingContext2D;
	fontSizePx: number;
	measurements: TextMetrics;
	parentRect: DOMRect;
	textDecoration: TextDecoration;
	decorationTokens: {rect: DOMRect}[];
	getLineFragments: () => {rect: DOMRect}[];
	baseline: (token: {rect: DOMRect}) => number;
}) => {
	contextToDraw.save();
	contextToDraw.lineCap = 'butt';
	contextToDraw.strokeStyle = textDecoration.color;
	contextToDraw.lineWidth = textDecoration.thickness;

	for (const line of textDecoration.lines) {
		const strikeThickness =
			line === 'line-through' && measurements.fontBoundingBoxAscent
				? textDecoration.strikeThickness
				: null;
		const continuousUnderline =
			line === 'underline' &&
			textDecoration.underlineOffset !== null &&
			(textDecoration.style === 'solid' || textDecoration.style === 'double');
		// Fractional word edges leave seams in filled lines. Other decorations
		// on the same text keep their word boundaries.
		const fragments =
			strikeThickness !== null || continuousUnderline
				? getLineFragments()
				: decorationTokens;
		for (const token of fragments) {
			const startX = token.rect.left - parentRect.x;
			const endX = token.rect.right - parentRect.x;
			if (endX <= startX) continue;

			const y = baseline(token);
			if (strikeThickness !== null) {
				// The strike is anchored to the font ascent, independent of the
				// glyphs in this word. Snap its top before truncating the stroke.
				const top =
					y +
					Math.round(
						-measurements.fontBoundingBoxAscent / 3 - strikeThickness / 2,
					);
				contextToDraw.fillStyle = textDecoration.color;
				contextToDraw.fillRect(
					startX,
					top,
					endX - startX,
					Math.floor(strikeThickness),
				);
				continue;
			}

			const lineY = getTextDecorationY({
				underlineOffset: textDecoration.underlineOffset,
				line,
				measurements,
				y,
				thickness: textDecoration.thickness,
				fontSizePx,
			});

			if (continuousUnderline) {
				contextToDraw.fillStyle = textDecoration.color;
				contextToDraw.fillRect(
					startX,
					lineY - textDecoration.thickness / 2,
					endX - startX,
					textDecoration.thickness,
				);
				if (textDecoration.style === 'double') {
					contextToDraw.fillRect(
						startX,
						lineY +
							textDecoration.thickness / 2 +
							textDecoration.doubleUnderlineGap,
						endX - startX,
						textDecoration.thickness,
					);
				}

				continue;
			}

			if (textDecoration.style === 'wavy') {
				contextToDraw.setLineDash([]);
				drawWavyTextDecorationLine({
					contextToDraw,
					endX,
					lineY,
					startX,
					thickness: textDecoration.thickness,
				});
				continue;
			}

			if (textDecoration.style === 'double') {
				contextToDraw.setLineDash([]);
				strokeTextDecorationLine({
					contextToDraw,
					endX,
					lineY: lineY - textDecoration.thickness,
					startX,
				});
				strokeTextDecorationLine({
					contextToDraw,
					endX,
					lineY: lineY + textDecoration.thickness,
					startX,
				});
				contextToDraw.setLineDash([]);
				continue;
			}

			contextToDraw.setLineDash(
				getTextDecorationLineDashPattern(
					textDecoration.style,
					textDecoration.thickness,
				),
			);
			strokeTextDecorationLine({
				contextToDraw,
				endX,
				lineY,
				startX,
			});
			contextToDraw.setLineDash([]);
		}
	}

	contextToDraw.restore();
};
