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
