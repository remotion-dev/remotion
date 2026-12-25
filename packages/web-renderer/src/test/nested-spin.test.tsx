import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {expectNativePixels} from './expect-native-pixels';
import {nestedSpin} from './fixtures/nested-spin';

test.runIf(server.browser === 'chromium')(
	'samples only the rotated backdrop foreground for a nested invert filter',
	async () => {
		// Software Chrome uses a different blur kernel even without a child.
		// A neutral brightness filter still establishes the same backdrop root.
		const frames = hasHardImageEdges()
			? [8, 9, 10, 11, 12, 13, 14]
			: [0, 1, 2, 8, 9, 10, 11, 12, 13, 14];
		await expectNativePixels({
			columns: hasHardImageEdges() ? 3 : 4,
			cases: frames.map((frame) => ({composition: nestedSpin, frame})),
		});
	},
);
