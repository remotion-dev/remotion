import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixelsWithRounding} from './expect-native-pixels';
import {shadowCard} from './fixtures/shadow-card';

// Keep each card at x=0 so its rounded corners stay in one raster tile
// in software Chrome.
test.runIf(server.browser === 'chromium')(
	'matches inset and outer shadows on fading cards and their children',
	async () => {
		// Keep frames 14 and 20 in the first 1024px. Later tiles change corner coverage.
		const frames = [0, 3, 5, 11, 13, 14, 20, 21, 18, 19, 15, 17];
		await expectNativePixelsWithRounding({
			maxRgbDelta: 1,
			columns: 1,
			cases: frames.map((frame) => ({composition: shadowCard, frame})),
		});
	},
);
