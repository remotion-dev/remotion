import {loadFont} from '@remotion/fonts';
import {AbsoluteFill} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {getFilterRects} from '../drawing/handle-filter';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {getGradientImage} from '../drawing/repeating-gradient';
import {inlineGradientFilter} from '../drawing/turn-svg-into-drawable';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	captureOpaqueCells,
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {radialOrigin} from './fixtures/radial-origin';
import {
	filteredCaption,
	repeatingGradients,
} from './fixtures/repeating-gradients';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testCompositions} from './utils';

test('aligns HTML and SVG conic stops and inherited foreignObject backgrounds', async (t) => {
	const grid = {
		columns: 3,
		cases: [0, 3, 9].map((frame) => ({composition: repeatingGradients, frame})),
	};
	if (t.task.file.projectName !== 'webkit') {
		await expectNativePixels(grid);
		return;
	}

	// WebKit can change its CSS tile sampling after its first paint.
	// Compare the first export with an independent native capture, then
	// check that a second export still matches the same reference.
	const composition = makeNativeGrid(grid, 'white');
	const {innerWidth, innerHeight} = window;
	t.onTestFinished(() => page.viewport(innerWidth, innerHeight));
	await page.viewport(composition.width, composition.height);
	const render = async () =>
		(
			await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const first = await render();
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const second = await render();
	const next = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	await expectExactPixels(composition, reference, first);
	await expectExactPixels(composition, reference, second);
	await expectExactPixels(composition, reference, next);
});

const svgLayerCases = (url: string, missing: string) =>
	['raster', 'zoomed', 'wrapped', 'enlarged'].map((id) => ({
		frame: 0,
		composition: {
			...repeatingGradients,
			id,
			width: 260,
			height: 160,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white'}}>
					<style>
						{'.photo{background-image:linear-gradient(transparent,transparent),url("' +
							url +
							'")}'}
					</style>
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 20,
							imageRendering: id === 'enlarged' ? 'pixelated' : undefined,
							zoom: id === 'zoomed' ? 2 : 1,
						}}
					>
						<svg
							width={100}
							height={50}
							className={
								id === 'raster' || id === 'enlarged' ? 'photo' : undefined
							}
							style={
								id === 'enlarged'
									? {backgroundSize: '80px 40px'}
									: id === 'raster'
										? {}
										: {
												backgroundImage:
													'repeating-linear-gradient(90deg,red 0 10px,blue 10px 20px)',
												filter: 'opacity(0.5)',
												boxShadow: '14px 10px 0 black',
											}
							}
						>
							{id === 'wrapped' ? (
								<>
									<style>{'foreignObject rect {fill:lime}'}</style>
									<style>
										{
											'@namespace url("http://www.w3.org/1999/xhtml"); *|foreignObject *|rect {fill:lime}'
										}
									</style>
								</>
							) : null}
							<rect
								width={32}
								height={24}
								fill="yellow"
								style={{
									mixBlendMode:
										id === 'raster' || id === 'enlarged'
											? 'multiply'
											: 'normal',
								}}
							/>
						</svg>
					</div>
					{id === 'enlarged' ? (
						<svg
							width={32}
							height={32}
							style={{
								position: 'absolute',
								top: 96,
								left: 16,
								visibility: 'hidden',
								backgroundImage:
									'linear-gradient(red,red), url("' + missing + '")',
							}}
						>
							<rect
								width={16}
								height={16}
								fill="blue"
								style={{visibility: 'visible', mixBlendMode: 'multiply'}}
							/>
						</svg>
					) : null}
				</AbsoluteFill>
			),
		},
	}));

const markerCase = {
	...repeatingGradients,
	id: 'inherited-markers',
	width: 120,
	height: 80,
	component: () => (
		<svg
			width={120}
			height={80}
			style={{
				display: 'block',
				backgroundImage: 'linear-gradient(white,white)',
			}}
		>
			<style>
				{
					':root {marker-start:url(#arrow);marker-mid:url(#arrow);marker-end:url(#arrow)}'
				}
			</style>
			<defs>
				<marker
					id="arrow"
					markerWidth="10"
					markerHeight="10"
					refX="5"
					refY="5"
					markerUnits="userSpaceOnUse"
				>
					<rect width="10" height="10" fill="red" />
				</marker>
			</defs>
			<path d="M10 50H50H90" stroke="black" strokeWidth={2} />
			<rect
				style={{mixBlendMode: 'multiply'}}
				width={8}
				height={8}
				fill="black"
			/>
		</svg>
	),
};

test('gradient groups preserve markers, selectors, borders, font units, raster layers, blending and zoom', async (t) => {
	const cases = ['selector', 'border', 'font', 'rem'].map((scenario) => {
		const composition = {
			...repeatingGradients,
			width: 144,
			height: 124,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white'}}>
					<style>
						{
							'.test-stripes{width:120px;height:100px;filter:opacity(0.5);background-image:repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)}.test-stripes[style*="filter:"]{width:240px}'
						}
					</style>
					{scenario === 'selector' ? (
						<div className="test-stripes">
							<div
								style={{backgroundColor: 'lime', width: '50%', height: 50}}
							/>
						</div>
					) : scenario === 'border' ? (
						<div
							style={{
								width: 120,
								height: 100,
								filter: 'opacity(0.5)',
								backgroundImage:
									'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
								border: '10px solid lime',
							}}
						/>
					) : (
						<svg
							width={120}
							height={100}
							style={{
								backgroundImage:
									'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
							}}
						>
							<style>{':root {font-size:32px}'}</style>
							<rect
								width={scenario === 'rem' ? '2rem' : '2em'}
								fontSize={scenario === 'rem' ? 12 : undefined}
								height="1em"
								fill="lime"
								style={{mixBlendMode: 'multiply'}}
							/>
						</svg>
					)}
				</AbsoluteFill>
			),
		};
		return {composition: {...composition, id: scenario}, frame: 0};
	});
	for (const id of ['linear', 'radial', 'blend', 'zoom']) {
		cases.push({
			frame: 0,
			composition: {
				...repeatingGradients,
				id,
				width: 144,
				height: 124,
				component: () => (
					<AbsoluteFill style={{backgroundColor: 'white'}}>
						{id === 'zoom' ? (
							<div style={{zoom: 2}}>
								<div
									style={{
										width: 54,
										height: 44,
										padding: 3,
										border: '2px solid transparent',
										backgroundOrigin: 'content-box',
										backgroundClip: 'content-box',
										backgroundSize: '17px 14px',
										backgroundImage:
											'repeating-linear-gradient(90deg,red 0 3px,blue 3px 6px)',
									}}
								/>
							</div>
						) : (
							<>
								<style>
									{
										'.gradient-linear {background:linear-gradient(#f008,#f008)} .gradient-radial {background:radial-gradient(#00f8,#00f8)} .gradient-blend {background:repeating-linear-gradient(90deg,red 0 5px,blue 5px 10px) lime;background-blend-mode:multiply}'
									}
								</style>
								<svg width={120} height={100} className={'gradient-' + id}>
									<rect
										width={40}
										height={50}
										fill="yellow"
										style={{mixBlendMode: 'multiply'}}
									/>
								</svg>
							</>
						)}
					</AbsoluteFill>
				),
			},
		});
	}

	const canvas = document.createElement('canvas');
	canvas.width = 8;
	canvas.height = 8;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = 'blue';
	ctx.fillRect(0, 0, 8, 8);
	ctx.fillStyle = 'red';
	ctx.fillRect(4, 0, 4, 8);
	const url = URL.createObjectURL(
		await new Promise<Blob>((resolve) =>
			canvas.toBlob((blob) => resolve(blob!)),
		),
	);
	t.onTestFinished(() => URL.revokeObjectURL(url));
	const image = new Image();
	image.src = url;
	await image.decode();
	// A hidden root must not fetch its missing raster. Compare the visible
	// child's paint with this engine, including WebKit's hidden SVG behavior.
	const missing = URL.createObjectURL(new Blob([]));
	URL.revokeObjectURL(missing);
	// Pack the small cases separately so each one keeps its own dimensions
	// without paying for a raster-sized cell in the reference screenshot.
	const paint = makeNativeGrid(
		{columns: 3, cases: [...cases, {composition: markerCase, frame: 0}]},
		'white',
	);
	const raster = makeNativeGrid(
		{columns: 2, cases: svgLayerCases(url, missing)},
		'white',
	);
	await expectNativePixels({
		columns: 1,
		cases: [paint, raster].map((composition, index) => ({
			composition: {...composition, id: index ? 'raster' : 'paint'},
			frame: 0,
		})),
	});
});

test('resolves percentage constraints against the original SVG parent', async () => {
	const still = await renderStillOnWeb({
		composition: {
			...repeatingGradients,
			width: 400,
			height: 160,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white'}}>
					<style>
						{
							'.constrained-svg {display:block;background:linear-gradient(red,red);filter:invert(1)}'
						}
					</style>
					<svg
						className="constrained-svg"
						width={200}
						height={80}
						style={{maxWidth: '50%', maxHeight: '50%'}}
					/>
					<svg
						className="constrained-svg"
						width={200}
						height={80}
						style={{maxInlineSize: '50%', maxBlockSize: '50%'}}
					/>
				</AbsoluteFill>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(400, 160);
	const ctx = expected.getContext('2d')!;
	ctx.fillStyle = 'white';
	ctx.fillRect(0, 0, 400, 160);
	ctx.fillStyle = 'cyan';
	ctx.fillRect(0, 0, 200, 160);
	const actual = await still.blob({format: 'png'});
	expect(
		(await compareNativePixels(await expected.convertToBlob(), actual))
			.mismatchedPixels,
	).toBe(0);
});

test('preserves layered SVG paint when the computed shorthand is empty', async () => {
	const still = await renderStillOnWeb({
		composition: {
			...repeatingGradients,
			width: 120,
			height: 40,
			component: () => (
				<svg
					width={120}
					height={40}
					style={{
						display: 'block',
						backgroundColor: 'lime',
						backgroundImage:
							'linear-gradient(red,red),linear-gradient(blue,blue)',
						backgroundPosition: 'left top, right top',
						backgroundSize: '25% 100%',
						backgroundRepeat: 'no-repeat',
					}}
				>
					<rect width={8} height={8} style={{mixBlendMode: 'multiply'}} />
				</svg>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(120, 40);
	const ctx = expected.getContext('2d')!;
	ctx.fillStyle = 'lime';
	ctx.fillRect(0, 0, 120, 40);
	ctx.fillStyle = 'red';
	ctx.fillRect(0, 0, 30, 40);
	ctx.fillStyle = 'blue';
	ctx.fillRect(90, 0, 30, 40);
	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, 8, 8);
	const reference = await expected.convertToBlob();
	const actual = await still.blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('retains root text shadows when an SVG gradient needs a blend group', async () => {
	const render = async (explicit: boolean) => {
		const still = await renderStillOnWeb({
			composition: {
				...repeatingGradients,
				width: 140,
				height: 64,
				component: () => (
					<svg
						width={140}
						height={64}
						style={{
							display: 'block',
							backgroundImage: 'linear-gradient(white,white)',
						}}
					>
						<style>{':root {text-shadow:6px 0 red}'}</style>
						<text
							x={12}
							y={40}
							fontSize={32}
							style={{textShadow: explicit ? '6px 0 red' : undefined}}
						>
							Hi
						</text>
						<rect width={8} height={8} style={{mixBlendMode: 'multiply'}} />
					</svg>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(true), await render(false)))
			.mismatchedPixels,
	).toBe(0);
});
test('renders repeating gradients and radial origins', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	// Isolate SVG stylesheets and IDs. Frames 0, 3 and 9 have native checks above.
	const frames = [1, 2, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20];
	await testCompositions({
		cases: [
			...frames.map((frame) => ({composition: repeatingGradients, frame})),
			...[0, 1, 2, 3].map((frame) => ({composition: radialOrigin, frame})),
		],
		columns: 4,
		// Native Chrome differs at 22 conic and radial edge pixels between
		// the macOS 26 runner and macOS 27. Each sheet matches its own host.
		testId:
			process.env.REMOTION_TEST_DARWIN_MAJOR === '27'
				? 'repeating-gradients-tiles-macos27'
				: 'repeating-gradients-tiles',
		scale: null,
	});
});

test('the repeating background keeps its scaled image dimensions', async (t) => {
	const element = document.createElement('div');
	element.style.backgroundImage =
		'repeating-linear-gradient(red 0 2px,blue 2px 4px)';
	document.body.appendChild(element);
	t.onTestFinished(() => element.remove());
	const image = await getGradientImage({
		context: null,
		textMask: false,
		layout: null,
		element,
		style: getComputedStyle(element),
		rect: new DOMRect(0, 0, 120, 50),
		backgroundColor: 'transparent',
		scale: 2,
	});
	expect([image?.naturalWidth, image?.naturalHeight]).toEqual([240, 100]);
});

test.for([null, 'color:blue'])(
	'restores filtered SVG style attributes after measurement (%s)',
	(attribute, t) => {
		const host = document.createElement('div');
		const sheet = document.createElement('style');
		sheet.textContent =
			'.measure-gradient {background-image: repeating-linear-gradient(red, blue 10px);filter:opacity(0.5)}';
		const element = document.createElementNS(
			'http://www.w3.org/2000/svg',
			'svg',
		);
		element.classList.add('measure-gradient');
		if (attribute !== null) element.setAttribute('style', attribute);
		host.append(sheet, element);
		document.body.append(host);
		t.onTestFinished(() => host.remove());
		{
			using plan = calculateTransforms({
				visibility: null,
				layoutTranslation: null,
				filterHandled: null,
				element,
				rootElement: host,
				transformStyleCache: new WeakMap(),
				isolated: false,
				textMeasurement: null,
			});
			const canvasFilter =
				'filter' in OffscreenCanvasRenderingContext2D.prototype;
			expect(plan.precompositing.needsFilterPrecompositing).toBe(
				canvasFilter ? 'opacity(0.5)' : null,
			);
			expect(inlineGradientFilter(element, getComputedStyle(element))).toBe(
				canvasFilter ? null : 'opacity(0.5)',
			);
		}

		expect(element.getAttribute('style')).toBe(attribute);
	},
);

test.for([21, 22, 23, 24, 25, 26])(
	'CSS filters paint the gradient and SVG content once without canvas filters (frame %i)',
	async (frame, t) => {
		if ('filter' in OffscreenCanvasRenderingContext2D.prototype) {
			t.skip();
			return;
		}

		await expectNativePixels({
			composition: repeatingGradients,
			frame,
			scale: 1,
		});
	},
);

test('a temporary SVG filter cannot activate a caption font selector', async () => {
	// Compare the same opacity group with and without the inactive selector.
	const render = async (control: boolean) =>
		(
			await renderStillOnWeb({
				composition: filteredCaption(control),
				frame: 19,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const reference = await render(true);
	const actual = await render(false);
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

for (const property of ['font-family', 'background-position']) {
	test(`a temporary SVG filter preserves ${property}`, async () => {
		if (property === 'font-family') {
			await loadFont({
				family: 'Gradient Bangers',
				url: new URL('../../../example/public/bangers.woff2', import.meta.url)
					.href,
			});
		}

		const render = async (control: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...repeatingGradients,
						component: () => (
							<AbsoluteFill style={{backgroundColor: 'white'}}>
								<style>
									{
										'.gradient-resource {filter:opacity(0.5); background-image:repeating-linear-gradient(90deg, red 0 20px, blue 20px 40px)}'
									}
								</style>
								<svg className="gradient-resource" width={360} height={240}>
									{!control && (
										<style>
											{property === 'font-family'
												? 'svg[style] text {font-family:serif !important}'
												: 'svg[style*="filter:"] {background-position:20px 0}'}
										</style>
									)}
									{property === 'font-family' && (
										<text
											x={20}
											y={120}
											fontFamily="Gradient Bangers"
											fontSize={52}
										>
											Caption
										</text>
									)}
								</svg>
							</AbsoluteFill>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await render(true);
		const actual = await render(false);
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	});
}

test('matches native opacity on an SVG caption over a repeating gradient', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges()) {
		t.skip();
		return;
	}

	const composition = filteredCaption(false);
	await expectNativePixels({composition, frame: 19, scale: 1});
});

for (const important of [false, true]) {
	test(`preserves SVG layout while grouping a gradient filter, important=${important}`, async () => {
		const render = async (control: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						...repeatingGradients,
						component: () => (
							<AbsoluteFill style={{backgroundColor: 'white'}}>
								<style>{`.gradient-layout {filter:opacity(0.5)${important ? ' !important' : ''}}`}</style>
								<svg
									className="gradient-layout"
									width={120}
									height={100}
									style={{
										backgroundImage:
											'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
									}}
								>
									{!control && (
										<style>{'svg[style*="filter:"] { width:240px }'}</style>
									)}
								</svg>
							</AbsoluteFill>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const expected = await render(true);
		const actual = await render(false);
		expect((await compareNativePixels(expected, actual)).mismatchedPixels).toBe(
			0,
		);
	});
}

const svgStripes = (oversized: boolean) => ({
	...repeatingGradients,
	width: 120,
	height: 100,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{'.wide-stripes { filter: opacity(0.5) }'}</style>
			<svg
				width={oversized ? 10000 : 120}
				height={100}
				className={oversized ? 'wide-stripes' : undefined}
				style={{
					backgroundImage:
						'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
				}}
			>
				<style>
					{
						'foreignObject {display:none !important} svg rect {fill:red} foreignObject rect {fill:lime} svg svg rect {fill:lime} svg[style*="position:"] {background:lime !important}'
					}
				</style>
				<rect
					width={80}
					height={80}
					fill="black"
					style={{mixBlendMode: oversized ? 'normal' : 'multiply'}}
				/>
				{!oversized && (
					<text x={1} y={95}>
						A
					</text>
				)}
			</svg>
		</AbsoluteFill>
	),
});

const renderStripes = async (oversized: boolean) =>
	(
		await renderStillOnWeb({
			composition: svgStripes(oversized),
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});

test('bounds the filtered SVG surface to the viewport', async (t) => {
	const widths: number[] = [];

	const original = window.OffscreenCanvas;
	window.OffscreenCanvas = new Proxy(original, {
		construct(target, args) {
			widths.push(args[0]);
			return Reflect.construct(target, args);
		},
	});
	t.onTestFinished(() => {
		window.OffscreenCanvas = original;
	});

	await renderStripes(true);
	expect(widths.length).toBeGreaterThan(0);
	expect(Math.max(...widths)).toBeLessThanOrEqual(svgStripes(true).width);
});

for (const oversized of [false, true]) {
	test(
		oversized
			? 'matches the visible part of an oversized filtered SVG'
			: 'blends SVG descendants against the repeating background',
		async () => {
			const reference = await captureNativeReference(svgStripes(oversized), 0, {
				omitBackground: false,
			});
			const actual = await renderStripes(oversized);
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		},
	);
}

test('retains inherited SVG strokes when blending against a repeating background', async () => {
	const composition = {
		...repeatingGradients,
		width: 120,
		height: 100,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<svg
					width={120}
					height={100}
					style={{
						backgroundImage:
							'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
					}}
				>
					<style>
						{':root {stroke:lime;stroke-width:4px;stroke-linecap:square}'}
					</style>
					<rect
						x={12}
						y={12}
						width={80}
						height={60}
						fill="white"
						style={{mixBlendMode: 'multiply'}}
					/>
					<path d="M 12 88 H 100" />
					<path d="M 12 80 H 100" stroke="black" strokeWidth={2} />
				</svg>
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('declines replay and retries when a gradient image fails to load', async (t) => {
	const element = document.createElement('div');
	element.style.backgroundImage = 'radial-gradient(red,blue)';
	element.style.border = '4px solid transparent';
	document.body.append(element);
	t.onTestFinished(() => element.remove());
	const paint = () =>
		getGradientImage({
			context: null,
			textMask: false,
			layout: null,
			element,
			style: getComputedStyle(element),
			rect: new DOMRect(0, 0, 120, 50),
			backgroundColor: 'transparent',
			scale: 1,
		});
	const src = vi
		.spyOn(HTMLImageElement.prototype, 'src', 'set')
		.mockImplementationOnce(function (this: HTMLImageElement) {
			this.dispatchEvent(new Event('error'));
		});
	try {
		expect(await paint()).toBeNull();
	} finally {
		src.mockRestore();
	}

	expect(await paint()).toBeInstanceOf(HTMLImageElement);
});

test('keeps offset gradients visible beyond their local tile bounds', async () => {
	const backgroundImage =
		'repeating-linear-gradient(90deg,currentColor 0 10px,blue 10px 20px)';
	const composition = {
		...repeatingGradients,
		width: 266,
		height: 186,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white', color: 'red'}}>
				<div
					style={{
						position: 'absolute',
						left: 180,
						top: 120,
						width: 80,
						height: 60,
						backgroundImage,
					}}
				/>
				<svg
					width={100}
					height={80}
					style={{
						position: 'absolute',
						left: 150,
						top: 20,
						border: '4px solid transparent',
						backgroundImage,
					}}
				>
					<rect x={20} y={20} width={30} height={30} fill="black" />
				</svg>
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('retries the authored SVG when a blend wrapper data image is blocked', async () => {
	const revoke = vi.spyOn(URL, 'revokeObjectURL');
	const src = vi
		.spyOn(HTMLImageElement.prototype, 'src', 'set')
		.mockImplementationOnce(function (this: HTMLImageElement) {
			this.dispatchEvent(new Event('error'));
		});
	try {
		const output = await renderStripes(false);
		expect(src.mock.calls[0][0]).toMatch(/^data:image\/svg/);
		expect(src.mock.calls[1][0]).toMatch(/^blob:/);
		expect(revoke).toHaveBeenCalledWith(src.mock.calls[1][0]);
		const ctx = document.createElement('canvas').getContext('2d')!;
		const image = await createImageBitmap(output);
		ctx.drawImage(image, 0, 0);
		image.close();
		expect(Array.from(ctx.getImageData(10, 10, 1, 1).data)).toEqual([
			255, 0, 0, 255,
		]);
	} finally {
		src.mockRestore();
		revoke.mockRestore();
	}
});

test('keeps fractional spaced gradient tiles aligned at CSS zoom', async () => {
	await expectNativePixels({
		scale: 1,
		composition: {
			...repeatingGradients,
			width: 360,
			height: 240,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white'}}>
					{[1, 1.25].map((zoom) => (
						<div
							key={zoom}
							style={{
								position: 'absolute',
								left: 3,
								top: zoom === 1 ? 137 : 7,
								width: 162,
								height: 102,
								zoom,
								imageRendering: zoom === 1 ? 'auto' : 'pixelated',
								backgroundColor: '#263c61',
								backgroundImage:
									'repeating-linear-gradient(90deg, #fff 0 3px, transparent 3px 12px), repeating-linear-gradient(0deg, #fff 0 3px, transparent 3px 12px)',
								backgroundSize: '54.5px 54.5px',
								backgroundPosition: '5px 2px',
								backgroundRepeat: 'space',
							}}
						/>
					))}
				</AbsoluteFill>
			),
		},
		frame: 0,
	});
});

test('keeps radial stops in layout space when the grid divides fractional pixels', async () => {
	const composition = {
		...radialOrigin,
		component: () => (
			<AbsoluteFill
				style={{
					display: 'grid',
					gridTemplateColumns: '1fr 1fr 1fr',
					gridTemplateRows: '1fr 1fr 1fr',
					gap: 11,
					padding: 12,
					backgroundColor: '#111c34',
				}}
			>
				{['repeat', 'no-repeat', 'repeat-x', 'repeat-y'].map(
					(backgroundRepeat) => (
						<div
							key={backgroundRepeat}
							style={{
								backgroundImage:
									'radial-gradient(circle at 25% 50%, #ff705c 0 16px, #47d4bd 16px 32px, #6682ff 32px)',
								backgroundRepeat,
								backgroundClip: 'border-box',
								backgroundOrigin: 'content-box',
								padding: 8,
								border: '6px solid transparent',
							}}
						/>
					),
				)}
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('filters each HTML gradient background together with its child', async () => {
	const composition = {
		...repeatingGradients,
		width: 320,
		height: 96,
		component: () => (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					flexDirection: 'row',
					padding: 8,
					gap: 8,
				}}
			>
				{[
					'repeating-linear-gradient(90deg, red 0 20px, blue 20px 40px)',
					'conic-gradient(red 0 50%, blue 50%)',
					'radial-gradient(circle, red 0 30px, blue 30px)',
				].map((backgroundImage) => (
					<div
						key={backgroundImage}
						style={{
							width: 96,
							height: 80,
							filter: 'opacity(0.5)',
							backgroundImage,
						}}
					>
						<div style={{width: 64, height: 40, backgroundColor: 'lime'}} />
					</div>
				))}
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('radial text keeps its glyph coverage and tile origin', async () => {
	const composition = {
		...radialOrigin,
		component: () => (
			<AbsoluteFill style={{backgroundColor: '#111c34'}}>
				<div
					style={{
						position: 'absolute',
						left: 186,
						top: 102,
						width: 162,
						height: 126,
						boxSizing: 'border-box',
						border: '8px solid transparent',
						padding: '12px 16px',
						backgroundImage:
							'radial-gradient(circle at 25% 50%, #ff705c 0 30px, #47d4bd 30px 60px, #6682ff 60px)',
						backgroundClip: 'text',
						backgroundRepeat: 'repeat-x',
						backgroundOrigin: 'padding-box',
						font: 'bold 36px Arial',
						color: 'transparent',
						display: 'flex',
						alignItems: 'center',
					}}
				>
					HELLO
				</div>
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('gradient group captures blurred descendants', (t) => {
	const element = document.createElement('div');
	element.style.cssText =
		'position:absolute;left:50px;top:50px;width:100px;height:100px;filter:opacity(0.5);background-image:conic-gradient(red,blue)';
	const child = document.createElement('div');
	child.style.cssText =
		'width:100px;height:100px;background:lime;filter:blur(10px)';
	element.append(child);
	document.body.append(element);
	t.onTestFinished(() => element.remove());
	const options = {element, filter: 'opacity(0.5)', filterRoot: null};
	const bounds = getFilterRects({
		...options,
		projected: false,
		omitShadow: null,
	}).input;
	expect([bounds.width, bounds.height]).toEqual([160, 160]);
});
test.for([
	'text-anchor:middle;white-space:pre;font-kerning:none',
	'text-anchor:end;dominant-baseline:central;text-rendering:geometricPrecision',
	'direction:rtl;text-transform:uppercase',
	'writing-mode:vertical-rl',
	'writing-mode:vertical-rl;text-orientation:upright',
])('gradient group preserves inherited SVG %s', async (rule) => {
	const composition = {
		...repeatingGradients,
		width: 180,
		height: 120,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<svg
					width={180}
					height={120}
					style={{
						backgroundImage:
							'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
					}}
				>
					<style>{`:root {${rule}}`}</style>
					<rect
						width={20}
						height={20}
						fill="lime"
						style={{mixBlendMode: 'multiply'}}
					/>
					<text x={90} y={40} fontSize={20}>
						{'AV  xy'}
					</text>
					<text x={90} y={90} fontSize={20} textAnchor="start">
						Hi
					</text>
				</svg>
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('preserves the border box and applies filters once on blended SVG backgrounds', async () => {
	const composition = {
		...repeatingGradients,
		width: 1024,
		height: 100,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`
 .svg-gradient-box { background: linear-gradient(red, red); }
 .svg-padded, .svg-bordered, .svg-inset { padding: 10px; }
 .svg-bordered, .svg-inset { border: 4px solid rgba(0, 255, 0, 0.5); }
 .svg-inset { box-sizing: border-box; }
 .svg-shadow { box-shadow: inset 8px 0 lime, 4px 4px blue; }
 `}</style>
				{[
					'svg-inverted',
					'svg-padded',
					'svg-bordered',
					'svg-inset',
					'svg-shadow',
				].map((name, index) => (
					<svg
						key={name}
						className={`svg-gradient-box ${name}`}
						width={100}
						height={50}
						style={{
							position: 'absolute',
							top: 10,
							left: 10 + index * 140,
							filter:
								name === 'svg-inverted' || name === 'svg-inset'
									? 'invert(1)'
									: undefined,
						}}
					>
						<rect
							width={20}
							height={20}
							fill="lime"
							style={{mixBlendMode: 'multiply'}}
						/>
					</svg>
				))}
				{/* Keep both outlines within one software Chrome raster tile. */}
				{['blur(3px)', 'contrast(0.7)'].map((filter, index) => (
					<svg
						key={filter}
						width={80}
						height={60}
						style={{
							position: 'absolute',
							left: 792 + index * 120,
							top: 20,
							filter,
							boxSizing: 'border-box',
							outline: '8px double red',
							borderRadius: 12,
							backgroundImage:
								index === 1
									? 'repeating-linear-gradient(90deg, red 0 8px, blue 8px 16px)'
									: 'radial-gradient(red,blue)',
						}}
					>
						<rect x={8} y={10} width={26} height={20} fill="lime" />
					</svg>
				))}
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('keeps the rounded border outside a blended SVG background clip', async (t) => {
	const composition = {
		...repeatingGradients,
		width: 240,
		height: 100,
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white', flexDirection: 'row'}}>
				<style>{`
 .clipped-blend {background:linear-gradient(red,red);border:8px solid lime;border-radius:28px;box-sizing:border-box;}
 .padding-clip {background-clip:padding-box;}
`}</style>
				{['border-clip', 'padding-clip'].map((name) => (
					<svg
						key={name}
						className={`clipped-blend ${name}`}
						width={120}
						height={100}
					>
						<rect
							x={50}
							y={40}
							width={10}
							height={10}
							fill="lime"
							style={{mixBlendMode: 'multiply'}}
						/>
					</svg>
				))}
			</AbsoluteFill>
		),
	};
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	for (const x of [0, 120]) {
		const sample = (dx: number, y: number) =>
			Array.from(ctx.getImageData(x + dx, y, 1, 1).data);
		expect(sample(0, 0)).toEqual([255, 255, 255, 255]);
		expect(sample(60, 4)).toEqual([0, 255, 0, 255]);
		// Inside the outer curve but outside the rounded padding edge.
		expect(sample(11, 11)).toEqual([0, 255, 0, 255]);
		expect(sample(20, 20)).toEqual([255, 0, 0, 255]);
		// Native Firefox isolates the child from the gradient here.
		expect(sample(62, 52)).toEqual(
			t.task.file.projectName === 'firefox' ? [0, 255, 0, 255] : [0, 0, 0, 255],
		);
	}
});

test.for([
	{name: 'none', style: {filter: 'none'}, zoom: 1},
	{name: 'invert', style: {filter: 'invert(1)'}, zoom: 1},
	{name: 'content-box', style: {backgroundClip: 'content-box'}, zoom: 1},
	{
		name: 'filtered content clip',
		zoom: 1,
		style: {filter: 'invert(1)', backgroundClip: 'content-box'},
	},
	{
		name: 'filtered layered clip',
		zoom: 1,
		style: {
			filter: 'invert(1)',
			backgroundImage: 'linear-gradient(red,red),linear-gradient(blue,blue)',
			backgroundClip: 'content-box,padding-box',
		},
	},
	{name: 'padding-box', style: {backgroundClip: 'padding-box'}, zoom: 1},
	{
		name: 'repeated content clips',
		style: {
			backgroundImage: 'linear-gradient(red,red),linear-gradient(blue,blue)',
			backgroundClip: 'content-box,content-box',
		},
		zoom: 1,
	},
	{
		name: 'three clips with transparent layers',
		style: {
			backgroundImage:
				'linear-gradient(rgba(255,0,0,0.5),rgba(255,0,0,0.5)),linear-gradient(blue,blue),linear-gradient(yellow,yellow)',
			backgroundClip: 'content-box,padding-box,border-box',
			borderColor: 'transparent',
		},
		zoom: 1,
	},
	{
		name: 'content over padding',
		style: {
			backgroundImage: 'linear-gradient(red,red),linear-gradient(blue,blue)',
			backgroundClip: 'content-box,padding-box',
		},
		zoom: 1,
	},
	{
		name: 'padding over content',
		style: {
			backgroundImage:
				'linear-gradient(to right,transparent 50%,red 50%),linear-gradient(blue,blue)',
			backgroundClip: 'padding-box,content-box',
		},
		zoom: 2,
	},
	{
		name: 'two gradient layers',
		style: {
			backgroundImage: 'linear-gradient(red,red),linear-gradient(blue,blue)',
			backgroundOrigin: 'content-box',
			backgroundSize: '50% 100%',
			backgroundRepeat: 'no-repeat',
			backgroundPosition: 'left top,right top',
		},
		zoom: 1,
	},
	{
		name: 'three gradient layers',
		style: {
			backgroundImage:
				'linear-gradient(red,red),linear-gradient(blue,blue),linear-gradient(cyan,cyan)',
			backgroundOrigin: 'content-box,padding-box',
			backgroundSize: '50% 50%,25% 100%,100% 25%',
			backgroundRepeat: 'no-repeat',
			backgroundPosition: 'center, right top, left bottom',
		},
		zoom: 2,
	},
	...(
		[
			'round no-repeat',
			'space no-repeat',
			'no-repeat round',
			'no-repeat space',
		] as const
	).map((backgroundRepeat) => ({
		name: backgroundRepeat,
		style: {
			backgroundImage: backgroundRepeat.startsWith('no-repeat')
				? 'linear-gradient(red 50%,blue 50%)'
				: 'linear-gradient(to right,red 50%,blue 50%)',
			backgroundOrigin: 'content-box',
			backgroundSize: '30px 18px',
			backgroundRepeat,
		},
		zoom: 1,
	})),
	{
		name: 'space after a none layer',
		style: {
			backgroundImage: 'none, linear-gradient(to right,red 50%,blue 50%)',
			backgroundOrigin: 'content-box',
			backgroundSize: '30px 18px',
			backgroundRepeat: 'space no-repeat',
		},
		zoom: 1,
	},
	{name: 'inset control', style: {boxShadow: 'none'}, zoom: 1},
	{name: 'inset shadow', style: {boxShadow: 'inset 8px 0 black'}, zoom: 1},
	{
		name: 'inset over background',
		style: {border: 'none', padding: 0, boxShadow: 'inset 8px 0 black'},
		zoom: 1,
	},
	{
		name: 'inset clipped content background',
		style: {backgroundClip: 'content-box', boxShadow: 'inset 8px 0 black'},
		zoom: 1,
	},
	{
		name: 'inset mixed clips',
		style: {
			backgroundImage: 'linear-gradient(red,red), linear-gradient(blue,blue)',
			backgroundClip: 'content-box, border-box',
			boxShadow: 'inset 8px 0 black',
		},
		zoom: 1,
	},
	{name: 'inset zoom', style: {boxShadow: 'inset 8px 0 black'}, zoom: 2},
	{
		name: 'inset with spread',
		style: {boxShadow: 'inset 0 0 0 10px black'},
		zoom: 1,
	},
	{name: 'zoomed content-box', style: {backgroundClip: 'content-box'}, zoom: 2},
	{
		name: 'blend',
		style: {
			background: 'linear-gradient(white,white) red',
			backgroundBlendMode: 'multiply',
		},
		zoom: 1,
	},
] as const)(
	'keeps the border and padding when a blended SVG requires a blob URL with $name',
	async ({style, zoom}) => {
		const composition = {
			...repeatingGradients,
			width: 120 * zoom,
			height: 80 * zoom,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white', zoom}}>
					<style>
						{
							'.blob-box {background:linear-gradient(red,red);border:6px solid lime;padding:4px;box-sizing:border-box}'
						}
					</style>
					<svg className="blob-box" style={style} width={120} height={80}>
						<rect
							width={20}
							height={20}
							fill={'boxShadow' in style ? 'lime' : 'black'}
							style={{
								mixBlendMode: 'boxShadow' in style ? 'screen' : 'multiply',
							}}
						/>
					</svg>
				</AbsoluteFill>
			),
		};
		const render = async () =>
			(
				await renderStillOnWeb({
					composition,
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await render();

		const src = vi
			.spyOn(HTMLImageElement.prototype, 'src', 'set')
			.mockImplementationOnce(function (this: HTMLImageElement) {
				this.dispatchEvent(new Event('error'));
			});
		try {
			const fallback = await render();
			// A zoomed WebKit SVG also needs standalone paint on the first load.
			// Check the shadow itself independently of the retry comparison.
			if ('boxShadow' in style && style.boxShadow !== 'none') {
				const bitmap = await createImageBitmap(fallback);
				try {
					const ctx = new OffscreenCanvas(
						bitmap.width,
						bitmap.height,
					).getContext('2d')!;
					ctx.drawImage(bitmap, 0, 0);
					const x = 'border' in style ? 4 : 8;
					expect(
						Array.from(ctx.getImageData(x * zoom, 40 * zoom, 1, 1).data),
					).toEqual([0, 0, 0, 255]);
				} finally {
					bitmap.close();
				}
			}

			expect(src.mock.calls[1][0]).toMatch(/^blob:/);
			expect(
				(await compareNativePixels(reference, fallback)).mismatchedPixels,
			).toBe(0);
		} finally {
			src.mockRestore();
		}
	},
);

test('keeps media rules matched to the page when a gradient filter expands the image', async () => {
	// Blur expands the serialized SVG from 100px to 168px. The live
	// composition and the original viewport both fall outside this range.
	const render = async (conditional: boolean) => {
		const still = await renderStillOnWeb({
			composition: {
				...repeatingGradients,
				width: 160,
				height: 120,
				component: () => (
					<AbsoluteFill
						style={{
							backgroundColor: 'white',
							alignItems: 'center',
							justifyContent: 'center',
						}}
					>
						<svg
							width={100}
							height={80}
							style={{
								backgroundImage: 'linear-gradient(red, red)',
								filter: 'blur(10px)',
							}}
						>
							<style>
								{conditional
									? '@media (min-width: 161px) and (max-width: 200px) {.left-media {fill:blue}} @media not all and (min-width: 161px) and (max-width: 200px) {.left-media {fill:lime}}'
									: '.left-media {fill:lime}'}
							</style>
							<style
								media={
									conditional
										? 'not all and (min-width: 161px) and (max-width: 200px)'
										: 'all'
								}
							>
								{'.right-media {fill:cyan}'}
							</style>
							<rect className="left-media" width={50} height={80} />
							<rect className="right-media" x={50} width={50} height={80} />
						</svg>
					</AbsoluteFill>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	const reference = await render(false);
	expect(
		(await compareNativePixels(reference, await render(true))).mismatchedPixels,
	).toBe(0);
});

test('keeps filtered shadows and structural rules on a gradient SVG', async () => {
	const render = async (explicit: boolean) => {
		const still = await renderStillOnWeb({
			composition: {
				...repeatingGradients,
				width: 160,
				height: 120,
				// The explicit reference uses only opaque fills in final paint order.
				component: () =>
					explicit ? (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<div
								style={{
									position: 'absolute',
									top: 10,
									left: 16,
									width: 104,
									height: 76,
									backgroundColor: 'magenta',
								}}
							/>
							<div
								style={{
									position: 'absolute',
									top: 30,
									left: 36,
									width: 100,
									height: 72,
									backgroundColor: 'yellow',
								}}
							/>
							<div
								style={{
									position: 'absolute',
									top: 22,
									left: 24,
									width: 100,
									height: 72,
									backgroundColor: 'cyan',
								}}
							/>
							<div
								style={{
									position: 'absolute',
									top: 22,
									left: 24,
									width: 32,
									height: 32,
									backgroundColor: 'yellow',
								}}
							/>
						</AbsoluteFill>
					) : (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<span>
								<svg
									width={100}
									height={72}
									style={{
										position: 'absolute',
										top: 22,
										left: 24,
										filter: 'invert(1)',
										backgroundImage: 'linear-gradient(red,red)',
										boxShadow: '12px 8px blue, -6px -10px 0 2px lime',
									}}
								>
									<style>
										{
											'svg:nth-child(2) rect {fill: lime} svg:only-child rect {fill:blue} div > svg:only-child rect {fill:lime}'
										}
									</style>
									<rect width={32} height={32} />
								</svg>
							</span>
						</AbsoluteFill>
					),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	const reference = await render(true);
	const normal = await render(false);
	const src = vi
		.spyOn(HTMLImageElement.prototype, 'src', 'set')
		.mockImplementationOnce(function (this: HTMLImageElement) {
			this.dispatchEvent(new Event('error'));
		});
	try {
		const retry = await render(false);
		expect(src.mock.calls[1][0]).toMatch(/^blob:/);
		expect
			.soft((await compareNativePixels(reference, normal)).mismatchedPixels)
			.toBe(0);
		expect((await compareNativePixels(reference, retry)).mismatchedPixels).toBe(
			0,
		);
	} finally {
		src.mockRestore();
	}
});

test('filters a visible child of a hidden gradient SVG once', async () => {
	const render = async (gradient: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...repeatingGradients,
					width: 120,
					height: 80,
					component: () => (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<svg
								width={120}
								height={80}
								style={{
									visibility: 'hidden',
									filter: 'drop-shadow(24px 0px 0px red)',
									backgroundImage: gradient
										? 'linear-gradient(blue,blue)'
										: 'none',
								}}
							>
								<rect
									x={10}
									y={10}
									width={20}
									height={20}
									visibility="visible"
									fill="black"
								/>
							</svg>
						</AbsoluteFill>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});

test.for([
	'attribute',
	'inline',
	'rule',
	'transform',
	'translate',
	'transform-origin',
	'outline',
	'outline without blend',
	'html-inline',
	'html-sheet',
	'html-font',
	'html-font-rule',
	'inline-variable',
	'sheet-variable',
	'inherited-variable',
] as const)(
	'preserves SVG geometry when grouping gradient paint (%s)',
	async (mode) => {
		const render = async (reference: boolean) => {
			const Component = () => {
				const length = reference ? window.innerWidth * 0.05 + 'px' : '5vw';
				return (
					<AbsoluteFill
						style={{
							backgroundColor: 'white',
							alignItems: 'center',
							justifyContent: 'center',
						}}
					>
						{mode.startsWith('outline') && reference ? (
							<style>
								{
									'.outlined-svg{outline:8px solid rgba(0,0,255,0.5);outline-offset:-8px}'
								}
							</style>
						) : null}
						<svg
							className="outlined-svg"
							width={100}
							height={80}
							style={{
								backgroundImage: 'linear-gradient(red,red)',
								...(mode.startsWith('outline')
									? reference
										? {}
										: {
												outline: '8px solid rgba(0,0,255,0.5)',
												outlineOffset: -8,
											}
									: {filter: 'blur(10px)'}),
							}}
						>
							{mode.startsWith('html-') ? (
								<foreignObject width={100} height={80}>
									{mode === 'html-font-rule' ? (
										<style>{'.viewport-html {font-size:' + length + '}'}</style>
									) : null}
									{mode === 'html-sheet' ? (
										<style>{'.viewport-html {width:' + length + '}'}</style>
									) : null}
									<div
										className="viewport-html"
										style={{
											fontSize: mode === 'html-font' ? length : undefined,
											width: mode === 'html-inline' ? length : undefined,
											height: 40,
											backgroundColor: 'lime',
										}}
									>
										{mode.startsWith('html-font') ? (
											<span
												style={{
													display: 'block',
													marginLeft: 42,
													width: '1em',
													height: '0.5em',
													background: 'blue',
												}}
											>
												A
											</span>
										) : null}
									</div>
								</foreignObject>
							) : null}
							{mode === 'sheet-variable' ? (
								<style>
									{'.viewport-rect{--size:' + length + '; width:var(--size)}'}
								</style>
							) : null}
							{mode === 'inherited-variable' ? (
								<style>
									{'.outlined-svg{--base:' +
										length +
										'; --size:var(--base)} .viewport-rect{width:var(--size)}'}
								</style>
							) : null}
							{mode === 'rule' ? (
								<style>{'.viewport-rect {width:' + length + '}'}</style>
							) : null}
							<rect
								className="viewport-rect"
								width={mode === 'attribute' ? length : 40}
								height={80}
								fill="black"
								style={{
									width: mode === 'inline' ? length : undefined,
									...(mode === 'inline-variable'
										? {'--size': length, width: 'var(--size)'}
										: {}),
									transform:
										mode === 'transform'
											? 'translateX(' + length + ')'
											: mode === 'transform-origin'
												? 'rotate(45deg)'
												: undefined,
									translate: mode === 'translate' ? length : undefined,
									transformOrigin:
										mode === 'transform-origin' ? length + ' 50%' : undefined,
									mixBlendMode: mode === 'outline' ? 'multiply' : 'normal',
								}}
							/>
						</svg>
					</AbsoluteFill>
				);
			};

			return (
				await renderStillOnWeb({
					composition: {
						...repeatingGradients,
						width: 160,
						height: 120,
						component: Component,
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(true), await render(false)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.for([
	{
		name: 'space viewport',
		zoom: 1,
		style: {
			width: 120,
			height: 80,
			padding: 10,
			backgroundOrigin: 'content-box',
			backgroundClip: 'content-box',
			backgroundSize: '30px 20px',
			backgroundRepeat: 'space no-repeat',
			filter: 'blur(10px)',
		},
	},
	{
		name: 'space viewport exposed',
		zoom: 1,
		style: {
			width: 120,
			height: 80,
			padding: 10,
			backgroundOrigin: 'content-box',
			backgroundSize: '30px 20px',
			backgroundRepeat: 'space no-repeat',
			filter: 'blur(10px)',
		},
	},
	{
		name: 'space viewport vertical',
		zoom: 1,
		style: {
			width: 120,
			height: 80,
			padding: 10,
			backgroundOrigin: 'content-box',
			backgroundClip: 'content-box',
			backgroundSize: '30px 18px',
			backgroundRepeat: 'no-repeat space',
			filter: 'blur(10px)',
		},
	},
	{
		name: 'only child border',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			filter: 'invert(1)',
		},
	},
	{
		name: 'mixed borders',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			filter: 'invert(1)',
		},
	},
	{
		name: 'single filtered edge',
		zoom: 1,
		style: {borderLeft: '6px solid blue', filter: 'invert(1)'},
	},
	{
		name: 'asymmetric borders with 2px blur',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			borderWidth: '2px 6px 4px 8px',
			filter: 'blur(2px)',
		},
	},
	{
		name: 'asymmetric borders with 3px blur',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			borderWidth: '2px 6px 4px 8px',
			filter: 'blur(3px)',
		},
	},
	{
		name: 'mixed borders with 2px blur',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			filter: 'blur(2px)',
		},
	},
	{
		name: 'uniform border with 2px blur',
		zoom: 1,
		style: {border: '4px solid lime', filter: 'blur(2px)'},
	},
	{
		name: 'inverted asymmetric borders',
		zoom: 1,
		style: {
			border: '4px solid lime',
			borderColor: 'lime blue yellow black',
			borderWidth: '2px 6px 4px 8px',
			filter: 'invert(1)',
		},
	},
	{
		name: 'blurred border',
		zoom: 1,
		style: {border: '4px solid lime', filter: 'blur(3px)'},
	},
	{
		name: 'rounded blur',
		zoom: 1,
		style: {borderRadius: '16px', filter: 'blur(3px)'},
	},
	{name: 'blur halo', zoom: 1, style: {filter: 'blur(10px)'}},
	{
		name: 'offset shadow',
		zoom: 1,
		style: {filter: 'drop-shadow(12px 8px 2px blue)'},
	},
	// Only the CSS filter fallback reconstructs the outline in SVG.
	...('filter' in OffscreenCanvasRenderingContext2D.prototype
		? []
		: [
				{
					name: 'rounded outline',
					zoom: 1,
					style: {
						borderRadius: '16px',
						outline: '4px solid lime',
						outlineOffset: 2,
						filter: 'invert(1)',
					},
				},
				{
					name: 'mixed outline',
					zoom: 1,
					style: {
						borderRadius: '16px 0 12px 8px',
						outline: '4px solid lime',
						outlineOffset: 2,
						filter: 'invert(1)',
					},
				},
			]),
	{name: 'background replay', zoom: 1, style: {}},
	{
		name: 'outer outline',
		zoom: 1,
		style: {outline: '4px solid lime', outlineOffset: 2, filter: 'invert(1)'},
	},
	{
		name: 'rotated shadow',
		zoom: 1,
		style: {filter: 'drop-shadow(10px 0 0 black)', transform: 'rotate(90deg)'},
	},
	{
		name: 'zoomed inset outline',
		zoom: 2,
		style: {
			outline: '4px solid rgba(0,0,255,0.5)',
			outlineOffset: -4,
			filter: 'invert(1)',
		},
	},
	{
		name: 'scaled shadow',
		zoom: 1,
		style: {filter: 'drop-shadow(10px 0 0 black)', transform: 'scale(1.5, 1)'},
	},
])(
	'keeps $name on a filtered SVG blob retry',
	async ({name, style, zoom}, t) => {
		// Firefox still rounds overlapping SVG and background edge coverage
		// differently on the standalone path.
		if ('borderRadius' in style && t.task.file.projectName === 'firefox')
			return t.skip();
		const composition = {
			...repeatingGradients,
			width: 200 * zoom,
			height: 160 * zoom,
			component: () => (
				<AbsoluteFill
					style={{
						backgroundColor: 'white',
						zoom,
						alignItems: 'center',
						justifyContent: 'center',
					}}
				>
					<svg
						width={80}
						height={60}
						style={{backgroundImage: 'linear-gradient(red,red)', ...style}}
					>
						{name === 'background replay' ? (
							<style>
								{'image {display:none} rect {mix-blend-mode:multiply}'}
							</style>
						) : name === 'only child border' ? (
							<style>
								{
									'svg:only-child rect {fill:lime} g rect {fill:blue!important} image {opacity:0!important}'
								}
							</style>
						) : null}
						<rect width={40} height={60} fill="black" />
					</svg>
				</AbsoluteFill>
			),
		};
		const render = async () =>
			(
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// The normal SVG keeps the decorations and filter in the same CSS
		// group. A blob retry must reconstruct that group without foreignObject.
		const normal = await render();
		const src = vi
			.spyOn(HTMLImageElement.prototype, 'src', 'set')
			.mockImplementationOnce(function (this: HTMLImageElement) {
				this.dispatchEvent(new Event('error'));
			});
		try {
			const actual = await render();
			expect(src.mock.calls[1][0]).toMatch(/^blob:/);
			expect((await compareNativePixels(normal, actual)).mismatchedPixels).toBe(
				0,
			);
		} finally {
			src.mockRestore();
		}
	},
);

test('keeps inherited text alignment inside a blended foreignObject', async () => {
	const composition = {
		...repeatingGradients,
		width: 120,
		height: 60,
		component: () => (
			<AbsoluteFill style={{background: 'white'}}>
				<svg
					width={120}
					height={60}
					style={{background: 'linear-gradient(white,white)'}}
				>
					<style>
						{':root {text-align:center} foreignobject {display:none}'}
					</style>
					<foreignObject
						width={120}
						height={60}
						style={{mixBlendMode: 'multiply'}}
					>
						<div style={{lineHeight: 0}}>
							<span
								style={{
									display: 'inline-block',
									width: 20,
									height: 20,
									background: 'red',
								}}
							/>
						</div>
					</foreignObject>
				</svg>
			</AbsoluteFill>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('keeps raster sizing on mixed SVG blob retries', async (t) => {
	const cases = await Promise.all(
		['50% 100%', 'contain', 'auto 50%'].map(async (size) => {
			const canvas = document.createElement('canvas');
			canvas.width = 8;
			canvas.height = 8;
			const ctx = canvas.getContext('2d')!;
			ctx.fillStyle = 'red';
			ctx.fillRect(0, 0, 8, 8);
			if (size === '50% 100%') {
				ctx.fillStyle = 'blue';
				ctx.fillRect(4, 0, 4, 8);
			}

			const url = URL.createObjectURL(
				(await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve)))!,
			);
			t.onTestFinished(() => URL.revokeObjectURL(url));
			const composition = {
				...repeatingGradients,
				id: size,
				width: 120,
				height: 70,
				component: () => (
					<AbsoluteFill
						style={{
							background: 'white',
							imageRendering: size === '50% 100%' ? 'pixelated' : 'auto',
						}}
					>
						<svg
							width={100}
							height={50}
							style={{
								boxSizing: 'content-box',
								padding: 10,
								backgroundImage:
									'linear-gradient(transparent,transparent),url("' + url + '")',
								backgroundOrigin: 'content-box',
								backgroundSize: size,
								backgroundRepeat: 'no-repeat',
							}}
						>
							<rect
								width={10}
								height={10}
								fill="black"
								style={{mixBlendMode: 'multiply'}}
							/>
						</svg>
					</AbsoluteFill>
				),
			};
			return {composition, frame: 0};
		}),
	);
	const references = await captureOpaqueCells(cases, 3);
	for (const [index, {composition}] of cases.entries()) {
		const reference = references[index];
		const set = Object.getOwnPropertyDescriptor(
			HTMLImageElement.prototype,
			'src',
		)!.set!;
		const src = vi
			.spyOn(HTMLImageElement.prototype, 'src', 'set')
			.mockImplementation(function (this: HTMLImageElement, value: string) {
				if (value.startsWith('data:image/svg+xml'))
					this.dispatchEvent(new Event('error'));
				else set.call(this, value);
			});
		try {
			const still = await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			expect(
				src.mock.calls.some(([value]) =>
					value.startsWith('data:image/svg+xml'),
				),
			).toBe(true);
			expect(
				(
					await compareNativePixels(
						reference,
						await still.blob({format: 'png'}),
					)
				).mismatchedPixels,
			).toBe(0);
		} finally {
			src.mockRestore();
		}
	}
});

test.for([1, 1.5, 2])(
	'retains the blur halo when isolating a translucent gradient SVG at zoom %s',
	async (zoom) => {
		const render = async (onSvg: boolean) => {
			const still = await renderStillOnWeb({
				composition: {
					...repeatingGradients,
					width: 200 * zoom,
					height: 200 * zoom,
					component: () => (
						<AbsoluteFill style={{zoom, opacity: onSvg ? 1 : 0.5}}>
							<svg
								width={100}
								height={100}
								style={{
									position: 'absolute',
									left: 50,
									top: 50,
									opacity: onSvg ? 0.5 : 1,
									backgroundImage: 'linear-gradient(red,red)',
									filter: 'blur(10px)',
								}}
							>
								<rect width={50} height={100} fill="blue" />
							</svg>
						</AbsoluteFill>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return still.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);
test.for(
	['space', 'round'].flatMap((repeat) =>
		['root scope', 'media rule', 'style media', 'viewport width'].map(
			(mode) => ({repeat, mode}),
		),
	),
)('preserves $mode on a $repeat SVG retry', async ({repeat, mode}) => {
	// Match the page and original 120px image. On retry, space
	// expands the viewport to 170px and round contracts it to 112px.
	const round = repeat === 'round';
	const media = round
		? '(min-width:116px)'
		: '(max-width:150px), (min-width:201px)';
	const render = async (conditional: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...repeatingGradients,
					width: 120,
					height: 80,
					component: () => (
						<svg
							width={120}
							height={80}
							style={{
								boxSizing: 'border-box',
								padding: round ? 0 : 10,
								border: round ? '4px solid black' : undefined,
								backgroundImage: 'linear-gradient(red,red)',
								backgroundOrigin: 'content-box',
								backgroundSize: '30px 18px',
								backgroundRepeat: round ? 'round' : 'space no-repeat',
							}}
						>
							<style
								media={conditional && mode === 'style media' ? media : 'all'}
							>
								{conditional && mode === 'root scope'
									? '@scope (:root) { .spaced {fill:lime} }'
									: conditional && mode === 'media rule'
										? `@media ${media} { .spaced {fill:lime} }`
										: '.spaced {fill:lime}'}
							</style>
							<rect
								className="spaced"
								width={
									mode === 'viewport width'
										? conditional
											? '3vw'
											: window.innerWidth * 0.03
										: 40
								}
								height={40}
								style={{mixBlendMode: 'screen'}}
							/>
						</svg>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const expected = await render(false);
	const src = vi
		.spyOn(HTMLImageElement.prototype, 'src', 'set')
		.mockImplementationOnce(function (this: HTMLImageElement) {
			this.dispatchEvent(new Event('error'));
		});
	try {
		const actual = await render(true);
		expect(src.mock.calls[1][0]).toMatch(/^blob:/);
		expect((await compareNativePixels(expected, actual)).mismatchedPixels).toBe(
			0,
		);
	} finally {
		src.mockRestore();
	}
});

test('keeps the authored scope open through a synthetic SVG viewport', async (t) => {
	if (!window.CSSScopeRule) return t.skip();
	const render = async (scoped: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					...repeatingGradients,
					width: 48,
					height: 24,
					component: () => (
						<svg
							width={48}
							height={24}
							style={{backgroundImage: 'linear-gradient(red,red)'}}
						>
							<style>
								{scoped
									? '@scope (:root) to (foreignObject) { .scope-probe { fill:lime } }'
									: '.scope-probe {fill:lime}'}
							</style>
							<rect
								width={24}
								height={24}
								className="scope-probe"
								style={{mixBlendMode: 'screen'}}
							/>
						</svg>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});

test.for([20, 28, 26])(
	'preserves both space distributions on an SVG retry with a %ipx second tile',
	async (width) => {
		const render = async () =>
			(
				await renderStillOnWeb({
					composition: {
						...repeatingGradients,
						width: 120,
						height: 80,
						component: () => (
							<svg
								width={120}
								height={80}
								style={{
									boxSizing: 'border-box',
									padding: 10,
									backgroundImage:
										'linear-gradient(red,red),linear-gradient(blue,blue)',
									backgroundOrigin: 'content-box',
									backgroundPosition: '0 0,0 30px',
									backgroundSize:
										width === 26
											? '30px 17px,26px 16px'
											: '30px 18px,' + width + 'px 18px',
									backgroundRepeat: width === 26 ? 'space' : 'space no-repeat',
								}}
							>
								<rect
									width={40}
									height={50}
									fill="lime"
									style={{mixBlendMode: 'screen'}}
								/>
							</svg>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const expected = await render();
		const src = vi
			.spyOn(HTMLImageElement.prototype, 'src', 'set')
			.mockImplementationOnce(function (this: HTMLImageElement) {
				this.dispatchEvent(new Event('error'));
			});
		try {
			const actual = await render();
			expect(src.mock.calls[1][0]).toMatch(/^blob:/);
			expect(
				(await compareNativePixels(expected, actual)).mismatchedPixels,
			).toBe(0);
		} finally {
			src.mockRestore();
		}
	},
);

test('preserves child filters inherited from an SVG gradient group', async () => {
	const render = async (explicit: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'gradient-inherited-filter',
				width: 100,
				height: 100,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<svg
						width={100}
						height={100}
						style={{
							filter: 'blur(2px)',
							boxShadow: '2px 2px red',
							backgroundImage:
								'linear-gradient(transparent,transparent),linear-gradient(white,white)',
						}}
					>
						<style>{'rect:not([style]){filter:inherit;fill:red}'}</style>
						<rect
							x={25}
							y={25}
							width={50}
							height={50}
							fill={explicit ? 'red' : 'black'}
							style={explicit ? {filter: 'blur(2px)'} : undefined}
						/>
					</svg>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	const control = await render(true);
	const serializer = vi.spyOn(XMLSerializer.prototype, 'serializeToString');
	try {
		const inherited = await render(false);
		expect(
			(await compareNativePixels(control, inherited)).mismatchedPixels,
		).toBe(0);
		expect(
			serializer.mock.results.some(
				({value}) =>
					new DOMParser()
						.parseFromString(String(value), 'image/svg+xml')
						.querySelector('rect')?.style.filter === 'blur(2px)',
			),
		).toBe(true);
	} finally {
		serializer.mockRestore();
	}
});
