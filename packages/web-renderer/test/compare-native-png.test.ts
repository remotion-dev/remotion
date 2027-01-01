import {expect, spyOn, test} from 'bun:test';
import {PNG} from 'pngjs';
// This Node-only test helper is not exported by the renderer bundle.
// eslint-disable-next-line no-restricted-imports
import {compareNativePngs} from '../src/test/compare-native-png';

const png = (values: readonly number[], width: number) => {
	const image = new PNG({width, height: 1});
	image.data.set(values);
	return PNG.sync.write(image).toString('base64');
};

for (const [name, reference, actual] of [
	['translucent RGB', [100, 50, 25, 1], [101, 50, 25, 1]],
	['RGB behind zero alpha', [8, 16, 32, 0], [9, 16, 32, 0]],
	['alpha', [100, 50, 25, 0], [100, 50, 25, 1]],
] as const) {
	test(`detects a single ${name} channel value before premultiplication`, () => {
		const expected = png(reference, 1);
		const received = png(actual, 1);
		const result = compareNativePngs(expected, received, true);
		expect(result.mismatchedPixels).toBe(1);
		expect(result.maxChannelDelta).toBe(1);
		expect(result.onlyOpaqueDifferences).toBe(false);
		expect([
			...PNG.sync.read(Buffer.from(result.diff!, 'base64')).data,
		]).toEqual([255, 0, 255, 255]);
		using encoder = spyOn(PNG.sync, 'write');
		const count = compareNativePngs(expected, received, false);
		expect(count).toEqual({...result, diff: null});
		expect(encoder).not.toHaveBeenCalled();
	});
}

test('identical translucent pixels need no diff image', () => {
	const image = png([100, 50, 25, 1, 8, 16, 32, 0], 2);
	const uncompressed = PNG.sync
		.write(PNG.sync.read(Buffer.from(image, 'base64')), {deflateLevel: 0})
		.toString('base64');
	expect(uncompressed).not.toBe(image);
	using encoder = spyOn(PNG.sync, 'write');
	for (const actual of [image, uncompressed]) {
		const result = compareNativePngs(image, actual, true);
		expect(result.mismatchedPixels).toBe(0);
		expect(result.maxChannelDelta).toBe(0);
		expect(result.onlyOpaqueDifferences).toBe(true);
		expect(result.diff).toBeNull();
		expect(result.firstMismatch).toBeNull();
	}

	expect(encoder).not.toHaveBeenCalled();
});

test('different dimensions cannot compare as equal', () => {
	expect(() =>
		compareNativePngs(png([0, 0, 0, 0], 1), png(Array(8).fill(0), 2), false),
	).toThrow('Dimensions differ: 1x1 vs 2x1');
});
