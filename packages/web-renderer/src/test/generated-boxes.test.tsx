import {loadFont} from '@remotion/fonts';
import {expect, test} from 'vitest';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {generatedBoxes} from './fixtures/generated-boxes';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testCompositions, testImage} from './utils';

// Seek on a mounted composition so stale decoration images are visible.
test('updates the progress bar on seek', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const frames = [0, 1];
	const results = await renderFramesOnWeb({
		composition: generatedBoxes,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		await testImage({
			blob: await results[index].blob({format: 'png'}),
			testId: `generated-progress-${frame}`,
			threshold: 0,
			allowedMismatchedPixelRatio: 0,
		});
	}
});

// Render each cell separately to isolate the fixtures' document-wide CSS.
test.for([
	{name: 'layout', frames: [2, 6, 9, 12, 16, 19, 24, 26, 41, 62, 64, 97]},
	{
		name: 'painting',
		frames: [20, 31, 34, 49, 53, 69, 70, 76, 94, 102, 104, 113],
	},
	{
		name: 'stacking',
		frames: [126, 127, 128, 129, 132, 133, 135, 136, 138, 161, 143, 144],
	},
	{
		name: 'sizing',
		frames: [145, 146, 147, 148, 150, 151, 152, 153, 154, 158, 159, 160],
	},
])('generated boxes and $name', async ({name, frames}, t) => {
	if (frames[0] < 126 && t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await testCompositions({
		cases: frames.map((frame) => ({composition: generatedBoxes, frame})),
		columns: 4,
		testId: `generated-boxes-${name}`,
		scale: null,
	});
});

// A stable gutter can be zero or nonzero depending on system scrollbar settings.
// Compare the default and both authored widths to this browser's own layout.
test('generated boxes keep the scrollbar gutter', async () => {
	await expectNativePixels({
		columns: 3,
		cases: [139, 161, 162].map((frame) => ({
			composition: {...generatedBoxes, width: 100, height: 100},
			frame,
		})),
	});
});

test('generated faces under ancestor perspective', async () => {
	await testCompositions({
		cases: [155, 156, 157].map((frame) => ({
			composition: generatedBoxes,
			frame,
		})),
		columns: 3,
		testId: 'generated-boxes-perspective',
		scale: null,
	});
});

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
		width: 100,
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
// hit testing project these faces. Check the analytic result on every engine.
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
		const canvas = new OffscreenCanvas(
			generatedBoxes.width,
			generatedBoxes.height,
		);
		const context = canvas.getContext('2d')!;
		context.fillStyle = 'white';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.fillStyle = color;
		context.fillRect(0, 0, size, size);
		const flat = await canvas.convertToBlob();
		const actual = await results[index].blob({format: 'png'});
		expect(
			(await compareNativePixels(flat, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});

test('applies wrapper opacity once to a projected generated face', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const frames = [103, 106, 107];
	const results = await renderFramesOnWeb({
		composition: generatedBoxes,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
	for (const [i, channel] of [128, 192, 64].entries()) {
		// The center of the rotated blue face stays at (200, 132) over white.
		// Its wrapper sets 50%, 25% and 75% opacity on successive samples.
		const image = await createImageBitmap(
			await results[i].blob({format: 'png'}),
		);
		try {
			ctx.clearRect(0, 0, 1, 1);
			ctx.drawImage(image, -200, -132);
			expect(
				Array.from(ctx.getImageData(0, 0, 1, 1).data),
				`frame ${frames[i]}`,
			).toEqual([channel, channel, 255, 255]);
		} finally {
			image.close();
		}
	}
});

test('updates gradient stops and repeated layers on pseudo-elements after seeking', async (t) => {
	// An SVG image can use classic scrollbars on an overlay-scrollbar system.
	const probe = document.createElement('div');
	probe.style.cssText =
		'position:fixed;width:320px;height:200px;overflow:scroll;direction:rtl;scrollbar-gutter:stable';
	document.body.appendChild(probe);
	const scrollbarWidth =
		probe.clientWidth === probe.offsetWidth ? 'none' : 'auto';
	// Firefox can hide scrollbar tracks on real elements while still
	// reserving space in an auto-height pseudo-element. Read the live
	// layout independently of the renderer's computed-style measurement.
	probe.style.cssText = 'position:fixed;width:320px';
	const root = probe.attachShadow({mode: 'closed'});
	const rule = document.createElement('style');
	rule.textContent =
		'div::before{content:"";display:block;overflow:scroll;padding:10px}';
	root.append(rule, document.createElement('div'));
	const autoHeight = probe.offsetHeight;
	probe.remove();
	const frames = [163, 164, 165, 166, 167, 168, 169, 170];
	const results = await renderFramesOnWeb({
		composition: generatedBoxes,
		frames,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	for (const [index, frame] of frames.entries()) {
		const actual = await results[index].blob({format: 'png'});
		const localColor = frame === 167 ? 'red' : 'blue';
		const canvas = new OffscreenCanvas(
			generatedBoxes.width,
			generatedBoxes.height,
		);
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = 'white';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		// WebKit dithers SVG gradients differently across machines. Rasterize
		// ordinary boxes in this browser, without pseudo-elements or the renderer.
		if (t.task.file.projectName === 'webkit' || frame >= 168) {
			const boxes =
				frame === 170
					? `<div style="box-sizing:border-box;height:${autoHeight}px;overflow:scroll;scrollbar-width:${scrollbarWidth};padding:10px;background:linear-gradient(red,red)"></div><div style="height:20px;background:lime"></div>`
					: frame >= 168
						? `<div style="width:320px;height:200px;box-sizing:border-box;direction:rtl;overflow:scroll;scrollbar-width:${scrollbarWidth};scrollbar-gutter:stable;background:linear-gradient(to right,red 50%,blue 0) content-box"></div>`
						: frame >= 165
							? `<div style="border:20px solid transparent;height:160px;overflow:hidden;background:linear-gradient(${localColor},${localColor}) 0 0 / 120px 80px no-repeat local border-box"></div>`
							: `<div style="height:140px;background:linear-gradient(to right,red ${frame === 163 ? 80 : 240}px,blue 0)"></div>
						<div style="margin-top:20px;height:40px;background:repeating-linear-gradient(to right,lime 0 20px,transparent 20px 40px),linear-gradient(black,black)"></div>`;
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
				<foreignObject width="320" height="200">
					<div xmlns="http://www.w3.org/1999/xhtml">
						${boxes}
					</div>
				</foreignObject>
			</svg>`;
			const image = new Image();
			image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
			await image.decode();
			ctx.drawImage(image, 20, 20);
		} else if (frame >= 165) {
			// The 20px border clips the start of the local tile.
			ctx.fillStyle = localColor;
			ctx.fillRect(40, 40, 100, 60);
		} else {
			ctx.fillStyle = 'blue';
			ctx.fillRect(20, 20, 320, 140);
			ctx.fillStyle = 'red';
			ctx.fillRect(20, 20, frame === 163 ? 80 : 240, 140);
			ctx.fillStyle = 'black';
			ctx.fillRect(20, 180, 320, 40);
			ctx.fillStyle = 'lime';
			for (let x = 20; x < 340; x += 40) ctx.fillRect(x, 180, 20, 40);
		}

		const expected = await canvas.convertToBlob();

		expect(
			(await compareNativePixels(expected, actual)).mismatchedPixels,
			`frame ${frame}`,
		).toBe(0);
	}
});
