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

test.each([
	'Left --> right\nAnother line',
	'00:00:03,000 --> 00:00:04,000',
	'2026\nDubai --> London',
	'2026\n00:00:10,000 --> 00:00:11,000',
])('Keeps arrows in SRT caption text: %s', (text) => {
	const srt = `1\n00:00:00,000 --> 00:00:01,000\n${text}`;
	const {captions} = parseSrt({input: srt});

	expect(captions).toHaveLength(1);
	expect(captions[0].text).toBe(text);
	expect(serializeSrt({lines: [captions]})).toBe(srt);
});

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
