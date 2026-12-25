import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {glassPill} from './fixtures/glass-pill';

test.runIf(server.browser === 'chromium')(
	'blurs pill and circle backdrops with oversized uniform radii',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 1, 4, 5].map((frame) => ({composition: glassPill, frame})),
		});
	},
);
