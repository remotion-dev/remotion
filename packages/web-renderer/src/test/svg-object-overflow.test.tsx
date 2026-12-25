import {Img} from 'remotion';
import {test, expect, vi} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {svgObjectOverflow} from './fixtures/svg-object-overflow';

test('paints fitted SVG image overflow', async () => {
	await expectNativePixels({
		columns: 2,
		cases: [0, 1, 2, 3].map((frame) => ({
			composition: svgObjectOverflow,
			frame,
		})),
	});
});

test('draws the entire contained SVG without a round-off crop', async () => {
	const src =
		'data:image/svg+xml,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="97"><rect width="96" height="97" fill="red"/></svg>',
		);
	const draw = vi.spyOn(
		OffscreenCanvasRenderingContext2D.prototype,
		'drawImage',
	);
	try {
		await renderStillOnWeb({
			composition: {
				id: 'contained-svg',
				width: 200,
				height: 400,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<Img
						src={src}
						style={{
							width: 200,
							height: 400,
							objectFit: 'contain',
							overflow: 'visible',
						}}
					/>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		expect(
			draw.mock.calls.some(([source]) => source instanceof HTMLImageElement),
		).toBe(true);
		expect(
			draw.mock.calls.some(
				([source]) =>
					source instanceof OffscreenCanvas &&
					source.width === 200 &&
					source.height === 203,
			),
		).toBe(false);
	} finally {
		draw.mockRestore();
	}
});
