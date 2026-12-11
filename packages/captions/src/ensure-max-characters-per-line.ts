import type {Caption} from './caption';

// Count user-perceived characters (grapheme clusters), not UTF-16 code
// units. Scripts like Bengali combine several code units into one
// visible character ("বাংলাদেশ" is 8 code units but 4 graphemes), and
// emoji can be longer still, so `text.length` breaks lines too early.
const segmenter =
	typeof Intl !== 'undefined' && 'Segmenter' in Intl
		? new Intl.Segmenter(undefined, {granularity: 'grapheme'})
		: null;

const countCharacters = (text: string): number => {
	if (segmenter === null) {
		return [...text].length;
	}

	let count = 0;
	for (const _segment of segmenter.segment(text)) {
		count++;
	}

	return count;
};

const splitWords = (inputCaptions: Caption[]): Caption[] => {
	const captions: Caption[] = [];

	for (let i = 0; i < inputCaptions.length; i++) {
		const w = inputCaptions[i];
		const words = w.text.split(' ').filter(Boolean);

		for (let j = 0; j < words.length; j++) {
			const word = words[j];
			captions.push({
				text: ` ${word}`,
				startMs: w.startMs,
				endMs: w.endMs,
				confidence: w.confidence,
				timestampMs: w.timestampMs,
				...(j === words.length - 1 && w.pageBreakAfter
					? {pageBreakAfter: true}
					: {}),
			});
		}
	}

	return captions;
};

export type EnsureMaxCharactersPerLineInput = {
	captions: Caption[];
	maxCharsPerLine: number;
};

export type EnsureMaxCharactersPerLineOutput = {segments: Caption[][]};

export const ensureMaxCharactersPerLine = ({
	captions,
	maxCharsPerLine,
}: EnsureMaxCharactersPerLineInput): EnsureMaxCharactersPerLineOutput => {
	const splitted = splitWords(captions);

	const segments: Caption[][] = [];
	let currentSegment: Caption[] = [];

	for (let i = 0; i < splitted.length; i++) {
		const w = splitted[i] as Caption;
		const remainingWords = splitted.slice(i + 1);
		const filledCharactersInLine = currentSegment
			.map((s) => countCharacters(s.text))
			.reduce((a, b) => a + b, 0);

		const preventOrphanWord =
			remainingWords.length < 4 &&
			remainingWords.length > 1 &&
			filledCharactersInLine > maxCharsPerLine / 2;

		if (
			currentSegment.length > 0 &&
			(filledCharactersInLine + countCharacters(w.text) >
				maxCharsPerLine ||
				preventOrphanWord)
		) {
			segments.push(currentSegment);
			currentSegment = [];
		}

		currentSegment.push(w);
		if (w.pageBreakAfter && i < splitted.length - 1) {
			segments.push(currentSegment);
			currentSegment = [];
		}
	}

	if (currentSegment.length > 0) {
		segments.push(currentSegment);
	}

	return {segments};
};
