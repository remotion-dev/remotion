import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {borderedShadow} from './fixtures/bordered-shadow';

// Keep each group on a single row. Moving a shadow vertically can
// change Chromium's antialiasing even at an integer offset.
test.runIf(server.browser === 'chromium').each([
	{name: 'solid borders with outer shadows', frames: [0, 2, 17]},
	{name: 'centered scales', frames: [13, 18, 16]},
	{name: 'spread shadows on fractional cards', frames: [26, 29, 33]},
])('aligns $name at frames $frames', async ({frames}) => {
	await expectNativePixels({
		columns: frames.length,
		cases: frames.map((frame) => ({composition: borderedShadow, frame})),
	});
});

// Keep inset edges and the remaining fractional scale at the viewport origin.
test.runIf(server.browser === 'chromium').each([5, 11, 19])(
	'paints the shadow and border at frame %i',
	async (frame) => {
		await expectNativePixels({composition: borderedShadow, frame, scale: 1});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves clips and individual translations when scaling a shadowed box',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [36, 37, 38, 39, 40, 41].map((frame) => ({
				composition: borderedShadow,
				frame,
			})),
		});
	},
);
