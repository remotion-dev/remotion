import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {backgroundColor} from './fixtures/background-color';
import {testImage} from './utils';

test('should render background-color', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: backgroundColor,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'background-color'});
});

test('snaps both edges of fractional solid fills before filtering in Chromium', async (t) => {
	if (!/Chrome\/|Chromium\//.test(navigator.userAgent)) return t.skip();
	const result = await renderStillOnWeb({
		composition: {
			...backgroundColor,
			width: 96,
			height: 32,
			component: () => (
				<div style={{width: 96, height: 32, background: 'white'}}>
					{[0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((part, i) => (
						<div
							key={part}
							style={{
								position: 'absolute',
								left: 2 + i * 12 + part,
								top: 4 + part,
								width: 7.375,
								height: 20.625,
								background: 'red',
								filter: i % 2 ? 'brightness(1)' : 'none',
							}}
						/>
					))}
				</div>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(96, 32).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 96, 32);
	expected.fillStyle = 'red';
	// Native Chrome rectangles for eighth-pixel offsets from 0 through 7/8.
	for (const [x, y, w, h] of [
		[2, 4, 7, 21],
		[14, 4, 8, 21],
		[26, 4, 8, 21],
		[38, 4, 8, 21],
		[51, 5, 7, 20],
		[63, 5, 7, 20],
		[75, 5, 7, 20],
		[87, 5, 7, 21],
	])
		expected.fillRect(x, y, w, h);
	expect(ctx.getImageData(0, 0, 96, 32).data).toEqual(
		expected.getImageData(0, 0, 96, 32).data,
	);
});
