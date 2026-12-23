import {Img} from 'remotion';
import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import {expectNativePixels} from './expect-native-pixels';
import '../symbol-dispose';
import {pixelatedRaster} from './fixtures/background-image-url-pixelated';
import {rasterLayers} from './fixtures/raster-layers';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('paints mixed raster and gradient layers', async () => {
	await expectNativePixels({
		columns: 2,
		cases: [0, 1, 2, 3].map((frame) => ({composition: rasterLayers, frame})),
	});
});

test('preserves pixelated tile detail at both render scales', async () => {
	const Tile = ({zoom}: {readonly zoom: number}) => (
		<div
			style={{
				width: 16,
				height: 16,
				transformOrigin: 'top left',
				transform: `scale(${zoom})`,
				imageRendering: 'pixelated',
				backgroundImage: `url("${pixelatedRaster}")`,
				backgroundSize: '1px 1px',
			}}
		>
			<Img src={pixelatedRaster} style={{display: 'none'}} />
		</div>
	);
	const reference = await captureNativeReference(
		{
			...rasterLayers,
			width: 32,
			height: 32,
			component: () => <Tile zoom={2} />,
		},
		0,
		{omitBackground: false},
	);
	for (const scale of [1, 2]) {
		const composition = {
			...rasterLayers,
			width: 32 / scale,
			height: 32 / scale,
			component: () => <Tile zoom={2 / scale} />,
		};
		const [result] = await renderFramesOnWeb({
			composition,
			frames: [0],
			scale,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`scale ${scale}`,
		).toBe(0);
	}
});
