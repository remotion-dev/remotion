import type {Caption} from './caption';

const hanOrKana = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;

export type TikTokToken = {
	text: string;
	fromMs: number;
	toMs: number;
	pageBreakAfter?: boolean;
};

export type TikTokPage = {
	text: string;
	startMs: number;
	tokens: TikTokToken[];
	durationMs: number;
};

export type CreateTikTokStyleCaptionsInput = {
	captions: Caption[];
	combineTokensWithinMilliseconds: number;
	breakOnSilenceAfterMilliseconds?: number;
	maxWordsPerPage?: number;
};

export type CreateTikTokStyleCaptionsOutput = {
	pages: TikTokPage[];
};

export const createTikTokStyleCaptions = ({
	captions,
	combineTokensWithinMilliseconds,
	breakOnSilenceAfterMilliseconds,
	maxWordsPerPage,
}: CreateTikTokStyleCaptionsInput): CreateTikTokStyleCaptionsOutput => {
	const tikTokStyleCaptions: TikTokPage[] = [];
	let currentText = '';
	let currentTokens: TikTokToken[] = [];
	let currentFrom = 0;
	let currentTo = 0;

	const wordStarts = new Set<number>();
	if (
		typeof Intl !== 'undefined' &&
		typeof Intl.Segmenter === 'function' &&
		captions.some(({text}) => hanOrKana.test(text))
	) {
		const transcript = captions
			.map(({text, pageBreakAfter}) => (pageBreakAfter ? text + '\n' : text))
			.join('');
		const locale = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(transcript)
			? 'ja'
			: 'zh';
		const segmenter = new Intl.Segmenter(locale, {granularity: 'word'});
		let previousWordHasHanOrKana = false;
		for (const {segment, index, isWordLike} of segmenter.segment(transcript)) {
			if (!isWordLike) {
				continue;
			}

			const hasHanOrKana = hanOrKana.test(segment);
			if (hasHanOrKana || previousWordHasHanOrKana) {
				let start = index;
				while (start > 0 && /[\p{Ps}\p{Pi}]/u.test(transcript[start - 1])) {
					start--;
				}

				wordStarts.add(start);
			}

			previousWordHasHanOrKana = hasHanOrKana;
		}
	}

	const add = () => {
		const text = currentText.endsWith('\n')
			? currentText.slice(0, -1)
			: currentText;
		tikTokStyleCaptions.push({
			text: text.trimStart(),
			startMs: currentFrom,
			tokens: currentTokens,
			durationMs: Infinity,
		});
		if (tikTokStyleCaptions.length > 1) {
			tikTokStyleCaptions[tikTokStyleCaptions.length - 2].durationMs =
				currentFrom -
				tikTokStyleCaptions[tikTokStyleCaptions.length - 2].startMs;
		}
	};

	let offset = 0;
	captions.forEach((item, index) => {
		const {text} = item;
		const startsWord =
			text.startsWith(' ') || (text !== '' && wordStarts.has(offset));
		offset += text.length + (item.pageBreakAfter ? 1 : 0);

		const exceedsDuration =
			currentTo - currentFrom > combineTokensWithinMilliseconds;
		// A pause between the previous caption and this one
		const shouldBreakOnSilence =
			breakOnSilenceAfterMilliseconds !== undefined &&
			currentText !== '' &&
			item.startMs - currentTo >= breakOnSilenceAfterMilliseconds;

		const wordCount = currentText.trim()
			? currentText.trim().split(/\s+/).length
			: 0;
		const exceedsWordLimit =
			maxWordsPerPage !== undefined && wordCount >= maxWordsPerPage;

		if (
			startsWord &&
			(exceedsDuration || shouldBreakOnSilence || exceedsWordLimit)
		) {
			if (currentText !== '') {
				add();
			}

			// Start a new sentence
			currentText = text.trimStart();
			currentTokens = [
				{
					text: text.trimStart(),
					fromMs: item.startMs,
					toMs: item.endMs,
					...(item.pageBreakAfter ? {pageBreakAfter: true} : {}),
				},
			].filter((t) => t.text !== '');
			currentFrom = item.startMs;
			currentTo = item.endMs;
		} else {
			// Continuation or start of a new sentence without leading space
			if (currentText === '') {
				// It's the start of the document or after a sentence that started with a space
				currentFrom = item.startMs;
			}

			const textToAppend = text;
			currentText += textToAppend;
			currentText = currentText.trimStart();
			if (text.trim() !== '') {
				currentTokens.push({
					text:
						currentTokens.length === 0 ? currentText.trimStart() : textToAppend,
					fromMs: item.startMs,
					toMs: item.endMs,
					...(item.pageBreakAfter ? {pageBreakAfter: true} : {}),
				});
			}

			currentTo = item.endMs;
		}

		if (item.pageBreakAfter && currentText !== '') {
			add();
			currentText = '';
			currentTokens = [];
		}

		// Ensure the last sentence is added
		if (index === captions.length - 1 && currentText !== '') {
			add();

			tikTokStyleCaptions[tikTokStyleCaptions.length - 1].durationMs =
				currentTo - tikTokStyleCaptions[tikTokStyleCaptions.length - 1].startMs;
		}
	});

	const lastPage = tikTokStyleCaptions[tikTokStyleCaptions.length - 1];
	if (lastPage && lastPage.durationMs === Infinity) {
		lastPage.durationMs = currentTo - lastPage.startMs;
	}

	return {pages: tikTokStyleCaptions};
};
