import {expect, test, vi} from 'vitest';
import {getBiggestBoundingClientRect} from '../get-biggest-bounding-client-rect';
import {renderFramesOnWeb} from '../index';
import '../symbol-dispose';
import {
	cropGridCell,
	cropNativeFixture,
	expectNativePixels,
	makeNativeGrid,
	expectExactPixels,
} from './expect-native-pixels';
import {gradientOrigin} from './fixtures/gradient-origin';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {renderOpaquePixels} from './utils';

test('positions gradient tiles across origins, repeats, clips and filters', async (t) => {
	// Frame 26 ends with a translucent 17px tile on black. Check every
	// pixel against the premultiplied endpoints, including the lime child.
	const strip = cropNativeFixture(gradientOrigin, {
		left: 0,
		top: 224,
		width: gradientOrigin.width,
		height: 16,
	});
	const {check} = await renderOpaquePixels(strip, 26, 1);
	for (let x = 0; x < strip.width; x++) {
		const progress = (((x - 10) % 17) + 0.5) / 17;
		const color =
			x < 10 || x >= 350
				? [255, 255, 255]
				: [Math.round(204 * (1 - progress)), 0, Math.round(102 * progress)];
		for (let y = 0; y < strip.height; y++) {
			check(x, y, x >= 10 && x < 18 && y < 8 ? [0, 255, 0] : color);
		}
	}

	if (t.task.file.projectName !== 'chromium') return;
	// Keep the rounded gradients at the origin for software Chrome.
	const frames = [
		12, 10, 11, 0, 1, 2, 3, 4, 5, 6, 8, 9, 16, 17, 23, 24, 26, 30, 31, 36, 38,
	];
	await expectNativePixels({
		columns: 3,
		cases: frames.map((frame) => ({
			composition:
				frame === 26
					? cropGridCell(gradientOrigin, {
							left: 0,
							width: strip.width,
							height: 224,
						})
					: gradientOrigin,
			frame,
		})),
	});
});

test('keeps filtered text and transformed children inside gradient clips', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// The widest shadow reaches x=300. Keep the original 360×240 containing
	// block for text layout and a margin beyond the last painted row at y=154.
	const composition = cropGridCell(gradientOrigin, {
		left: 0,
		width: 312,
		height: 168,
	});
	await expectNativePixels({
		columns: 3,
		cases: [13, 14, 19, 20, 21, 22].map((frame) => ({composition, frame})),
	});
});

// WebKit on macOS 26 dithers repeated gradients differently between
// CSS and Canvas. Keep the mixed clip screenshots there and also check
// native pixels for the fractional tile fixture on macOS 27.
test.for([
	{frames: [33, 34], scale: 1},
	{frames: [33, 34, 18, 25], scale: 2},
	{frames: [28], scale: 2},
])(
	'positions fractional gradient tiles at frames $frames, scale $scale',
	async ({frames, scale}, t) => {
		const browser = t.task.file.projectName;
		if (
			browser === 'webkit' &&
			frames.includes(33) &&
			process.env.REMOTION_TEST_DARWIN_MAJOR === '27'
		) {
			for (const frame of [33, 34])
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
			{
				columns: frames.length,
				cases: frames.map((frame) => ({composition, frame})),
			},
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
	const filters = ['brightness(1)', 'drop-shadow(24px 0 0 blue)', 'blur(3px)'];
	// Share the native reference only. Export each distant child with its
	// original viewport so the allocation guard still exercises culling.
	const grid = makeNativeGrid(
		{
			columns: filters.length,
			cases: filters.map((filter) => ({
				composition: {...scene(filter, false), id: filter},
				frame: 0,
			})),
		},
		'white',
	);
	const reference = await captureNativeReference(grid, 0, {
		omitBackground: false,
	});
	const actual = new OffscreenCanvas(grid.width, grid.height).getContext('2d')!;
	for (const [column, filter] of filters.entries()) {
		const [rendered] = await renderFramesOnWeb({
			composition: scene(filter, true),
			frames: [0],
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		actual.drawImage(await rendered.canvas(), column * grid.cellWidth, 0);
	}

	await expectExactPixels(grid, reference, await actual.canvas.convertToBlob());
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
