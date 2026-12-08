import {expect, test} from 'bun:test';
import type {Caption} from '../caption';
import {parseVtt} from '../parse-vtt';
import {serializeVtt} from '../serialize-vtt';

test('Should serialize a basic WebVTT file', () => {
	const lines: Caption[][] = [
		[
			{
				text: 'Welcome to the Example WebVTT File!',
				startMs: 0,
				endMs: 2500,
				timestampMs: 1250,
				confidence: 1,
			},
		],
		[
			{
				text: 'This is a demonstration of WebVTT subtitles.',
				startMs: 3000,
				endMs: 6000,
				timestampMs: 4500,
				confidence: 1,
			},
		],
	];

	expect(serializeVtt({lines})).toBe(
		`WEBVTT

00:00:00.000 --> 00:00:02.500
Welcome to the Example WebVTT File!

00:00:03.000 --> 00:00:06.000
This is a demonstration of WebVTT subtitles.
`,
	);
});

test('Should round-trip parseVtt through serializeVtt', () => {
	const input = `WEBVTT

00:00:00.000 --> 00:00:02.500
Welcome to the Example WebVTT File!

00:00:03.000 --> 00:00:06.000
This is a demonstration of WebVTT subtitles.
`;

	const {captions} = parseVtt({input});
	// Each parsed caption is its own cue, so serialize it as its own line.
	expect(serializeVtt({lines: captions.map((caption) => [caption])})).toBe(
		input,
	);
});

test('Should keep millisecond precision over an hour', () => {
	const lines: Caption[][] = [
		[
			{
				text: 'Late cue',
				startMs: 3600000 + 61000 + 1234,
				endMs: 3600000 + 62000 + 1234,
				timestampMs: null,
				confidence: null,
			},
		],
	];

	expect(serializeVtt({lines})).toContain(
		'01:01:02.234 --> 01:01:03.234',
	);
});

test('Should split cues at pageBreakAfter', () => {
	const lines: Caption[][] = [
		[
			{
				text: 'Hello',
				startMs: 0,
				endMs: 1000,
				timestampMs: 500,
				confidence: 1,
				pageBreakAfter: true,
			},
			{
				text: 'world',
				startMs: 1000,
				endMs: 2000,
				timestampMs: 1500,
				confidence: 1,
			},
		],
	];

	expect(serializeVtt({lines})).toBe(
		`WEBVTT

00:00:00.000 --> 00:00:01.000
Hello

00:00:01.000 --> 00:00:02.000
world
`,
	);
});

test('Should escape arrow tokens and special characters in text', () => {
	const lines: Caption[][] = [
		[
			{
				text: 'a --> b & <i>',
				startMs: 0,
				endMs: 1000,
				timestampMs: 500,
				confidence: 1,
			},
		],
	];

	const serialized = serializeVtt({lines});
	expect(serialized).toContain('a --&gt; b &amp; &lt;i&gt;');

	// Escaped text parses back to the original. Tags are stripped before
	// entities are decoded, so `&lt;i&gt;` survives as a literal `<i>`.
	const {captions} = parseVtt({input: serialized});
	expect(captions[0].text).toBe('a --> b & <i>');
});

test('Should serialize an empty input to a bare header', () => {
	expect(serializeVtt({lines: []})).toBe('WEBVTT\n');
});
