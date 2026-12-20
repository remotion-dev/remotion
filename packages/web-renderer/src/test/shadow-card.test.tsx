import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {shadowCard} from './fixtures/shadow-card';

// Keep each card at x=0 so its rounded corners stay in one raster tile
// in software Chrome.
test.runIf(server.browser === 'chromium').for([
	{name: 'empty cards and fades', frames: [0, 3, 5, 11]},
	{name: 'clipped children and text', frames: [13, 14, 15, 17]},
	{name: 'hidden, transformed and in-flow children', frames: [18, 19, 20, 21]},
])('matches inset and outer card shadows with $name', async ({frames}) => {
	await expectNativePixels({
		columns: 1,
		cases: frames.map((frame) => ({composition: shadowCard, frame})),
	});
});
