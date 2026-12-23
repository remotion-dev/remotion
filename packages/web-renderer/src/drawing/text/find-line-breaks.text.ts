import {cjk} from './cjk';
type Token = {
	text: string;
	rect: DOMRect;
	mirror: boolean;
};

const wordSegmenter = new Intl.Segmenter('en', {granularity: 'word'});
const graphemeSegmenter = new Intl.Segmenter('en', {granularity: 'grapheme'});

export const ellipsizePlainSingleLine = (
	span: HTMLSpanElement,
	text: string,
): string => {
	const owner = span.parentElement;
	if (!owner || owner.childNodes.length !== 1 || owner.firstChild !== span) {
		return text;
	}

	const style = getComputedStyle(owner);
	if (
		style.textOverflow !== 'ellipsis' ||
		style.whiteSpace !== 'nowrap' ||
		!['hidden', 'clip'].includes(style.overflowX) ||
		style.direction !== 'ltr' ||
		style.writingMode !== 'horizontal-tb' ||
		!['left', 'start'].includes(style.textAlign) ||
		style.textIndent !== '0px' ||
		!['normal', 'isolate'].includes(style.unicodeBidi) ||
		!['block', 'inline-block'].includes(style.display) ||
		!/^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u.test(text) ||
		/[\u202a-\u202e\u2066-\u2069\u00ad]/u.test(text)
	) {
		return text;
	}

	const bounds = owner.getBoundingClientRect();
	const end =
		bounds.right -
		parseFloat(style.borderRightWidth) -
		parseFloat(style.paddingRight);
	const start =
		bounds.left +
		parseFloat(style.borderLeftWidth) +
		parseFloat(style.paddingLeft);
	const range = document.createRange();
	const originalText = span.textContent;

	try {
		const measure = (candidate: string) => {
			span.textContent = candidate;
			range.selectNodeContents(span);
			const rect = range.getBoundingClientRect();
			const current = owner.getBoundingClientRect();
			// Changing text can resize a flex item; stop if its bounds change.
			if (
				current.left !== bounds.left ||
				current.right !== bounds.right ||
				current.top !== bounds.top ||
				current.bottom !== bounds.bottom
			) {
				return null;
			}

			return rect;
		};

		const full = measure(text);
		if (!full || full.right <= end) {
			return text;
		}

		const ellipsis = measure('\u2026');
		if (!ellipsis || ellipsis.left < start || ellipsis.right > end) {
			return text;
		}

		const ends = [
			0,
			...Array.from(
				graphemeSegmenter.segment(text),
				({index, segment}) => index + segment.length,
			),
		];
		if (ends.length < 2) {
			return text;
		}

		// Keep the first character when even one character plus the ellipsis cannot fit.
		const first = measure(`${text.slice(0, ends[1])}\u2026`);
		if (!first || first.right > end) {
			return text;
		}

		let low = 1;
		let high = ends.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			const candidate = measure(`${text.slice(0, ends[middle])}\u2026`);
			if (!candidate) {
				return text;
			}

			if (candidate.right <= end) {
				low = middle;
			} else {
				high = middle - 1;
			}
		}

		return `${text.slice(0, ends[low])}\u2026`;
	} finally {
		span.textContent = originalText;
	}
};

// Canvas resolves each token independently. The caret moves left across
// mirrored punctuation in an RTL run, even inside an LTR paragraph.
export const caretMovesLeft = (node: Node, index: number, text: string) => {
	const caret = document.createRange();
	caret.setStart(node, index);
	caret.collapse(true);
	const start = caret.getBoundingClientRect().left;
	caret.setStart(node, index + text.length);
	caret.collapse(true);

	return caret.getBoundingClientRect().left < start;
};

const shouldMirror = (node: Node, index: number, text: string) =>
	/^\p{Bidi_Mirrored}$/u.test(text) && caretMovesLeft(node, index, text);

// A word segment can include both CJK and joining scripts, for example
// a Japanese identifier followed by an underscore and Arabic text.
const bidiControl = /\p{Bidi_Control}/u;

function* splitCjk(segment: string) {
	// Each fillText call starts a new bidi context. Keep directional
	// controls and the rest of the word in the same shaping run.
	if (bidiControl.test(segment)) {
		yield {index: 0, segment};
		return;
	}

	let start = 0;
	for (const part of graphemeSegmenter.segment(segment)) {
		if (!cjk.test(part.segment)) continue;
		if (start < part.index)
			yield {index: start, segment: segment.slice(start, part.index)};
		yield part;
		start = part.index + part.segment.length;
	}

	if (start < segment.length)
		yield {index: start, segment: segment.slice(start)};
}

// Temporary word spans can change Korean line breaks. Measure the intact
// text run, including punctuation, before painting its individual tokens.
const measureCjk = (node: Text, segments: Intl.SegmentData[]) => {
	const range = node.ownerDocument.createRange();
	const style = getComputedStyle(node.parentElement!);
	const justified =
		style.textAlign === 'justify' || style.textAlignLast === 'justify';
	const tokens: Token[] = [];
	const decorationTokens: Token[] = [];
	const wordEnds: number[] = [];
	const lines = Array.from(node.parentElement!.getClientRects());
	const lineFor = (fragment: DOMRect) => {
		// Flex and grid items have one box even when their text wraps.
		if (lines.length <= 1)
			return style.display === 'inline' || style.whiteSpace === 'nowrap'
				? 0
				: fragment.top;
		const distance = (line: DOMRect) =>
			Math.abs(line.top + line.bottom - fragment.top - fragment.bottom);
		return lines.reduce((nearest, line) =>
			distance(line) < distance(nearest) ? line : nearest,
		);
	};

	for (const {index, segment} of segments) {
		const wordStart = tokens.length;
		// Retain each whole word fragment for decoration. Drawing a dashed
		// underline per grapheme would restart its phase at every character.
		range.setStart(node, index);
		range.setEnd(node, index + segment.length);
		for (const rect of range.getClientRects())
			decorationTokens.push({text: segment, rect, mirror: false});
		for (const part of splitCjk(segment)) {
			range.setStart(node, index + part.index);
			range.setEnd(node, index + part.index + part.segment.length);
			// A preserved directional word can span lines even when it contains CJK.
			if (
				(!cjk.test(part.segment) || bidiControl.test(part.segment)) &&
				part.segment.trim()
			) {
				// Tight line heights can make neighboring lines overlap. Compare
				// their line boxes instead of intersecting the glyph rectangles.
				const rects = Array.from(range.getClientRects()).filter(
					(r) => r.height > 0,
				);
				if (rects.length > 1) {
					if (rects.some((r) => lineFor(r) !== lineFor(rects[0]))) return null;
				}
			}

			const rect = range.getBoundingClientRect();
			const last = tokens.at(-1);
			const previous = last?.rect;
			// Drawing common punctuation in isolation can pick a different fallback
			// font from the preceding kana. Keep a contiguous closing mark in that
			// shaping run, but never move a mark across a line break or a gap.
			if (
				last &&
				previous &&
				/^[。、]$/u.test(part.segment) &&
				/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(last.text) &&
				previous.top === rect.top &&
				previous.right === rect.left
			) {
				tokens[tokens.length - 1] = {
					text: last.text + part.segment,
					mirror: false,
					rect: new DOMRect(
						previous.x,
						previous.y,
						rect.right - previous.left,
						previous.height,
					),
				};
				continue;
			}

			// Firefox can report the fallback font's height for the range,
			// even though the inline line box uses the primary font's metrics.
			if (
				!justified &&
				style.display === 'inline' &&
				lines.length > 1 &&
				Math.abs(lines[0].height - rect.height) >= 1
			)
				return null;
			// WebKit can round adjacent range bounds outwards to whole pixels.
			// Keep word positioning if those bounds overlap by a full pixel
			// and there are no justification gaps to reproduce.
			if (
				!justified &&
				previous &&
				previous.top === rect.top &&
				previous.right - rect.left >= 1
			)
				return null;
			// Paint each line separately, even if a word spans the break.
			if (
				tokens.length > wordStart &&
				previous &&
				lineFor(previous) !== lineFor(rect)
			)
				wordEnds.push(tokens.length);
			tokens.push({
				text: part.segment,
				rect,
				mirror: shouldMirror(node, index + part.index, part.segment),
			});
		}

		if (tokens.length > wordStart) wordEnds.push(tokens.length);
	}

	return {tokens, decorationTokens, wordEnds};
};

export const findWords = (span: HTMLSpanElement) => {
	const originalText = span.textContent;
	const segments = Array.from(wordSegmenter.segment(originalText));
	const node = span.firstChild;
	if (
		node instanceof Text &&
		node === span.lastChild &&
		cjk.test(originalText)
	) {
		const measured = measureCjk(node, segments);
		if (measured) return measured;
	}

	const tokens: Token[] = [];

	try {
		for (const {index, segment} of segments) {
			const wordsBeforeText = originalText.slice(0, index);
			const wordsAfterText = originalText.slice(index + segment.length);

			const beforeNode = document.createTextNode(wordsBeforeText);
			const afterNode = document.createTextNode(wordsAfterText);
			const interstitialNode = document.createElement('span');
			interstitialNode.textContent = segment;
			span.textContent = '';
			span.appendChild(beforeNode);
			span.appendChild(interstitialNode);
			span.appendChild(afterNode);

			const rects = Array.from(interstitialNode.getClientRects());
			const wraps = rects.some((rect) => rect.top !== rects[0].top);
			if (wraps) {
				const textNode = interstitialNode.firstChild!;
				const range = document.createRange();
				let lineStart = 0;
				let lineTop: number | null = null;

				for (const {
					index: graphemeIndex,
					segment: grapheme,
				} of graphemeSegmenter.segment(segment)) {
					range.setStart(textNode, graphemeIndex);
					range.setEnd(textNode, graphemeIndex + grapheme.length);
					const rect = range.getBoundingClientRect();

					if (lineTop !== null && rect.top !== lineTop) {
						range.setStart(textNode, lineStart);
						range.setEnd(textNode, graphemeIndex);
						tokens.push({
							text: segment.slice(lineStart, graphemeIndex),
							mirror: false,
							rect: range.getBoundingClientRect(),
						});
						lineStart = graphemeIndex;
					}

					lineTop = rect.top;
				}

				range.setStart(textNode, lineStart);
				range.setEnd(textNode, segment.length);
				tokens.push({
					text: segment.slice(lineStart),
					mirror: false,
					rect: range.getBoundingClientRect(),
				});
			} else {
				tokens.push({
					text: segment,
					mirror: shouldMirror(interstitialNode.firstChild!, 0, segment),
					rect: interstitialNode.getBoundingClientRect(),
				});
			}
		}
	} finally {
		span.textContent = originalText;
	}

	return {tokens, decorationTokens: tokens, wordEnds: null};
};
