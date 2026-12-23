import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {svgObjectOverflow} from './fixtures/svg-object-overflow';

test.each([0, 1, 2, 3])(
	'paints fitted SVG image overflow at frame %i',
	async (frame) => {
		await expectNativePixels({composition: svgObjectOverflow, frame, scale: 1});
	},
);
