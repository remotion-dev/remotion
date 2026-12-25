import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {filteredCard} from './fixtures/filtered-card';

test.runIf(server.browser === 'chromium').each([0, 3])(
	'paints rounded corners before applying a drop shadow at frame %i',
	async (frame) => {
		await expectNativePixels({composition: filteredCard, frame, scale: 1});
	},
);
