import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {gradientOrigin} from './fixtures/gradient-origin';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('positions linear gradient tiles independently of the painting clip', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const frames = Array.from(
		{length: gradientOrigin.durationInFrames},
		(_, frame) => frame,
	);
	const results = await renderFramesOnWeb({
		composition: gradientOrigin,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		const reference = await captureNativeReference(gradientOrigin, frame, {
			omitBackground: false,
		});
		const actual = await results[index].blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});

test('preserves fractional gradient edges and transformed child paint at 2×', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const {width, height, component: Content} = gradientOrigin;
	const frames = [15, 16, 17, 18, 19, 20, 21, 22];
	const results = await renderFramesOnWeb({
		composition: gradientOrigin,
		frames,
		scale: 2,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		const reference = await captureNativeReference(
			{
				...gradientOrigin,
				width: width * 2,
				height: height * 2,
				component: () => (
					<div
						style={{
							position: 'absolute',
							width,
							height,
							transform: 'scale(2)',
							transformOrigin: 'top left',
						}}
					>
						<Content />
					</div>
				),
			},
			frame,
			{omitBackground: false},
		);
		const actual = await results[index].blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			`frame ${frame} at 2×`,
		).toBe(0);
	}
});
