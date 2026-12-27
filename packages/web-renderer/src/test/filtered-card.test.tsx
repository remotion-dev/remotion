import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {filteredCard} from './fixtures/filtered-card';

test.runIf(server.browser === 'chromium')(
	'paints rounded corners before applying a drop shadow',
	async () => {
		const composition = {...filteredCard, width: 256, height: 152};
		await expectNativePixels({
			columns: 2,
			cases: [0, 3].map((frame) => ({composition, frame})),
		});
	},
);
