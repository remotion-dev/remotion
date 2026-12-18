import {expect, test, vi} from 'vitest';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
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
	const frames = [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26];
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

test('hidden subtrees do not expand the filter surface for stacked gradients', (t) => {
	const group = document.createElement('div');
	group.style.cssText =
		'position:fixed;left:1800px;top:900px;width:100px;height:100px;background-image:linear-gradient(red,blue),linear-gradient(white,black);filter:brightness(1)';
	const hidden = document.createElement('div');
	hidden.style.display = 'none';
	hidden.appendChild(document.createElement('span'));
	group.appendChild(hidden);
	document.body.appendChild(group);
	t.onTestFinished(() => group.remove());
	const bounds = () =>
		getBiggestBoundingClientRect(group, 'subtree', true, 'stacked-gradient');
	expect(bounds().width).toBe(100);
	expect(bounds().height).toBe(100);

	// Skipping the hidden subtree must still visit its painted sibling.
	const visible = document.createElement('div');
	visible.style.cssText =
		'position:absolute;left:90px;width:40px;height:10px;background:red';
	const contents = document.createElement('div');
	contents.style.cssText =
		'display:contents;overflow:hidden;outline:80px solid red;box-shadow:0 0 60px blue';
	group.appendChild(contents);
	expect(bounds().width).toBe(100);
	expect(bounds().height).toBe(100);
	contents.appendChild(visible);
	expect(bounds().width).toBe(130);

	// Text nodes have no element for the tree walker to visit.
	group.style.font = '20px monospace';
	contents.append('MMMMMMMMMMMMMMMMMMMM');
	expect(bounds().width).toBeGreaterThan(200);
	expect(bounds().width).toBeLessThan(500);
});

test.for(['absolute', 'viewport', 'contained', 'sticky'] as const)(
	'fractional scrolling respects the gradient containing block %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const scene = (modelScroll: boolean) => ({
			...gradientOrigin,
			width: 120,
			height: 80,
			component: () => (
				<div
					ref={(node) => {
						if (!node || !modelScroll || Object.hasOwn(node, 'scrollLeft'))
							return;

						// Model fractional compositor offsets on a 1x display.
						Object.defineProperties(node, {
							scrollLeft: {value: 0.5},
							scrollTop: {value: mode === 'sticky' ? 10.5 : 0.25},
						});
						if (mode === 'viewport') return;

						const child = node.firstElementChild!;
						const bounds = child.getBoundingClientRect.bind(child);
						child.getBoundingClientRect = () => {
							const r = bounds();
							return new DOMRect(
								r.left - node.scrollLeft,
								mode === 'sticky' ? r.top : r.top - node.scrollTop,
								r.width,
								r.height,
							);
						};
					}}
					style={{
						position: 'absolute',
						inset: 0,
						background: 'white',
						overflow: 'hidden',
						contain: mode === 'contained' ? 'layout' : undefined,
					}}
				>
					<div
						style={{
							position:
								mode === 'sticky'
									? 'sticky'
									: mode === 'absolute'
										? 'absolute'
										: 'fixed',
							left: mode === 'sticky' ? 'auto' : 10.375,
							top: mode === 'sticky' ? 20 : 12.125,
							width: 60.375,
							height: mode === 'sticky' ? 40 : 40.25,
							translate:
								modelScroll || mode === 'viewport'
									? '0.25px 0.5px'
									: mode === 'sticky'
										? '-0.25px 0.5px'
										: '-0.25px 0.25px',
							backgroundImage: 'linear-gradient(90deg,red 50%,blue 50%)',
						}}
					/>
				</div>
			),
		});
		const reference = await captureNativeReference(scene(false), 0, {
			omitBackground: false,
		});
		const [rendered] = await renderFramesOnWeb({
			composition: scene(true),
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await rendered.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('filtered gradient layers retain offscreen shadow sources without capturing distant children', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const scene = (filter: string, distant: boolean) => ({
		...gradientOrigin,
		width: 160,
		height: 100,
		component: () => (
			<div style={{position: 'absolute', inset: 0, backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 50,
						top: 20,
						width: 80,
						height: 60,
						backgroundImage:
							'linear-gradient(transparent,transparent),linear-gradient(red,red)',
						filter,
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: -65,
							top: 0,
							width: 10,
							height: 20,
							background: 'green',
						}}
					/>
					{distant ? (
						<div
							style={{
								position: 'absolute',
								left: 100000,
								top: 0,
								width: 100,
								height: 10,
								background: 'blue',
							}}
						/>
					) : null}
				</div>
			</div>
		),
	});
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 1024 || height > 1024)
					throw new Error('Excessive filter surface ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	for (const filter of [
		'brightness(1)',
		'drop-shadow(24px 0 0 blue)',
		'blur(3px)',
	]) {
		const reference = await captureNativeReference(scene(filter, false), 0, {
			omitBackground: false,
		});
		const [rendered] = await renderFramesOnWeb({
			composition: scene(filter, true),
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = await rendered.blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
			filter,
		).toBe(0);
	}
});
