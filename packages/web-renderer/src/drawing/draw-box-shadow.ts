import {
	clampBorderRadius,
	getOutsetRadius,
	setBorderRadius,
	type BorderRadiusCorners,
} from './border-radius';
import {drawRoundedRectPath} from './draw-rounded';
import {getPaddingBox} from './get-padding-box';
import type {ShadowBase} from './parse-shadow';
import {parseShadowValues} from './parse-shadow';

interface BoxShadow extends ShadowBase {
	inset: boolean;
}

export const getBoxShadowBlurMargin = (blurRadius: number) =>
	Math.ceil(blurRadius * 2);

export const parseBoxShadow = (boxShadowValue: string): BoxShadow[] => {
	if (!boxShadowValue || boxShadowValue === 'none') {
		return [];
	}

	const baseShadows = parseShadowValues(
		// Remove 'inset' before parsing shared values
		boxShadowValue,
	);

	// Split by comma to check for inset on each shadow
	const shadowStrings = boxShadowValue.split(/,(?![^(]*\))/);

	return baseShadows.map((base, i) => ({
		...base,
		inset: /\binset\b/i.test(shadowStrings[i] || ''),
	}));
};

export const getBoxShadowOutsets = (boxShadow: string) => {
	let x = 0;
	let y = 0;
	let right = 0;
	let bottom = 0;
	for (const shadow of parseBoxShadow(boxShadow)) {
		if (shadow.inset) continue;
		const extent = 2 * shadow.blurRadius + Math.max(0, shadow.spreadRadius);
		x = Math.max(x, Math.ceil(extent - shadow.offsetX));
		y = Math.max(y, Math.ceil(extent - shadow.offsetY));
		right = Math.max(right, Math.ceil(extent + shadow.offsetX));
		bottom = Math.max(bottom, Math.ceil(extent + shadow.offsetY));
	}

	return {left: x, top: y, right, bottom};
};

// Layout rectangles already include inherited CSS zoom. Use the same
// offsets for clipping and painting, while SVG wrappers retain CSS units.
export const getLayoutShadows = (element: Element, value: string) => {
	const shadows = parseBoxShadow(value);
	if (!shadows.length) return shadows;
	const zoom = element.currentCSSZoom ?? 1;
	if (zoom !== 1)
		for (const shadow of shadows) {
			shadow.offsetX *= zoom;
			shadow.offsetY *= zoom;
			shadow.spreadRadius *= zoom;
			shadow.blurRadius *= zoom;
		}

	return shadows;
};

export const drawBorderRadius = ({
	element,
	ctx,
	rect,
	borderRadius,
	computedStyle,
	inset,
}: {
	element: Element;
	ctx: OffscreenCanvasRenderingContext2D;
	rect: DOMRect;
	borderRadius: BorderRadiusCorners;
	computedStyle: CSSStyleDeclaration;
	inset: boolean;
}) => {
	const shadows = getLayoutShadows(element, computedStyle.boxShadow);

	if (shadows.length === 0) {
		return;
	}

	// Draw shadows from last to first (so first shadow appears on top)
	for (let i = shadows.length - 1; i >= 0; i--) {
		const shadow = shadows[i];

		if (shadow.inset !== inset) {
			continue;
		}

		// Precomposed filter groups retain opacity(1) as a containing block.
		// Painting a sharp shadow via a scaled bitmap would soften its edges.
		const sharp =
			shadow.blurRadius === 0 &&
			(!ctx.filter || ctx.filter === 'none' || ctx.filter === 'opacity(1)');
		const spread = shadow.spreadRadius;
		if (shadow.inset) {
			const paddingRect = getPaddingBox(
				rect,
				computedStyle,
				element.currentCSSZoom ?? 1,
			);
			if (paddingRect.width <= 0 || paddingRect.height <= 0) continue;
			const innerWidth = paddingRect.width - 2 * spread;
			const innerHeight = paddingRect.height - 2 * spread;
			const radiusForInset = (radius: number, borderWidth: number) => {
				const paddingRadius = Math.max(0, radius - borderWidth);
				const effectiveSpread =
					spread < 0 && paddingRadius < -spread
						? spread * (1 + (paddingRadius / -spread - 1) ** 3)
						: spread;
				return Math.max(0, paddingRadius - effectiveSpread);
			};

			const innerRadius = Object.fromEntries(
				(
					[
						[
							'topLeft',
							paddingRect.left - rect.left,
							paddingRect.top - rect.top,
						],
						[
							'topRight',
							rect.right - paddingRect.right,
							paddingRect.top - rect.top,
						],
						[
							'bottomRight',
							rect.right - paddingRect.right,
							rect.bottom - paddingRect.bottom,
						],
						[
							'bottomLeft',
							paddingRect.left - rect.left,
							rect.bottom - paddingRect.bottom,
						],
					] as const
				).map(([corner, x, y]) => [
					corner,
					{
						horizontal: radiusForInset(borderRadius[corner].horizontal, x),
						vertical: radiusForInset(borderRadius[corner].vertical, y),
					},
				]),
			) as BorderRadiusCorners;
			const finishClip = setBorderRadius({
				zoom: 1,
				ctx,
				rect,
				borderRadius,
				computedStyle,
				backgroundClip: 'padding-box',
				forceClipEvenWhenZero: true,
			});
			try {
				if (sharp) {
					ctx.fillStyle = shadow.color;
					ctx.beginPath();
					ctx.rect(
						paddingRect.left,
						paddingRect.top,
						paddingRect.width,
						paddingRect.height,
					);
					if (innerWidth > 0 && innerHeight > 0) {
						drawRoundedRectPath({
							ctx,
							x: paddingRect.left + spread + shadow.offsetX,
							y: paddingRect.top + spread + shadow.offsetY,
							width: innerWidth,
							height: innerHeight,
							borderRadius: clampBorderRadius({
								borderRadius: innerRadius,
								width: innerWidth,
								height: innerHeight,
							}),
							appendToPath: true,
						});
					}

					ctx.fill('evenodd');
					continue;
				}

				// Only blur support can affect pixels outside the padding-box crop.
				// Spread and offsets move the hole; they do not enlarge this surface.
				const insetMargin = Math.ceil(shadow.blurRadius * 2 + 2);
				const canvasWidth = Math.ceil(paddingRect.width + insetMargin * 2);
				const canvasHeight = Math.ceil(paddingRect.height + insetMargin * 2);
				if (
					canvasWidth > 16384 ||
					canvasHeight > 16384 ||
					canvasWidth * canvasHeight > 16_777_216
				) {
					continue;
				}

				const canvas = new OffscreenCanvas(canvasWidth, canvasHeight);
				try {
					const shadowCtx = canvas.getContext('2d');
					if (!shadowCtx) throw new Error('Failed to get shadow context');
					shadowCtx.fillStyle = shadow.color;
					shadowCtx.filter = `blur(${shadow.blurRadius / 2}px)`;
					shadowCtx.beginPath();
					shadowCtx.rect(0, 0, canvas.width, canvas.height);
					if (innerWidth > 0 && innerHeight > 0) {
						drawRoundedRectPath({
							ctx: shadowCtx,
							x: insetMargin + spread + shadow.offsetX,
							y: insetMargin + spread + shadow.offsetY,
							width: innerWidth,
							height: innerHeight,
							borderRadius: clampBorderRadius({
								borderRadius: innerRadius,
								width: innerWidth,
								height: innerHeight,
							}),
							appendToPath: true,
						});
					}

					shadowCtx.fill('evenodd');
					ctx.drawImage(
						canvas,
						paddingRect.left - insetMargin,
						paddingRect.top - insetMargin,
					);
				} finally {
					canvas.width = 0;
					canvas.height = 0;
				}
			} finally {
				finishClip();
			}

			continue;
		}

		const width = rect.width + spread * 2;
		const height = rect.height + spread * 2;
		if (width <= 0 || height <= 0) continue;
		const shadowRadius = clampBorderRadius({
			borderRadius: Object.fromEntries(
				Object.entries(borderRadius).map(([corner, radius]) => {
					return [
						corner,
						{
							horizontal: getOutsetRadius(radius.horizontal, spread),
							vertical: getOutsetRadius(radius.vertical, spread),
						},
					];
				}),
			) as BorderRadiusCorners,
			width,
			height,
		});
		if (sharp) {
			const shadowLeft = rect.left - spread + shadow.offsetX;
			const shadowTop = rect.top - spread + shadow.offsetY;
			const unionLeft = Math.floor(Math.min(rect.left, shadowLeft));
			const unionTop = Math.floor(Math.min(rect.top, shadowTop));
			const unionRight = Math.ceil(Math.max(rect.right, shadowLeft + width));
			const unionBottom = Math.ceil(Math.max(rect.bottom, shadowTop + height));

			ctx.save();
			try {
				ctx.beginPath();
				ctx.rect(
					unionLeft,
					unionTop,
					unionRight - unionLeft,
					unionBottom - unionTop,
				);
				drawRoundedRectPath({
					ctx,
					x: rect.left,
					y: rect.top,
					width: rect.width,
					height: rect.height,
					borderRadius,
					appendToPath: true,
				});
				ctx.clip('evenodd');
				ctx.fillStyle = shadow.color;
				drawRoundedRectPath({
					ctx,
					x: shadowLeft,
					y: shadowTop,
					width,
					height,
					borderRadius: shadowRadius,
				});
				ctx.fill();
			} finally {
				ctx.restore();
			}

			continue;
		}

		const margin = getBoxShadowBlurMargin(shadow.blurRadius);
		const newLeft = Math.floor(
			Math.min(rect.left, rect.left - spread + shadow.offsetX - margin),
		);
		const newTop = Math.floor(
			Math.min(rect.top, rect.top - spread + shadow.offsetY - margin),
		);
		const newRight = Math.ceil(
			Math.max(rect.right, rect.right + spread + shadow.offsetX + margin),
		);
		const newBottom = Math.ceil(
			Math.max(rect.bottom, rect.bottom + spread + shadow.offsetY + margin),
		);
		const leftOffset = rect.left - newLeft;
		const topOffset = rect.top - newTop;
		const newCanvas = new OffscreenCanvas(
			newRight - newLeft,
			newBottom - newTop,
		);
		try {
			const newCtx = newCanvas.getContext('2d');
			if (!newCtx) throw new Error('Failed to get context');

			newCtx.shadowBlur = shadow.blurRadius;
			newCtx.shadowColor = shadow.color;
			newCtx.shadowOffsetX = shadow.offsetX + newCanvas.width * 2;
			newCtx.shadowOffsetY = shadow.offsetY;

			newCtx.fillStyle = 'black';
			drawRoundedRectPath({
				ctx: newCtx,
				x: leftOffset - spread - newCanvas.width * 2,
				y: topOffset - spread,
				width,
				height,
				borderRadius: shadowRadius,
			});
			newCtx.fill();

			newCtx.shadowColor = 'transparent';
			newCtx.globalCompositeOperation = 'destination-out';

			drawRoundedRectPath({
				ctx: newCtx,
				x: leftOffset,
				y: topOffset,
				width: rect.width,
				height: rect.height,
				borderRadius,
			});
			newCtx.fill();

			ctx.drawImage(newCanvas, rect.left - leftOffset, rect.top - topOffset);
		} finally {
			newCanvas.width = 0;
			newCanvas.height = 0;
		}
	}
};

// Ordinary boxes can reserve extra space. A backdrop needs the CSS ink bounds.
export const getShadowOutsets = (
	boxShadow: string,
	mode: 'backdrop' | 'ordinary',
) => {
	let x = 0;
	let y = 0;
	let right = 0;
	let bottom = 0;
	for (const shadow of parseBoxShadow(boxShadow)) {
		if (shadow.inset) continue;
		// A backdrop clip exposes tangent pixels only within CSS ink overflow.
		// Chromium expands the blur by three standard deviations (sigma = blur / 2).
		const extent =
			mode === 'backdrop'
				? 1.5 * shadow.blurRadius + shadow.spreadRadius
				: 2 * shadow.blurRadius + Math.max(0, shadow.spreadRadius);
		x = Math.max(x, Math.ceil(extent - shadow.offsetX));
		y = Math.max(y, Math.ceil(extent - shadow.offsetY));
		right = Math.max(right, Math.ceil(extent + shadow.offsetX));
		bottom = Math.max(bottom, Math.ceil(extent + shadow.offsetY));
	}

	return {x, y, right, bottom};
};
