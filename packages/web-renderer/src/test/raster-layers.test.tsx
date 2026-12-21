import {Img} from 'remotion';
import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import {captureOpaqueCells} from './expect-native-pixels';
import {pixelatedRaster} from './fixtures/background-image-url-pixelated';
import '../symbol-dispose';
import {rasterLayers} from './fixtures/raster-layers';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('paints mixed raster and gradient layers', async () => {
	const cases = [0, 1, 2, 3].map((frame) => ({
		composition: rasterLayers,
		frame,
	}));
	const references = await captureOpaqueCells(cases, 2);
	for (const {frame} of cases) {
		const [result] = await renderFramesOnWeb({
			composition: rasterLayers,
			frames: [frame],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const reference = references[frame];
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
});

test.for([1, 2])(
	'preserves pixelated tile detail at render scale %i',
	async (scale) => {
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
		const reference = await captureNativeReference(
			{
				...composition,
				width: 32,
				height: 32,
				component: () => <Tile zoom={2} />,
			},
			0,
			{omitBackground: false},
		);
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);
