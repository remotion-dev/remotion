import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {cropNativeFixture, expectNativePixels} from './expect-native-pixels';
import {transformedCaption} from './fixtures/text/transformed-caption';

test.runIf(server.browser === 'chromium')(
	'keeps glyph positions under scale, rotation, stroking and nested transforms',
	async () => {
		const captionCell = cropNativeFixture(transformedCaption, {
			left: 0,
			top: 8,
			width: 464,
			height: 128,
		});
		await expectNativePixels({
			columns: 2,
			cases: [0, 2, 7, 8, 11, 13, 14, 15].map((frame) => ({
				composition: captionCell,
				frame,
			})),
		});
	},
);
