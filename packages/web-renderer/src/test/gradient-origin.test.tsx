import {expect, test, vi} from 'vitest';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {expectNativePixels, makeNativeGrid} from './expect-native-pixels';
import {gradientOrigin} from './fixtures/gradient-origin';
import {captureNativeReference, compareNativePixels} from './native-reference';

test.for([
	{name: 'origin, repeat and clip lists', frames: [0, 1, 2, 3, 4, 5, 6, 8, 9]},
	{
		name: 'filters, rounded corners and transformed children',
		// Keep the rounded gradients at the origin for software Chrome.
		frames: [12, 10, 11, 13, 14, 19, 20, 21, 22],
	},
	{
		name: 'fractional positions, oversized tiles and spaced repeats',
		frames: [16, 17, 23, 24, 26, 30, 31, 36, 38],
	},
])('positions gradient tiles with $name', async ({frames}, t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await expectNativePixels({
		columns: 3,
		cases: frames.map((frame) => ({composition: gradientOrigin, frame})),
	});
});

// WebKit on macOS 26 dithers repeated gradients differently between
// CSS and Canvas. Keep the mixed clip screenshots there and also check
// native pixels for the fractional tile fixture on macOS 27.
test.for([
	{frames: [33, 34], scale: 1},
	{frames: [33, 34], scale: 2},
	{frames: [18, 25], scale: 2},
	{frames: [28], scale: 2},
])(
	'positions fractional gradient tiles at frames $frames, scale $scale',
	async ({frames, scale}, t) => {
		const browser = t.task.file.projectName;
		if (
			browser === 'webkit' &&
			frames.every((frame) => frame === 33 || frame === 34) &&
			process.env.REMOTION_TEST_DARWIN_MAJOR === '27'
		) {
			for (const frame of frames)
				await expectNativePixels({composition: gradientOrigin, frame, scale});
			return;
		}

		if (browser !== 'chromium') return t.skip();
		// The tall tile crosses the picture area limit at 2×. Preserve its
		// full height and keep a white margin beyond its right edge at 320px.
		if (frames.length === 1) {
			await expectNativePixels({
				composition: {...gradientOrigin, width: 328},
				frame: frames[0],
				scale,
			});
			return;
		}

		// The fractional tiles end before x=351 and y=227. Trim only blank
		// margins and keep a shared origin along the vertical axis.
		const composition = {...gradientOrigin, width: 352, height: 228};
		const grid = makeNativeGrid(
			{columns: 2, cases: frames.map((frame) => ({composition, frame}))},
			'white',
		);
		await expectNativePixels({composition: grid, frame: 0, scale});
	},
);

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
		getBiggestBoundingClientRect(
			group,
			{includePaintOutsets: true, filterRoot: null, scope: 'subtree'},
			'stacked-gradient',
		);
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

test.for([
	'absolute',
	'viewport',
	'viewport-half',
	'contained',
	'sticky',
] as const)(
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
						if (mode === 'viewport' || mode === 'viewport-half') return;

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
								mode === 'viewport'
									? '0.25px 0.25px'
									: modelScroll || mode === 'viewport-half'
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
		const render = async (modelScroll: boolean) => {
			const [rendered] = await renderFramesOnWeb({
				composition: scene(modelScroll),
				frames: [0],
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return rendered.blob({format: 'png'});
		};

		// At a half-pixel edge Chromium can round alpha differently across GPUs.
		// Check that scrolling leaves every fixed pixel unchanged there, and
		// compare the quarter-pixel case directly to the browser.
		const reference =
			mode === 'viewport-half'
				? await render(false)
				: await captureNativeReference(scene(false), 0, {
						omitBackground: false,
					});
		const actual = await render(true);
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

test.for(['fractional origin', 'scaleX', 'scaleY'] as const)(
	'filtered stacked gradients preserve layout and resolution with %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		const gradient =
			mode === 'scaleY'
				? 'linear-gradient(180deg,red 50%,blue 50%)'
				: 'linear-gradient(90deg,red 50%,blue 50%)';
		// Compare the fractional position to its snapped layout position under
		// the same filter. For stretched boxes the control paints directly.
		const render = async (underTest: boolean) => {
			const [result] = await renderFramesOnWeb({
				composition: {
					...gradientOrigin,
					width: 320,
					height: 320,
					component: () => (
						<div style={{position: 'absolute', inset: 0, background: 'white'}}>
							<div
								style={{
									position: 'absolute',
									left:
										mode === 'fractional origin'
											? underTest
												? 12.625
												: 13
											: 0,
									top: 0,
									width: mode === 'fractional origin' ? 20 : 100,
									height: 100,
									backgroundImage: gradient + ', ' + gradient,
									transformOrigin: 'top left',
									transform:
										mode === 'fractional origin' ? 'none' : mode + '(3)',
									filter:
										underTest || mode === 'fractional origin'
											? 'brightness(1)'
											: 'none',
								}}
							/>
						</div>
					),
				},
				scale: mode === 'fractional origin' ? 1.5 : 1,
				frames: [0],
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return result.blob({format: 'png'});
		};

		const reference = await render(false);
		const actual = await render(true);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('interpolates translucent stops inside transformed panels', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	await expectNativePixels({
		columns: 2,
		cases: [
			{transform: 'translateZ(12px)', width: 68, backgroundSize: '17px 100%'},
			{transform: 'scale(2)', width: 68, backgroundSize: '8.5px 100%'},
			{
				transform: 'translateX(32px) rotate(90deg)',
				width: 17,
				backgroundSize: 'auto',
			},
			{
				transform: 'translateY(17px) rotate(-90deg)',
				width: 17,
				backgroundSize: 'auto',
			},
			// The gradient spans 51 device pixels. Its bottom falls halfway
			// through a pixel below the visible frame.
			{transform: 'scale(1.5)', width: 34, height: 41, backgroundSize: 'auto'},
		].map(({transform, width, height = 32, backgroundSize}, i) => ({
			composition: {
				id: 'GradientPanel' + i,
				width: 160,
				height: 80,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								left: 46,
								top: 24,
								width,
								height,
								transformOrigin: width === 68 ? 'center' : '0 0',
								transform,
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: 0,
									backgroundImage:
										'linear-gradient(90deg, #ff0000cc, #0000ff66)',
									backgroundSize,
								}}
							/>
						</div>
					</div>
				),
			},
			frame: 0,
		})),
	});
});
