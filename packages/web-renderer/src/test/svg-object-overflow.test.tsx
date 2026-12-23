import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {svgObjectOverflow} from './fixtures/svg-object-overflow';

test('paints fitted SVG image overflow', async () => {
	await expectNativePixels({
		columns: 2,
		cases: [0, 1, 2, 3].map((frame) => ({
			composition: svgObjectOverflow,
			frame,
		})),
	});
});
