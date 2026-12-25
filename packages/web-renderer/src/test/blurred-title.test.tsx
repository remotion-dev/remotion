import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {blurredTitle} from './fixtures/blurred-title';

// Frame 7 still creates a filter layer even though the blur reaches zero.
test.runIf(server.browser === 'chromium').each([1, 4, 7])(
	'aligns the text mask before blurring a moving gradient at frame %i',
	async (frame) => {
		await expectNativePixels({composition: blurredTitle, frame, scale: 1});
	},
);
