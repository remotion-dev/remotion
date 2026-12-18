import {loadFont} from '@remotion/fonts';
import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {generatedBoxes} from './fixtures/generated-boxes';
import {captureNativeReference, compareNativePixels} from './native-reference';

const depthStart = 140;
const depthEnd = 143;
for (let next = 0; next < generatedBoxes.durationInFrames; ) {
	const start = next;
	const end =
		start < depthStart
			? depthStart
			: start < depthEnd
				? depthEnd
				: generatedBoxes.durationInFrames;
	next = Math.min(start + 6, end);
	const frames = Array.from({length: next - start}, (_, i) => start + i);
	test(
		`renders generated boxes in frames ${start}–${frames.at(-1)}`,
		{timeout: 60_000},
		async (t) => {
			// Keep the depth cases separate. Headless WebKit paints the
			// unprojected 64px sibling even in the native reference.
			if (
				(start < 126 && t.task.file.projectName !== 'chromium') ||
				(start === depthStart && t.task.file.projectName === 'webkit')
			) {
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
						'.generated-strut::before{content:"";display:inline-block;width:80px;height:10px;background:blue}.generated-font::after{content:"";display:inline;font:80px "Strut Bangers";padding:0 40px;background:red}'
					}
				</style>
				<div
					className="generated-strut"
					style={{
						height: 120,
						fontSize: 100,
						lineHeight: 'normal',
						fontFamily: 'Strut Bangers',
					}}
				/>
				<div
					className="generated-font"
					style={{height: 120, fontFamily: 'Arial'}}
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

// Playwright WebKit screenshots flatten translateZ even though layout and
// hit testing project these faces. Check the analytic result on every engine
// in addition to the native 3D screenshots above.
test('projects generated faces at the depth of their visible surface', async () => {
	const frames = [140, 141, 142];
	const results = await renderFramesOnWeb({
		composition: generatedBoxes,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		// With perspective 100px at (0,0), a 40px face at z=50 projects
		// to 80px. The 64px sibling projects to 80px at z=20 or 160px at z=60.
		const size = frame === 142 ? 160 : 80;
		const color = frame === 140 ? 'blue' : 'red';
		const flat = await captureNativeReference(
			{
				...generatedBoxes,
				component: () => (
					<div style={{backgroundColor: 'white', height: '100%'}}>
						<div style={{backgroundColor: color, width: size, height: size}} />
					</div>
				),
			},
			0,
			{omitBackground: false},
		);
		const actual = await results[index].blob({format: 'png'});
		expect(
			(await compareNativePixels(flat, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});
