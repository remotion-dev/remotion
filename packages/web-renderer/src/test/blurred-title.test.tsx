import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {blurredTitle} from './fixtures/blurred-title';

// Frame 7 still creates a filter layer even though the blur reaches zero.
// Keep the frames on one row so the filter keeps its original vertical origin.
test.runIf(server.browser === 'chromium')(
	'aligns the text mask before blurring a moving gradient',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: [1, 4, 7].map((frame) => ({composition: blurredTitle, frame})),
		});
	},
);
