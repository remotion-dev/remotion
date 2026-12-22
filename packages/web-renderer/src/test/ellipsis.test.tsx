import '../symbol-dispose';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {ellipsis} from './fixtures/text/ellipsis';

test.runIf(server.browser === 'chromium')(
	'truncates flex items and inline runs at the content edge',
	async () => {
		for (const frame of [0, 1, 2, 3]) {
			await expectNativePixels({composition: ellipsis, frame, scale: 1});
		}
	},
);
