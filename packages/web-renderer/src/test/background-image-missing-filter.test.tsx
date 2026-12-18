import {beforeAll, test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {
	backgroundImageMissingFilter,
	missingFilterBackgroundSources,
} from './fixtures/background-image-missing-filter';

beforeAll(async () => {
	await Promise.all(
		missingFilterBackgroundSources.map(async (url) => {
			const image = new Image();
			image.src = url;
			await image.decode();
		}),
	);
});

test('retains pixelated backgrounds at native and doubled sizes', async () => {
	await expectNativePixels({
		columns: 2,
		cases: [
			{composition: backgroundImageMissingFilter('plain', 1), frame: 0},
			{composition: backgroundImageMissingFilter('plain', 2), frame: 1},
		],
	});
});
