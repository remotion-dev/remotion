import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {repeatingGradients} from './fixtures/repeating-gradients';

test('paints repeating linear, radial and conic backgrounds', async () => {
	await expectNativePixels({
		columns: 1,
		cases: [0, 1, 2].map((frame) => ({composition: repeatingGradients, frame})),
	});
});
