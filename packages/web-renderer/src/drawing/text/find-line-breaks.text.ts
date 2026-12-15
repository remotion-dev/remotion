type Token = {
	text: string;
	rect: DOMRect;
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

const cjk =
	/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Script=Hangul}]/u;

// Temporary word spans can change Korean line breaks. Measure the intact
// text run, including punctuation, before painting its individual tokens.
const measureCjk = (
	node: Text,
	segments: Intl.SegmentData[],
): Token[] | null => {
	const range = node.ownerDocument.createRange();
	const style = getComputedStyle(node.parentElement!);
	const justified =
		style.textAlign === 'justify' || style.textAlignLast === 'justify';
	const tokens: Token[] = [];
	for (const {index, segment} of segments) {
		// Justification can add gaps inside a CJK word. Keep other scripts
		// together so canvas can still shape ligatures and joining glyphs.
		if (cjk.test(segment)) {
			for (const part of graphemeSegmenter.segment(segment)) {
				range.setStart(node, index + part.index);
				range.setEnd(node, index + part.index + part.segment.length);
				const rect = range.getBoundingClientRect();
				// WebKit can round adjacent range bounds outwards to whole pixels.
				// Keep word positioning if those bounds overlap by a full pixel
				// and there are no justification gaps to reproduce.
				const previous = tokens.at(-1)?.rect;
				if (
					!justified &&
					previous &&
					previous.top === rect.top &&
					previous.right - rect.left >= 1
				)
					return null;
				tokens.push({text: part.segment, rect});
			}
		} else {
			range.setStart(node, index);
			range.setEnd(node, index + segment.length);
			// Leave wrapped non-CJK words to the line-fragment logic below.
			if (segment.trim() && range.getClientRects().length > 1) return null;
			tokens.push({text: segment, rect: range.getBoundingClientRect()});
		}
	}

	return tokens;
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
					rect: range.getBoundingClientRect(),
				});
			} else {
				tokens.push({
					text: segment,
					rect: interstitialNode.getBoundingClientRect(),
				});
			}
		}
	} finally {
		span.textContent = originalText;
	}

	return tokens;
};
