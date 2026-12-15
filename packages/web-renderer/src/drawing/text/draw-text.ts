import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import type {DrawFn} from '../drawn-fn';
import {setFilter} from '../filter';
import {applyTextTransform} from './apply-text-transform';
import {drawVerticalText} from './draw-vertical-text';
import {ellipsizePlainSingleLine, findWords} from './find-line-breaks.text';
import {getCanvasFontStretch} from './get-canvas-font-stretch';
import {parsePaintOrder} from './parse-paint-order';
import {parseTextShadow} from './parse-text-shadow';
import {drawTextDecoration, getTextDecorations} from './text-decoration';

export const drawText = ({
	span,
	logLevel,
	onlyBackgroundClipText,
	parentRect,
}: {
	span: HTMLSpanElement;
	logLevel: LogLevel;
	parentRect: DOMRect;
	onlyBackgroundClipText: boolean;
}) => {
	const drawFn: DrawFn = ({computedStyle, contextToDraw}) => {
		const {
			fontFamily,
			fontSize,
			fontWeight,
			fontStyle,
			fontVariantCaps,
			fontKerning,
			fontStretch,
			direction,
			writingMode,
			letterSpacing,
			wordSpacing,
			textTransform,
			textRendering,
			webkitTextFillColor,
			webkitTextStrokeWidth,
			webkitTextStrokeColor,
			textShadow: textShadowValue,
			paintOrder,
			filter,
		} = computedStyle;
		const isVertical = writingMode !== 'horizontal-tb';
		if (isVertical) {
			const block = span.parentElement;
			// Recreating individual runs at their shared block origin would overlap siblings.
			if (
				!onlyBackgroundClipText &&
				block &&
				block.childNodes.length === 1 &&
				['block', 'inline-block', 'flow-root'].includes(
					getComputedStyle(block).display,
				)
			) {
				return drawVerticalText({block, span, parentRect, contextToDraw});
			}

			// TODO: Only warn once per render.
			Internals.Log.warn(
				{
					logLevel,
					tag: '@remotion/web-renderer',
				},
				'Vertical text requires a standalone text block without background-clip: text in @remotion/web-renderer',
			);
			return;
		}

		contextToDraw.save();

		let finishFilter: (() => void) | null = null;
		let originalText: string | null = null;
		let hasMutatedText = false;

		try {
			finishFilter = setFilter({
				ctx: contextToDraw,
				filter,
			});

			const fontSizePx = parseFloat(fontSize);

			contextToDraw.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${fontFamily}`;
			contextToDraw.fontVariantCaps = fontVariantCaps as CanvasFontVariantCaps;
			contextToDraw.fontKerning = fontKerning as CanvasFontKerning;
			contextToDraw.fontStretch = getCanvasFontStretch(fontStretch);
			contextToDraw.textRendering = textRendering as CanvasTextRendering;
			contextToDraw.fillStyle =
				// If text is being applied with backgroundClipText, we need to use a solid color otherwise it won't get
				// applied in canvas
				onlyBackgroundClipText
					? 'black'
					: // -webkit-text-fill-color overrides color, and defaults to the value of `color`
						webkitTextFillColor;
			contextToDraw.letterSpacing = letterSpacing;
			contextToDraw.wordSpacing = wordSpacing;

			const textDecorations = getTextDecorations({
				computedStyle,
				onlyBackgroundClipText,
				span,
			});

			const strokeWidth = parseFloat(webkitTextStrokeWidth);
			const hasStroke = strokeWidth > 0;
			if (hasStroke) {
				contextToDraw.strokeStyle = webkitTextStrokeColor;
				contextToDraw.lineWidth = strokeWidth;
			}

			const isRTL = direction === 'rtl';
			contextToDraw.textAlign = isRTL ? 'right' : 'left';
			contextToDraw.textBaseline = 'alphabetic';

			originalText = span.textContent;
			const transformedText = applyTextTransform(originalText, textTransform);
			span.textContent = ellipsizePlainSingleLine(span, transformedText);
			hasMutatedText = true;

			const tokens = findWords(span);

			const textShadows = parseTextShadow(textShadowValue);

			// Shadow offset/blur ignore the CTM (unlike fillText), so apply it manually.
			const ctm = contextToDraw.getTransform();
			const blurScale = Math.hypot(ctm.a, ctm.b);
			const shadowOnlyOffset = 100000;

			const {strokeFirst} = parsePaintOrder(paintOrder);
			const measurements = contextToDraw.measureText(originalText);
			const {fontBoundingBoxDescent, fontBoundingBoxAscent} = measurements;
			const fontHeight = fontBoundingBoxAscent + fontBoundingBoxDescent;

			for (const token of tokens) {
				// Calculate leading
				const leading = token.rect.height - fontHeight;
				const halfLeading = leading / 2;

				const x = (isRTL ? token.rect.right : token.rect.left) - parentRect.x;
				const y =
					token.rect.top + fontBoundingBoxAscent + halfLeading - parentRect.y;

				// Draw text shadows from last to first (so first shadow appears on top)
				for (let i = textShadows.length - 1; i >= 0; i--) {
					const shadow = textShadows[i];
					// WebKit can lose globalAlpha across consecutive shadow draws without restoring state.
					contextToDraw.save();
					contextToDraw.setTransform(
						ctm.a,
						ctm.b,
						ctm.c,
						ctm.d,
						ctm.e - shadowOnlyOffset,
						ctm.f,
					);
					contextToDraw.shadowColor = shadow.color;
					contextToDraw.shadowBlur = shadow.blurRadius * blurScale;
					contextToDraw.shadowOffsetX =
						shadow.offsetX * ctm.a + shadow.offsetY * ctm.c + shadowOnlyOffset;
					contextToDraw.shadowOffsetY =
						shadow.offsetX * ctm.b + shadow.offsetY * ctm.d;
					contextToDraw.fillText(token.text, x, y);
					contextToDraw.restore();
				}

				// Reset shadow and draw the actual text on top
				contextToDraw.shadowColor = 'transparent';
				contextToDraw.shadowBlur = 0;
				contextToDraw.shadowOffsetX = 0;
				contextToDraw.shadowOffsetY = 0;

				const drawFill = () => contextToDraw.fillText(token.text, x, y);
				const drawStroke = () => {
					if (hasStroke) {
						contextToDraw.strokeText(token.text, x, y);
					}
				};

				if (strokeFirst) {
					drawStroke();
					drawFill();
				} else {
					drawFill();
					drawStroke();
				}

				drawTextDecoration({
					contextToDraw,
					fontSizePx,
					measurements,
					parentRect,
					textDecorations,
					token,
					y,
				});
			}
		} finally {
			if (hasMutatedText) {
				span.textContent = originalText;
			}

			finishFilter?.();
			contextToDraw.restore();
		}
	};

	return drawFn;
};
