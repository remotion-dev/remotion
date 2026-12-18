import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {transformedCaption} from './fixtures/text/transformed-caption';

test.runIf(server.browser === 'chromium')(
	'keeps glyph positions under scale, rotation, stroking and nested transforms',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 2, 7, 8, 11, 13, 14, 15].map((frame) => ({
				composition: transformedCaption,
				frame,
			})),
		});
	},
);
