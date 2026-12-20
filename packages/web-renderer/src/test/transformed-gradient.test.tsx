import '../symbol-dispose';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {transformedGradient} from './fixtures/text/transformed-gradient';

test.runIf(server.browser === 'chromium')(
	'clips title gradients to rotated and skewed glyphs',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 1].map((frame) => ({composition: transformedGradient, frame})),
		});
	},
);
