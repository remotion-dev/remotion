import {expect, test} from 'bun:test';
import {parse} from '../parse-generate';

// A 2×1 GIF with a global color table of black, blue, red and green, and blue
// (index 1) as the background color. Frame 1 draws a red pixel at x=0 with
// disposal method 2, frame 2 draws a green pixel at x=1.
const hex =
	'474946383961020001008100000000ffff000000ff00000000' +
	'21f904080a0000002c00000000010001000002024c0100' +
	'21f904040a0000002c01000000010001000002025401003b';

// The same GIF with the transparency flag set on both frames.
const transparentHex = hex
	.replace('21f90408', '21f90409')
	.replace('21f90404', '21f90405');

const red = [255, 0, 0, 255];
const green = [0, 255, 0, 255];
const blue = [0, 0, 255, 255];
const clear = [0, 0, 0, 0];

const parseHex = async (gifHex: string) => {
	const base64 = Buffer.from(gifHex, 'hex').toString('base64');
	const {frames} = await parse(`data:image/gif;base64,${base64}`, {
		signal: new AbortController().signal,
	});
	return frames.map((frame) => Array.from(frame));
};

test('opaque GIF uses its background color', async () => {
	expect(await parseHex(hex)).toEqual([
		[...red, ...blue],
		[...blue, ...green],
	]);
});

test('GIF with a transparent color stays transparent', async () => {
	expect(await parseHex(transparentHex)).toEqual([
		[...red, ...clear],
		[...clear, ...green],
	]);
});
