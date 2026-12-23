import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {gradientLayers} from './fixtures/gradient-layers';

test.each([0, 1, 2, 3])(
	'paints conic and stacked radial gradients at frame %i',
	async (frame) => {
		await expectNativePixels({composition: gradientLayers, frame, scale: 1});
	},
);
