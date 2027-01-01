import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {anonymousItem, flexContainer} from './fixtures/flex-container';
import {compareNativePixels} from './native-reference';
import {testImage} from './utils';

test('the container should be the same as in rendering', async () => {
	page.viewport(400, 400);
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: flexContainer,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'flex-container'});
});

test('interpolating text does not create extra flex or grid items', async () => {
	const render = async (split: boolean) =>
		(
			await renderStillOnWeb({
				licenseKey: 'free-license',
				composition: {
					...anonymousItem,
					component: () => <anonymousItem.component split={split} />,
				},
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const single = await render(false);
	const interpolated = await render(true);
	expect(
		(await compareNativePixels(single, interpolated)).mismatchedPixels,
	).toBe(0);
});
