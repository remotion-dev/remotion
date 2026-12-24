import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {svgIconPaint} from './fixtures/svg-icon-paint';
import {compareNativePixels} from './native-reference';

test('preserves page CSS on SVG paths and groups without freezing each use to one color', async () => {
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	for (const frame of [0, 1]) {
		expected.fillStyle = '#142339';
		expected.fillRect(0, 0, 320, 160);
		expected.fillStyle = frame ? '#ffbb40' : '#37daba';
		expected.fillRect(24, 40, 80, 24);
		expected.fillRect(24, 64, 24, 56);
		expected.strokeStyle = frame ? '#37daba' : '#ffbb40';
		expected.lineWidth = 8;
		expected.strokeRect(64, 80, 36, 36);
		['#37daba', '#ffbb40', 'white'].forEach((color, index) => {
			expected.fillStyle = color;
			expected.fillRect(184 + 40 * index, 40, 24, 80);
		});
		const output = await renderStillOnWeb({
			composition: svgIconPaint,
			frame,
			allowHtmlInCanvas: false,
			inputProps: {},
			licenseKey: 'free-license',
		});
		const result = await compareNativePixels(
			await expected.canvas.convertToBlob(),
			await output.blob({format: 'png'}),
		);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
	}
});
