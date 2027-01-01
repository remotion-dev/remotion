import '../symbol-dispose';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {transformedGradient} from './fixtures/text/transformed-gradient';

test.runIf(server.browser === 'chromium')(
	'clips title gradients to rotated and skewed glyphs',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 1].map((frame) => ({composition: transformedGradient, frame})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the color of an underline from an ancestor',
	async () => {
		const blob = await (
			await renderStillOnWeb({
				composition: {
					...transformedGradient,
					width: 220,
					height: 96,
					component: () => (
						<div
							style={{
								font: 'bold 40px/72px Arial',
								textDecoration: 'underline 5px lime',
							}}
						>
							<div
								style={{
									transform: 'skewX(-15deg)',
									backgroundImage: 'linear-gradient(red,blue)',
									backgroundClip: 'text',
									color: 'transparent',
								}}
							>
								Title
							</div>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				inputProps: {},
			})
		).blob({format: 'png'});
		const image = await createImageBitmap(blob);
		const ctx = new OffscreenCanvas(image.width, image.height).getContext(
			'2d',
		)!;
		ctx.drawImage(image, 0, 0);
		image.close();
		const pixels = ctx.getImageData(
			0,
			0,
			ctx.canvas.width,
			ctx.canvas.height,
		).data;
		// The red-to-blue gradient has no green. Only the underline can supply it.
		expect(
			pixels.some(
				(value, index) =>
					index % 4 === 1 && value === 255 && pixels[index + 2] === 255,
			),
		).toBe(true);
	},
);
