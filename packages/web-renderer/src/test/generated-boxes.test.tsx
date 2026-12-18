import {loadFont} from '@remotion/fonts';
import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {generatedBoxes} from './fixtures/generated-boxes';
import {captureNativeReference, compareNativePixels} from './native-reference';

const batchSize = 6;
for (
	let start = 0;
	start < generatedBoxes.durationInFrames;
	start += batchSize
) {
	const frames = Array.from(
		{length: Math.min(batchSize, generatedBoxes.durationInFrames - start)},
		(_, i) => start + i,
	);
	test(
		`renders generated boxes in frames ${start}–${frames.at(-1)}`,
		{timeout: 60_000},
		async (t) => {
			// The last two batches also exercise scroll containment, margin
			// collapse and flex wrapping in Firefox and WebKit.
			if (start < 126 && t.task.file.projectName !== 'chromium') {
				t.skip();
				return;
			}

			const results = await renderFramesOnWeb({
				composition: generatedBoxes,
				frames,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			for (const [index, frame] of frames.entries()) {
				const reference = await captureNativeReference(generatedBoxes, frame, {
					omitBackground: false,
				});
				const actual = await results[index].blob({format: 'png'});
				expect(
					(await compareNativePixels(reference, actual)).mismatchedPixels,
					`frame ${frame}`,
				).toBe(0);
			}
		},
	);
}

test('uses loaded font metrics to place inline decorations', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await loadFont({
		family: 'Strut Bangers',
		url: new URL('../../../example/public/bangers.woff2', import.meta.url).href,
	});
	const composition = {
		...generatedBoxes,
		durationInFrames: 1,
		component: () => (
			<div style={{background: 'white', height: 240}}>
				<style>
					{
						'.generated-strut::before{content:"";display:inline-block;width:80px;height:10px;background:blue}'
					}
				</style>
				<div
					className="generated-strut"
					style={{
						height: 200,
						fontSize: 100,
						lineHeight: 'normal',
						fontFamily: 'Strut Bangers',
					}}
				/>
			</div>
		),
	};
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const [frame] = await renderFramesOnWeb({
		composition,
		frames: [0],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const actual = await frame.blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
