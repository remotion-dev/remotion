import {test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {backgroundClipText} from './fixtures/text/background-clip-text';
import {testImage} from './utils';

// Gradient dithering varies across macOS versions. Ignore small color changes
// and keep the default pixel budget small enough to catch displaced glyphs.
const threshold = 0.01;

test('should render background-clip: text', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: backgroundClipText,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'background-clip-text',
		threshold,
	});
});

test('should render background-clip: text (scaled)', async () => {
	await page.viewport(800, 1400);
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: backgroundClipText,
			frame: 0,
			inputProps: {},
			scale: 2,
		})
	).blob({format: 'png'});

	await testImage({
		blob,
		testId: 'background-clip-text-scaled',
		threshold,
	});
});
