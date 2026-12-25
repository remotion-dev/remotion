import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {conicGradient} from './fixtures/conic-gradient';

test('paints conic gradients on regular and semantic boxes', async () => {
	await expectNativePixels({composition: conicGradient, frame: 0, scale: 1});
});
