import {expect, test} from 'vitest';
import '../symbol-dispose';
import {parseImageSource} from '../drawing/parse-image-source';
import {renderStillOnWeb} from '../render-still-on-web';
import {backgroundImageSet} from './fixtures/background-image-set';
import {spaceRaster32} from './fixtures/background-image-url-space';
import {rasterMask} from './fixtures/mask-image-url-sizing';
import {compareNativePixels} from './native-reference';

test('selects URL candidates by density without splitting quoted commas', async () => {
	const set =
		'image-set(url("large") 192dpi, url("a, b).png") 1x, url("other") 2dppx)';
	expect(parseImageSource(set, 1)).toEqual({url: 'a, b).png', density: 1});
	for (const ratio of [1.25, 2, 3])
		expect(parseImageSource(set, ratio)).toEqual({url: 'large', density: 2});
	expect(
		await parseImageSource(
			'image-set(url("skip") 1x type("image/unsupported"), url("file") type("image/png") 1x)',
			1,
		),
	).toEqual({url: 'file', density: 1});
	expect(
		parseImageSource('image-set(linear-gradient(red,blue) 1x)', 1),
	).toBeNull();
});

test('image-set paints the selected image at its CSS intrinsic size', async (t) => {
	if (!CSS.supports('background-image', 'image-set(url("test.png") 1x)'))
		return t.skip();
	for (const frame of [0, 1, 2, 3]) {
		const high = frame % 2 === 0 && window.devicePixelRatio > 1;
		const options = {
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
			frame,
		} as const;
		const output = await renderStillOnWeb({
			...options,
			composition: backgroundImageSet,
		});
		const reference = await renderStillOnWeb({
			...options,
			composition: {
				...backgroundImageSet,
				component: () => (
					<div
						style={{
							width: 320,
							height: 160,
							position: 'relative',
							backgroundColor: '#ffbb40',
							backgroundImage:
								'url("' + (high ? rasterMask : spaceRaster32) + '")',
							backgroundSize: frame % 2 === 0 ? '80px 80px' : '16px 16px',
							imageRendering: 'pixelated',
						}}
					>
						{frame >= 2 ? (
							<div
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									width: 80,
									height: 160,
									backgroundColor: '#ac50ff',
								}}
							/>
						) : null}
					</div>
				),
			},
		});
		const diff = await compareNativePixels(
			await reference.blob({format: 'png'}),
			await output.blob({format: 'png'}),
		);
		expect(diff.mismatchedPixels, diff.evidence ?? undefined).toBe(0);
	}
});
