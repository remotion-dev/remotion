import {expect, test} from 'bun:test';
import {parseSrt} from '../parse-srt';
import {serializeSrt} from '../serialize-srt';

const input = `
1
00:00:00,000 --> 00:00:02,500
Welcome to the Example Subtitle File!

2
00:00:03,000 --> 00:00:06,000
This is a demonstration of SRT subtitles.

3
00:00:07,000 --> 00:00:10,500
You can use SRT files to add subtitles to your videos.

`.trim();

test('Should create captions', () => {
	const {captions} = parseSrt({input});
	expect(captions).toEqual([
		{
			confidence: 1,
			endMs: 2500,
			startMs: 0,
			text: 'Welcome to the Example Subtitle File!',
			timestampMs: 1250,
		},
		{
			confidence: 1,
			endMs: 6000,
			startMs: 3000,
			text: 'This is a demonstration of SRT subtitles.',
			timestampMs: 4500,
		},
		{
			confidence: 1,
			endMs: 10500,
			startMs: 7000,
			text: 'You can use SRT files to add subtitles to your videos.',
			timestampMs: 8750,
		},
	]);

	const serialized = serializeSrt({lines: captions.map((c) => [c])});
	expect(serialized).toEqual(input);
});

test.each(['Left --> right\nAnother line', '00:00:03,000 --> 00:00:04,000'])(
	'Keeps arrows in SRT caption text: %s',
	(text) => {
		const srt = `1\n00:00:00,000 --> 00:00:01,000\n${text}`;
		const {captions} = parseSrt({input: srt});

		expect(captions).toHaveLength(1);
		expect(captions[0].text).toBe(text);
		expect(serializeSrt({lines: [captions]})).toBe(srt);
	},
);

test('Preserves exact milliseconds when parsing and serializing SRT', () => {
	const srt = '1\n00:00:01,001 --> 00:00:01,003\nHello';
	const {captions} = parseSrt({input: srt});

	expect(captions[0]).toMatchObject({
		startMs: 1001,
		endMs: 1003,
		timestampMs: 1002,
	});
	expect(serializeSrt({lines: [captions]})).toBe(srt);
});

test('Should start a new SRT cue after a forced page break', () => {
	const serialized = serializeSrt({
		lines: [
			[
				{
					text: 'First line',
					startMs: 0,
					endMs: 500,
					timestampMs: 250,
					confidence: 1,
					pageBreakAfter: true,
				},
				{
					text: 'Second line',
					startMs: 500,
					endMs: 1000,
					timestampMs: 750,
					confidence: 1,
				},
			],
		],
	});

	expect(serialized).toBe(
		'1\n00:00:00,000 --> 00:00:00,500\nFirst line\n\n2\n00:00:00,500 --> 00:00:01,000\nSecond line',
	);
});

test('Should parse CRLF and dot timestamps with leading blank lines', () => {
	const srt = '\r\n  \r\n1\r\n00:00:00.000 --> 00:00:01.500\r\nHello\r\n';
	const {captions} = parseSrt({input: srt});

	expect(captions).toEqual([
		{
			confidence: 1,
			endMs: 1500,
			startMs: 0,
			text: 'Hello',
			timestampMs: 750,
		},
	]);
});

test('Keeps a numeric line followed by an arrow line inside the cue text', () => {
	const srt = '1\n00:00:01,234 --> 00:00:02,050\n2026\nDubai --> London';
	const {captions} = parseSrt({input: srt});

	expect(captions).toHaveLength(1);
	expect(captions[0]).toMatchObject({
		startMs: 1234,
		endMs: 2050,
		text: '2026\nDubai --> London',
	});
	expect(serializeSrt({lines: [captions]})).toBe(srt);
});

test('Keeps a numeric line followed by a timestamp-looking line inside the cue text', () => {
	const srt =
		'1\n00:00:01,234 --> 00:00:02,050\n2026\n00:00:10,000 --> 00:00:11,000';
	const {captions} = parseSrt({input: srt});

	expect(captions).toHaveLength(1);
	expect(captions[0].text).toBe('2026\n00:00:10,000 --> 00:00:11,000');
});

test('Should split cues that follow each other without a blank line', () => {
	const srt =
		'1\n00:00:00,000 --> 00:00:01,000\nFirst\n2\n00:00:02,000 --> 00:00:03,000\nSecond';
	const {captions} = parseSrt({input: srt});

	expect(captions).toHaveLength(2);
	expect(captions[0].text).toBe('First');
	expect(captions[1].text).toBe('Second');
});
