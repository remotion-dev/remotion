import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {rasterLayers} from './fixtures/raster-layers';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([0, 1, 2, 3])(
	'paints mixed raster and gradient layers at frame %i',
	async (frame) => {
		const [result] = await renderFramesOnWeb({
			composition: rasterLayers,
			frames: [frame],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const reference = await captureNativeReference(rasterLayers, frame, {
			omitBackground: false,
		});
		const actual = await result.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);
