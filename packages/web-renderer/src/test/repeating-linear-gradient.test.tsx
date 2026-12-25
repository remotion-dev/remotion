import {expect, test} from 'vitest';
import '../symbol-dispose';
import {
	parseLinearGradient,
	resolveLinearGradientStops,
} from '../drawing/parse-linear-gradient';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingLinearGradient} from './fixtures/repeating-linear-gradient';

test('repeats linear gradients across the entire box', async () => {
	// Content clipping uses the canvas fallback. Integer translation also
	// allows the CSS raster to keep each engine's diagonal hard-stop ties.
	// Place the rotation at the native origin. Offsetting it in the grid
	// changes the edge coverage in software Chromium.
	const frames = [2, 0, 1, 3];
	await expectNativePixels({
		columns: frames.length,
		cases: frames.map((frame) => ({
			composition: repeatingLinearGradient,
			frame,
		})),
	});
});

const resolve = (stops: string) =>
	resolveLinearGradientStops(
		parseLinearGradient('repeating-linear-gradient(' + stops + ')')!,
		100,
	);

test('fills both sides of a shifted gradient after resolving implicit stops', () => {
	expect(resolve('red 25%, blue, green 75%').map((s) => s.position)).toEqual([
		-0.25, 0, 0.25, 0.25, 0.5, 0.75, 0.75, 1, 1.25,
	]);
	expect(resolve('red -25%, blue, green 25%')).toEqual(
		resolve('red 25%, blue, green 75%'),
	);
});

test('bounds expansion for zero and very small periods', () => {
	expect(resolve('red 10px, blue 10px')).toHaveLength(2);
	expect(resolve('red 0px, blue 0.00001px')).toHaveLength(2);
});
