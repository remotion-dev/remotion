import '../symbol-dispose';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {lineClamp} from './fixtures/text/line-clamp';

test.runIf(server.browser === 'chromium')(
	'paints the ellipsis on the last visible line of clamped text',
	async () => {
		for (const frame of [0, 3, 4, 5]) {
			await expectNativePixels({composition: lineClamp, frame, scale: 1});
		}
	},
);
