import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingGradients} from './fixtures/repeating-gradients';
import {testCompositions} from './utils';

test.runIf(server.browser !== 'webkit')(
	'paints repeating linear, radial and conic backgrounds',
	async () => {
		await expectNativePixels({
			columns: 1,
			cases: [0, 1, 2].map((frame) => ({
				composition: repeatingGradients,
				frame,
			})),
		});
	},
);

// WebKit rasterizes gradient edges differently on Canvas and in the DOM.
test.runIf(server.browser === 'webkit').each([
	{frames: [0, 2, 3], scale: 1},
	{frames: [1], scale: 2},
])(
	'paints repeating linear, radial and conic backgrounds at $scale×',
	async ({frames, scale}) => {
		await testCompositions({
			testId: `repeating-gradients-${scale}x`,
			columns: 1,
			cases: frames.map((frame) => ({composition: repeatingGradients, frame})),
			scale,
		});
	},
);
