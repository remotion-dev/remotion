import {expect, test} from 'bun:test';
import {openAiWhisperApiToCaptions} from '../openai-whisper-api-to-captions';

// The `words` array of a verbose_json transcription carries no punctuation,
// while `text` does. Punctuation outside of ASCII must not break the matching.
const toCaptionTexts = (text: string, words: string[]) => {
	return openAiWhisperApiToCaptions({
		transcription: {
			task: 'transcribe',
			text,
			words: words.map((word, i) => ({word, start: i, end: i + 1})),
			duration: words.length,
			language: 'unknown',
		},
	}).captions.map((caption) => caption.text);
};

test('Persian comma and question mark', () => {
	expect(
		toCaptionTexts(' سلام، خوبی؟ من خوبم.', ['سلام', 'خوبی', 'من', 'خوبم']),
	).toEqual([' سلام،', ' خوبی؟', ' من', ' خوبم.']);
});

test('Chinese full-width punctuation', () => {
	expect(
		toCaptionTexts('你好，世界。我们走吧！', ['你好', '世界', '我们', '走吧']),
	).toEqual(['你好，', '世界。', '我们', '走吧！']);
});

test('Japanese ideographic comma', () => {
	expect(toCaptionTexts('こんにちは、世界。', ['こんにちは', '世界'])).toEqual([
		'こんにちは、',
		'世界。',
	]);
});

test('Spanish inverted question and exclamation marks', () => {
	expect(
		toCaptionTexts(' ¿Qué tal? ¡Muy bien!', ['Qué', 'tal', 'Muy', 'bien']),
	).toEqual([' ¿Qué', ' tal?', ' ¡Muy', ' bien!']);
});

test('French guillemets', () => {
	expect(
		toCaptionTexts(' Il a dit « bonjour » hier.', [
			'Il',
			'a',
			'dit',
			'bonjour',
			'hier',
		]),
	).toEqual([' Il', ' a', ' dit', ' « bonjour', ' » hier.']);
});

test('Em dash, ellipsis and curly quotes', () => {
	expect(
		toCaptionTexts(' Well… I was there—and he said “hello”.', [
			'Well',
			'I',
			'was',
			'there',
			'and',
			'he',
			'said',
			'hello',
		]),
	).toEqual([
		' Well…',
		' I',
		' was',
		' there—',
		'and',
		' he',
		' said',
		' “hello”.',
	]);
});

test('Symbols that start the next timed word stay with it', () => {
	expect(toCaptionTexts('30°C', ['30', '°C'])).toEqual(['30', '°C']);
	expect(toCaptionTexts('10–€500', ['10', '€500'])).toEqual(['10–', '€500']);
	expect(toCaptionTexts('10−5', ['10', '−', '5'])).toEqual(['10', '−', '5']);
	expect(toCaptionTexts('Go👍!', ['Go', '👍'])).toEqual(['Go', '👍!']);
});

test('Emoji made of punctuation and a variation selector stay whole', () => {
	expect(toCaptionTexts('Wow‼️ yes', ['Wow', 'yes'])).toEqual([
		'Wow‼️',
		' yes',
	]);
});

test('ASCII symbols are still kept with the word', () => {
	expect(
		toCaptionTexts(' It costs $500, +20%.', ['It', 'costs', '500', '20']),
	).toEqual([' It', ' costs', ' $500,', ' +20%.']);
});
