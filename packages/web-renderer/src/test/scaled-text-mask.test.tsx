import {expect, test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {scaledTextMask} from './fixtures/text/scaled-text-mask';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([0, 1, 2, 3])(
	'samples a scaled gradient caption at device resolution on frame %i',
	async (frame, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		// The largest scale (1.375) expands the 160×120 line to 220×165.
		const composition = {...scaledTextMask, width: 256, height: 192};
		const reference = await captureNativeReference(composition, frame, {
			omitBackground: true,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for([1, 0.75])(
	'keeps the scaled mask aligned at opacity %f',
	async (opacity, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const render = async (left: number) =>
			(
				await renderStillOnWeb({
					composition: {
						...scaledTextMask,
						width: 360,
						height: 200,
						component: () => (
							<div
								style={{
									position: 'absolute',
									left,
									top: 52,
									width: 220,
									height: 88,
									font: 'bold 28px/88px Arial',
									textAlign: 'center',
									transform: 'scale(1.1)',
									opacity,
									backgroundColor: 'red',
									backgroundClip: 'text',
									color: 'transparent',
								}}
							>
								Title card
							</div>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const ref = await render(36);
		expect(
			(await compareNativePixels(ref, await render(36.375))).mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(ref, await render(36.5))).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);
