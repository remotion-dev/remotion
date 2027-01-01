import {test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {outline, outlineCases} from './fixtures/outline';
import {testImage} from './utils';

test('should render outline', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: outline,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'outline'});
});

test.runIf(server.browser === 'chromium')(
	'matches CSS outlines on rounded and square boxes',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: Array.from(
				{length: outlineCases.durationInFrames},
				(_, frame) => ({composition: outlineCases, frame}),
			),
		});
	},
);
