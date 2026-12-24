import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {clipPathBox, wipe} from './fixtures/clip-path-box';
import {compareNativePixels} from './native-reference';

test('uses the correct reference box for CSS clips with asymmetric padding', async () => {
	for (const frame of [0, 1]) {
		const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
		expected.fillStyle = '#142339';
		expected.fillRect(0, 0, 320, 160);
		expected.fillStyle = '#37daba';
		if (frame === 0) expected.fillRect(16, 20, 112, 112);
		else expected.fillRect(8, 8, 144, 144);
		expected.fillStyle = '#ffbb40';
		if (frame === 0) expected.fillRect(168, 8, 144, 72);
		else if (CSS.supports('clip-path', wipe))
			expected.fillRect(176, 20, 56, 112);
		else {
			expected.fillStyle = '#e86161';
			expected.fillRect(160, 0, 160, 160);
			expected.fillStyle = '#ffbb40';
			expected.fillRect(168, 8, 144, 144);
		}

		const output = await renderStillOnWeb({
			composition: clipPathBox,
			frame,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const result = await compareNativePixels(
			await expected.canvas.convertToBlob(),
			await output.blob({format: 'png'}),
		);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
	}
});

test('a percentage shape still clips a filtered panel', async (t) => {
	const clipPath =
		'shape(from 0% 0%, hline to 50%, vline to 100%, hline to 0%, close)';
	if (!CSS.supports('clip-path', clipPath)) return t.skip();
	const output = await renderStillOnWeb({
		composition: {
			...clipPathBox,
			component: () => (
				<div style={{width: 320, height: 160, backgroundColor: 'white'}}>
					<div
						style={{
							width: 320,
							height: 160,
							backgroundColor: 'red',
							clipPath,
							filter: 'invert(1)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 320, 160);
	expected.fillStyle = 'cyan';
	expected.fillRect(0, 0, 160, 160);
	const result = await compareNativePixels(
		await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});
