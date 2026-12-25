import type {LogLevel} from 'remotion';
import {Internals} from 'remotion';
import {
	getScrollOffset,
	snapTextOffset,
	scrollMovesElement,
	type TextMeasurement,
} from '../calculate-transforms';
import type {DrawFn} from '../drawn-fn';
import {
	ellipsizePlainSingleLine,
	findWords,
	caretMovesLeft,
} from './find-line-breaks.text';
import {getCanvasFontStretch} from './get-canvas-font-stretch';
import {parsePaintOrder} from './parse-paint-order';
import {parseTextShadow} from './parse-text-shadow';
import {drawTextDecoration, getTextDecorations} from './text-decoration';
import {withTextGradient, type TextGradient} from './transformed-gradient';

const canvasTextRendering: Record<string, CanvasTextRendering> = {
	geometricprecision: 'geometricPrecision',
	optimizelegibility: 'optimizeLegibility',
	optimizespeed: 'optimizeSpeed',
};

// Neutral punctuation and mixed runs can depend on adjacent text.
const isRtlCaption = (text: string, span: Element) => {
	if (
		!/^[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Latin}\p{Mark}\p{Punctuation}\p{Decimal_Number} ]+$/u.test(
			text,
		) ||
		!/[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(text) ||
		!/\p{Letter}/u.test(text)
	)
		return false;
	if (!/[\p{Punctuation}\p{Number}\p{Script=Latin}]/u.test(text)) return true;
	const block = span.closest('[dir="rtl"]');
	return (
		block?.textContent === text &&
		getComputedStyle(block).unicodeBidi === 'isolate'
	);
};

// Bidi fragments are in visual order. Find the end of each logical run
// in the original text, then use the browser's position for that run.
const measureBidiRuns = (
	node: Text,
	ctx: OffscreenCanvasRenderingContext2D,
) => {
	const range = node.ownerDocument.createRange();
	const tokens = [];
	for (let start = 0; start < node.length; ) {
		range.setStart(node, start);
		let end = start + 1;
		let limit = node.length;
		// Grow from the start of the run to avoid repeatedly measuring the
		// entire remaining paragraph when directions alternate frequently.
		while (end < limit) {
			const mid = Math.min(2 * end - start, Math.ceil((end + limit) / 2));
			range.setEnd(node, mid);
			if (range.getClientRects().length > 1) limit = mid - 1;
			else end = mid;
		}

		range.setEnd(node, end);
		const rect = range.getBoundingClientRect();
		let text = node.data.slice(start, end);
		const matches = () =>
			Math.abs(ctx.measureText(text).width - rect.width) <= 1 / 64;
		if (text.endsWith(' ') && !matches()) text = text.trimEnd();
		let unspaced = false;
		if (!matches()) {
			// Chromium can omit letter spacing on digits and punctuation
			// next to cursive text. Require the unspaced advance to agree.
			if (!/^[\p{Decimal_Number}\p{Punctuation}]+$/u.test(text)) return null;
			const spacing = ctx.letterSpacing;
			ctx.letterSpacing = '0px';
			unspaced = matches();
			ctx.letterSpacing = spacing;
			if (!unspaced) return null;
		}

		// A wrapped run can inherit its direction from the previous line.
		// The first character lies on the leading side of the resolved run.
		range.setEnd(node, start + 1);
		const first = range.getBoundingClientRect();
		// A range that spans the entire fragment gives no direction signal.
		// Use the caret positions across the whole cluster, including marks.
		const ltr =
			first.left === rect.left && first.right === rect.right
				? !caretMovesLeft(node, start, text)
				: first.left + first.right < rect.left + rect.right;
		tokens.push({text, rect, mirror: false, unspaced, ltr});
		start = end;
	}

	return tokens;
};

const overrideControl = /[\u202d\u202e]/u;

const hasOverride = (span: Element, first: DOMRect, rtl: boolean) => {
	let preceding = false;
	let inParagraph = true;
	for (let box: Element | null = span; box; box = box.parentElement) {
		const {unicodeBidi, display} = getComputedStyle(box);
		if (unicodeBidi.includes('override')) return true;
		// Generated controls can precede the run without appearing in textContent.
		if (
			inParagraph &&
			overrideControl.test(getComputedStyle(box, '::before').content)
		)
			return true;
		if (inParagraph && box.previousElementSibling) preceding = true;
		// A Unicode override can start in a sibling outside this span.
		// Inspect the enclosing paragraph once, including its inline wrappers.
		if (inParagraph && display !== 'inline' && display !== 'contents') {
			if (overrideControl.test(box.textContent ?? '')) return true;
			inParagraph = false;
		}
	}

	// A sibling's generated content can reverse the whole run without
	// changing its width. Probe the first glyph instead of walking siblings.
	const node = span.firstChild;
	if (preceding && node instanceof Text && node.length) {
		const range = span.ownerDocument.createRange();
		range.setStart(node, 0);
		range.setEnd(node, 1);
		const glyph = range.getBoundingClientRect();
		return rtl
			? glyph.right < first.right - 1 / 64
			: glyph.left > first.left + 1 / 64;
	}

	return false;
};

// Measure the intact run. Inserting one span per word can change the
// line breaks, and separate fillText calls round away fractional advances.
const measureLines = (
	node: Text,
	rects: DOMRectList,
	ctx: OffscreenCanvasRenderingContext2D,
) => {
	const range = node.ownerDocument.createRange();
	const tokens = [];
	let start = 0;
	let previousTop = -Infinity;
	for (const rect of rects) {
		// One fragment per line. Leave split runs and columns to the word path.
		if (rect.top <= previousTop || start >= node.length) return null;
		previousTop = rect.top;
		let end = start;
		let limit = node.length;
		// Probe one character at a time so a long paragraph doesn't allocate
		// a list of every remaining line at each step of the binary search.
		while (end < limit) {
			const middle = Math.floor((end + limit) / 2);
			range.setStart(node, middle);
			range.setEnd(node, middle + 1);
			if (range.getBoundingClientRect().top === rect.top) end = middle + 1;
			else limit = middle;
		}

		// A collapsed space may be assigned to either side of a soft break.
		const text = node.data.slice(start, end).trimEnd();
		// A punctuation-only line can inherit mirroring from a neighboring RTL run.
		if (
			!/[\p{Script=Latin}\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ||
			Math.abs(ctx.measureText(text).width - rect.width) > 1 / 64
		)
			return null;
		tokens.push({text, rect, mirror: false});
		start = end;
		if (node.data[start] === ' ') start++;
	}

	return start === node.length ? tokens : null;
};

export const drawText = ({
	gradient,
	textMeasurement,
	rootElement,
	span,
	logLevel,
	onlyBackgroundClipText,
	parentRect,
	scale,
}: {
	gradient: TextGradient | null;
	textMeasurement: TextMeasurement;
	rootElement: Element;
	span: HTMLSpanElement;
	logLevel: LogLevel;
	parentRect: DOMRect;
	scale: number;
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
		} = computedStyle;
		const isVertical = writingMode !== 'horizontal-tb';
		if (isVertical) {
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

		let originalText: string | null = null;
		let hasMutatedText = false;

		try {
			const fontSizePx = parseFloat(fontSize);

			contextToDraw.font = `${fontStyle} ${fontWeight} ${fontSizePx}px ${fontFamily}`;
			contextToDraw.fontVariantCaps = fontVariantCaps as CanvasFontVariantCaps;
			contextToDraw.fontKerning = fontKerning as CanvasFontKerning;
			contextToDraw.fontStretch = getCanvasFontStretch(fontStretch);
			// Chromium serializes the CSS keywords in lowercase, but the
			// canvas setter silently ignores values outside its camel-case enum.
			contextToDraw.textRendering =
				canvasTextRendering[textRendering.toLowerCase()] ?? 'auto';
			contextToDraw.fillStyle =
				// If text is being applied with backgroundClipText, we need to use a solid color otherwise it won't get
				// applied in canvas
				onlyBackgroundClipText || gradient
					? 'black'
					: // -webkit-text-fill-color overrides color, and defaults to the value of `color`
						webkitTextFillColor;
			contextToDraw.letterSpacing = letterSpacing;
			contextToDraw.wordSpacing = wordSpacing;

			const {before, after} = getTextDecorations({
				computedStyle,
				onlyBackgroundClipText,
				span,
			});

			const isChromium = /Chrome\/|Chromium\//.test(
				span.ownerDocument.defaultView?.navigator.userAgent ?? '',
			);
			const strokeWidth = parseFloat(webkitTextStrokeWidth);
			const hasStroke = strokeWidth > 0;
			if (hasStroke) {
				contextToDraw.strokeStyle = webkitTextStrokeColor;
				contextToDraw.lineWidth = strokeWidth;
				// Chromium clips acute text joins at a miter limit of 4. The canvas
				// default of 10 leaves long spikes on glyphs such as V and W.
				if (isChromium) contextToDraw.miterLimit = 4;
			}

			const isRTL = direction === 'rtl';
			contextToDraw.textAlign = isRTL ? 'right' : 'left';
			contextToDraw.textBaseline = 'alphabetic';

			originalText = span.textContent;
			let transformedText = originalText;
			if (textTransform && textTransform !== 'none') {
				// innerText applies CSS casing using the inherited language and word
				// boundaries. A hidden measurement span would return an empty string.
				span.style.setProperty('visibility', 'visible', 'important');
				try {
					transformedText = span.innerText;
				} finally {
					span.style.removeProperty('visibility');
				}
			}

			span.textContent = ellipsizePlainSingleLine(span, transformedText);
			hasMutatedText = true;

			// Keep kerning across spaces. Measuring each word separately can round
			// its origin even without a transform.
			const caption = span.textContent;
			let lines: ReturnType<typeof measureLines> = null;
			let lineMetrics: TextMetrics | null = null;
			if (
				isChromium &&
				!before.length &&
				!after.length &&
				computedStyle.display === 'inline' &&
				(isRTL
					? isRtlCaption(caption, span)
					: // Punctuation alone can inherit RTL ordering from adjacent runs
						// even when the span's computed direction is LTR.
						/[0-9\p{Script=Latin}]/u.test(caption) &&
						// Limit currency signs to common LTR prices. Some signs (؋)
						// are strong RTL characters. Latin letters with accents and
						// common quote and dash forms can share a left-to-right run.
						/^[\x20-\x7e\p{Script=Latin}\u0300-\u036f¢£¥€¡¿«»‘’“”–—…]+$/u.test(
							caption,
						)) &&
				// Let the word path handle whitespace collapsed by CSS.
				!/^ | $| {2}/.test(caption) &&
				computedStyle.textAlign !== 'justify' &&
				computedStyle.textAlignLast !== 'justify'
			) {
				const range = span.ownerDocument.createRange();
				range.selectNodeContents(span);
				const fragments = range.getClientRects();
				const priorDirection = contextToDraw.direction;
				if (isRTL) contextToDraw.direction = 'rtl';
				if (fontKerning === 'auto') contextToDraw.fontKerning = 'normal';
				if (fragments.length === 1 && !hasOverride(span, fragments[0], isRTL)) {
					const rect = fragments[0];
					const metrics = contextToDraw.measureText(caption);
					// Blink stores layout widths in 1/64 CSS pixel units.
					if (Math.abs(metrics.width - rect.width) <= 1 / 64) {
						lineMetrics = metrics;
						lines = [{text: caption, rect, mirror: false}];
					}
				} else if (
					fragments.length > 1 &&
					span.firstChild instanceof Text &&
					computedStyle.whiteSpace === 'normal' &&
					!hasOverride(span, fragments[0], isRTL)
				) {
					lines =
						isRTL && /[\p{Script=Latin}\p{Number}]/u.test(caption)
							? measureBidiRuns(span.firstChild, contextToDraw)
							: measureLines(span.firstChild, fragments, contextToDraw);
				}

				// Anchor intact RTL lines to their measured left edge. Reconstructing
				// it from the rounded right edge shifts some glyphs by one pixel.
				if (lines && isRTL) contextToDraw.textAlign = 'left';
				else if (isRTL) contextToDraw.direction = priorDirection;
				if (!lines && fontKerning === 'auto')
					contextToDraw.fontKerning = 'auto';
			}

			const {tokens, decorationTokens, wordEnds} = lines
				? {tokens: lines, decorationTokens: [], wordEnds: null}
				: findWords(span);

			const textShadows = parseTextShadow(textShadowValue);
			// Computed colors serialize alpha as rgba() or with a slash in CSS Color 4.
			const translucentFill =
				webkitTextFillColor.startsWith('rgba(') ||
				webkitTextFillColor.includes('/');

			// Shadow offset/blur ignore the CTM (unlike fillText), so apply it manually.
			const ctm = contextToDraw.getTransform();
			const blurScale = Math.hypot(ctm.a, ctm.b);
			const shadowOnlyOffset = 100000;

			const {strokeFirst} = parsePaintOrder(paintOrder);
			const measurements =
				lineMetrics && caption === originalText
					? lineMetrics
					: contextToDraw.measureText(originalText);
			const {fontBoundingBoxDescent, fontBoundingBoxAscent} = measurements;
			const fontHeight = fontBoundingBoxAscent + fontBoundingBoxDescent;

			type Token = (typeof tokens)[number];
			const {layerTop} = textMeasurement;
			// A fractional scale or translated origin can put a baseline halfway between device pixels.
			// Resolve the baseline in device space before subtracting that origin.
			const m =
				layerTop !== null &&
				scale > 1 &&
				(layerTop !== 0 || !Number.isInteger(scale))
					? contextToDraw.getTransform()
					: null;
			// Chrome rasterizes a scrolled layer before applying its device-pixel
			// displacement. Restore its unscrolled origin for baseline rounding.
			let scrollOrigin = 0;
			if (m && !Number.isInteger(scale)) {
				for (
					let node = span.parentElement;
					node && !node.hasAttribute('data-remotion-scaffold');
					node = node.parentElement
				) {
					const offset = getScrollOffset(node, 'vertical');
					if (!offset || !scrollMovesElement(span, node, 'vertical')) continue;
					scrollOrigin =
						(snapTextOffset(node.getBoundingClientRect().top) - offset) * scale;
					break;
				}
			}
			// Negative half pixels round away from zero at the layer origin.

			const scrollDeviceY =
				Math.sign(scrollOrigin) * Math.round(Math.abs(scrollOrigin));
			// Round in the unscrolled layer, then move the snapped baseline.
			// Otherwise a half-pixel baseline jumps as scrollTop crosses an integer.
			const snapUnitBaseline =
				!textMeasurement.preserveBaseline &&
				layerTop === null &&
				isChromium &&
				scale === 1 &&
				ctm.a === 1 &&
				ctm.d === 1 &&
				ctm.b === 0 &&
				ctm.c === 0;
			// Opposing fractional scrollers can cancel while both still disable
			// transform snapping. Keep that distinction from a stationary layer.
			let fractionalScroll: number | null = null;
			if (snapUnitBaseline) {
				for (let node = span.parentElement; node; node = node.parentElement) {
					const offset = getScrollOffset(node, 'vertical');
					if (
						!Number.isInteger(offset) &&
						scrollMovesElement(span, node, 'vertical')
					) {
						fractionalScroll = (fractionalScroll ?? 0) + offset;
					}

					if (node === rootElement) break;
				}
			}

			const scrollY = fractionalScroll ?? 0;
			const baseline = (token: {rect: DOMRect}) => {
				const y =
					token.rect.top +
					fontBoundingBoxAscent +
					(token.rect.height - fontHeight) / 2;
				const localY =
					(layerTop === null ? y : snapTextOffset(y - layerTop) + layerTop) -
					parentRect.y;
				if (m && m.d === scale && m.b === 0 && m.c === 0 && m.a === scale) {
					// Text clips already have their own device-aligned mask surface.
					if (
						!onlyBackgroundClipText &&
						textMeasurement.pivotY !== null &&
						layerTop !== null
					) {
						// Quantize the distance from the pivot before adding the surface translation.
						const local = snapTextOffset(y - layerTop);
						return (
							Math.round(Math.fround(local * scale)) / scale +
							layerTop -
							parentRect.y
						);
					}

					const device = localY * scale + m.f;
					// Round at canvas float precision in the original device space.
					// Subtracting a fractional cutout can otherwise shift exact half pixels.
					const origin = Math.round(parentRect.y * scale);
					return (
						(Math.round(Math.fround(device + origin - scrollOrigin)) +
							scrollDeviceY -
							origin -
							m.f) /
						scale
					);
				}

				// Chromium snaps the CSS baseline even for large glyphs.
				// A translated layer already snapped localY before applying the
				// CSS translation. Snapping again would discard fractional motion.
				if (snapUnitBaseline) {
					// A 3D ancestor or fractional scroll disables transform snapping.
					// Snap the local baseline before moving it with the child.
					const {individualY} = textMeasurement;
					if (
						(textMeasurement.disableTextSnap || fractionalScroll !== null) &&
						(individualY !== 0 || !Number.isInteger(ctm.f))
					)
						return (
							snapTextOffset(y + scrollY - individualY) +
							individualY -
							scrollY -
							parentRect.y
						);
					// Restore the layout origin before rounding. A fractional cutout
					// carries the outer translation of an opacity layer.
					return (
						Math.round(y + scrollY + ctm.f) - scrollY - ctm.f - parentRect.y
					);
				}

				return localY;
			};

			// Solid and double underlines are continuous across words. Drawing the fractional
			// ends of adjacent words separately leaves seams at the shared edges.
			let underlines: {rect: DOMRect}[] = decorationTokens;
			if (
				before.length &&
				before.every(
					(line) => line.style === 'solid' || line.style === 'double',
				)
			) {
				const range = span.ownerDocument.createRange();
				range.selectNodeContents(span);
				underlines = Array.from(range.getClientRects(), (rect) => ({rect}));
			}

			const drawDecorations = (textDecorations: typeof before) => {
				if (!textDecorations.length) return;
				const fragments =
					textDecorations === before ? underlines : decorationTokens;
				for (const token of fragments) {
					drawTextDecoration({
						contextToDraw,
						fontSizePx,
						measurements,
						parentRect,
						textDecorations,
						token,
						y: baseline(token),
					});
				}
			};

			const originalDirection = contextToDraw.direction;
			const paint = (token: Token, stroke: boolean) => {
				const x =
					(isRTL && !lines ? token.rect.right : token.rect.left) - parentRect.x;
				const unspaced = 'unspaced' in token && token.unspaced;
				const spacing = unspaced ? contextToDraw.letterSpacing : null;
				if (unspaced) contextToDraw.letterSpacing = '0px';
				const ltr = 'ltr' in token && token.ltr;
				if (ltr) contextToDraw.direction = 'ltr';
				else if (token.mirror) contextToDraw.direction = 'rtl';
				if (stroke) contextToDraw.strokeText(token.text, x, baseline(token));
				else contextToDraw.fillText(token.text, x, baseline(token));
				if (spacing !== null) contextToDraw.letterSpacing = spacing;
				if (ltr || token.mirror) contextToDraw.direction = originalDirection;
			};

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
				// CSS shadows use glyph coverage even when the text fill is transparent.
				if (before.length || translucentFill) contextToDraw.fillStyle = 'black';
				contextToDraw.shadowColor = shadow.color;
				contextToDraw.shadowBlur = shadow.blurRadius * blurScale;
				contextToDraw.shadowOffsetX =
					shadow.offsetX * ctm.a + shadow.offsetY * ctm.c + shadowOnlyOffset;
				contextToDraw.shadowOffsetY =
					shadow.offsetX * ctm.b + shadow.offsetY * ctm.d;
				drawDecorations(before);
				for (const token of tokens) paint(token, false);

				contextToDraw.restore();
			}

			// Reset shadow and draw the actual text on top
			contextToDraw.shadowColor = 'transparent';
			contextToDraw.shadowBlur = 0;
			contextToDraw.shadowOffsetX = 0;
			contextToDraw.shadowOffsetY = 0;

			// Negative letter spacing can place a later token's line underneath
			// an earlier glyph. Finish the entire underline pass before painting ink.
			drawDecorations(before);
			// A later outline can cover neighboring glyphs. Complete each
			// paint pass across the word, even when its glyphs are positioned separately.
			let start = 0;
			for (let word = 0; start < tokens.length; word++) {
				const end = wordEnds ? wordEnds[word] : start + 1;
				if (hasStroke)
					for (let i = start; i < end; i++) paint(tokens[i], strokeFirst);
				for (let i = start; i < end; i++)
					paint(tokens[i], hasStroke && !strokeFirst);
				start = end;
			}

			drawDecorations(after);
		} finally {
			if (hasMutatedText) {
				span.textContent = originalText;
			}

			contextToDraw.restore();
		}
	};

	return gradient ? withTextGradient(drawFn, gradient) : drawFn;
};
