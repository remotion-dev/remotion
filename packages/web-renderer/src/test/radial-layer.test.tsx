import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {radialLayer} from './fixtures/radial-layer';

test('tiles a radial gradient over a PNG on both div and section', async () => {
	await expectNativePixels({composition: radialLayer, frame: 5, scale: 1});
});
