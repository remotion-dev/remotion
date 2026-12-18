import {loadFont} from '@remotion/fonts';
import {AbsoluteFill} from 'remotion';
import {expect, test, vi} from 'vitest';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {getPrecomposeRectForFilter} from '../drawing/handle-filter';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {getGradientImage} from '../drawing/repeating-gradient';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {radialOrigin} from './fixtures/radial-origin';
import {
	filteredCaption,
	repeatingGradients,
} from './fixtures/repeating-gradients';
import {captureNativeReference, compareNativePixels} from './native-reference';

for (const composition of [repeatingGradients, radialOrigin]) {
	test(`renders ${composition.id} in the DOM composer`, async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		for (let frame = 0; frame < composition.durationInFrames; frame++) {
			const reference = await captureNativeReference(composition, frame, {
				omitBackground: false,
			});
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
				`frame ${frame}`,
			).toBe(0);
		}
	});
}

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
				element,
				rootElement: host,
				transformStyleCache: new WeakMap(),
				isolated: false,
				textMeasurement: null,
			});
			expect(plan.precompositing.needsFilterPrecompositing).toBe(
				'opacity(0.5)',
			);
		}

		expect(element.getAttribute('style')).toBe(attribute);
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
	const reference = await captureNativeReference(composition, 19, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition,
			frame: 19,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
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
	expect(Math.max(...widths)).toBeLessThanOrEqual(repeatingGradients.width);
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
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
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
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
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

for (const [frame, description] of [
	[0, 'aligns offset conic stops in an HTML grid'],
	[3, 'aligns translucent conic stops on an offset SVG'],
	[
		9,
		'keeps inherited foreignObject backgrounds distinct between SVG use instances',
	],
] as const) {
	test(description, async () => {
		const reference = await captureNativeReference(repeatingGradients, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: repeatingGradients,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	});
}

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
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

for (const backgroundImage of [
	'repeating-linear-gradient(90deg, red 0 20px, blue 20px 40px)',
	'conic-gradient(red 0 50%, blue 50%)',
	'radial-gradient(circle, red 0 50px, blue 50px)',
]) {
	test(`filters the HTML background and child together for ${backgroundImage}`, async () => {
		const composition = {
			...repeatingGradients,
			component: () => (
				<AbsoluteFill style={{backgroundColor: 'white'}}>
					<div
						style={{
							position: 'absolute',
							left: 27,
							top: 19,
							width: 240,
							height: 160,
							filter: 'opacity(0.5)',
							backgroundImage,
						}}
					>
						<div style={{width: 160, height: 80, backgroundColor: 'lime'}} />
					</div>
				</AbsoluteFill>
			),
		};
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	});
}

test('radial text keeps its glyph coverage and tile origin', async () => {
	for (const backgroundRepeat of [
		'repeat',
		'no-repeat',
		'repeat-x',
		'repeat-y',
	]) {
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
							backgroundRepeat,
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
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	}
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
	const bounds = getPrecomposeRectForFilter({element, filter: 'opacity(0.5)'});
	expect([bounds.width, bounds.height]).toEqual([160, 160]);
});
for (const scenario of ['selector', 'border', 'font', 'rem']) {
	test(`gradient group preserves ${scenario}`, async () => {
		const composition = {
			...repeatingGradients,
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
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	});
}

test.for([
	'text-anchor:middle',
	'text-anchor:end',
	'dominant-baseline:central',
	'direction:rtl',
	'white-space:pre',
	'writing-mode:vertical-rl',
	'text-transform:uppercase',
	'writing-mode:vertical-rl;text-orientation:upright',
	'text-rendering:geometricPrecision',
	'font-kerning:none',
])('gradient group preserves inherited SVG %s', async (rule) => {
	const composition = {
		...repeatingGradients,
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
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});
