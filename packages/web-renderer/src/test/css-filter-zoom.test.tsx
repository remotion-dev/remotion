import {expect, test, vi} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {captureNativeReference, compareNativePixels} from './native-reference';

test('scales drop shadow offsets and blur radii under direct and inherited zoom', async () => {
	const composition = {
		id: 'zoomed-drop-shadow',
		width: 352,
		height: 216,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 352, height: 216, backgroundColor: 'white'}}>
				<div style={{position: 'absolute', left: 10, top: 44}}>
					<div style={{zoom: 2, width: 8, height: 8, filter: 'blur(1px)'}}>
						<div
							style={{
								width: 8,
								height: 8,
								backgroundColor: 'red',
								transform: 'rotate(90deg)',
								boxShadow: '16px 0 0 blue',
							}}
						/>
					</div>
				</div>
				<div style={{position: 'absolute', left: 60, top: 56}}>
					<div
						style={{
							zoom: 2,
							width: 40,
							height: 20,
							filter: 'drop-shadow(1px 0 0 green)',
						}}
					>
						<div
							style={{
								width: 5,
								height: 5,
								backgroundColor: 'red',
								filter: 'drop-shadow(40px 0 0 blue)',
							}}
						/>
					</div>
				</div>
				<div
					style={{
						position: 'absolute',
						left: 160,
						top: 92,
						width: 80,
						height: 10,
						filter: 'drop-shadow(1px 0 0 green)',
					}}
				>
					<div
						style={{
							zoom: 2,
							width: 5,
							height: 5,
							backgroundColor: 'red',
							filter: 'drop-shadow(40px 0 0 blue)',
						}}
					/>
				</div>
				{[0.5, 1, 1.5, 2].map((zoom, i) => (
					<div
						key={zoom}
						style={{position: 'absolute', left: 4 + i * 88, top: 6}}
					>
						<div
							style={{
								zoom,
								width: 24,
								height: 24,
								backgroundColor: '#245bff',
								filter: 'drop-shadow(16px 8px 0 #ff7540)',
							}}
						/>
						<div style={{position: 'absolute', left: 24, top: 110}}>
							<div style={{zoom}}>
								<div
									style={{
										width: 24,
										height: 24,
										backgroundColor: '#245bff',
										transform: 'rotate(90deg)',
										filter: 'drop-shadow(-16px 8px 0 #ff7540)',
									}}
								/>
							</div>
						</div>
						<div style={{position: 'absolute', left: 16, top: 166}}>
							<div
								style={{
									zoom,
									width: 12,
									height: 12,
									backgroundColor: '#245bff',
									filter: 'blur(2px)',
								}}
							/>
						</div>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('keeps child shadow ink and clips the filtered output at CSS zoom', async () => {
	const composition = {
		id: 'zoomed-filter-clip',
		width: 396,
		height: 80,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 396, height: 80, backgroundColor: 'white'}}>
				{[
					'none',
					'inset(4px)',
					'circle(50%)',
					'polygon(0 0,100% 0,0 100%)',
					'path("M4 4 H16 V16 H4 Z")',
				].map((clipPath, i) => (
					<div
						key={clipPath}
						style={{
							position: 'absolute',
							left: i === 0 ? 16 : 96 + i * 60,
							top: 20,
						}}
					>
						<div
							style={{
								zoom: 2,
								width: 20,
								height: 20,
								backgroundColor: 'red',
								filter: 'blur(2px)',
								clipPath,
							}}
						>
							{i === 0 ? (
								<div
									style={{
										width: 20,
										height: 20,
										backgroundColor: 'red',
										filter: 'drop-shadow(40px 0 0 blue)',
									}}
								/>
							) : null}
						</div>
					</div>
				))}
			</div>
		),
	};
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const canvas = await result.canvas();
	const ctx = canvas.getContext('2d')!;
	const pixel = (x: number, y: number) =>
		Array.from(ctx.getImageData(x, y, 1, 1).data);
	expect(pixel(116, 40)).toEqual([0, 0, 255, 255]);
	// The filter sees the full box before the inset clips it.
	expect(pixel(163, 40)).toEqual([255, 255, 255, 255]);
	expect(pixel(176, 40)).toEqual([255, 0, 0, 255]);
	// The 4px inset and path describe identical squares under zoom.
	expect(ctx.getImageData(332, 16, 48, 48).data).toEqual(
		ctx.getImageData(152, 16, 48, 48).data,
	);
	for (const left of [156, 216, 276, 336]) {
		expect(pixel(left - 1, 40)).toEqual([255, 255, 255, 255]);
		expect(pixel(left + 40, 40)).toEqual([255, 255, 255, 255]);
	}

	expect(pixel(217, 21)).toEqual([255, 255, 255, 255]);
	expect(pixel(310, 54)).toEqual([255, 255, 255, 255]);
});

test.for(['blur(2px)', 'drop-shadow(-4px 0 0 blue)'])(
	'bounds zoomed %s surfaces without dropping offscreen ink',
	async (filter, t) => {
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
		const render = async (distant: boolean, clipPath: string) => {
			const composition = {
				id: 'bounded-zoom',
				width: 160,
				height: 80,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{position: 'absolute', inset: 0, backgroundColor: 'white'}}
					>
						<div
							style={{
								position: 'absolute',
								left: 8,
								top: 10,
								width: 20,
								height: 20,
								zoom: 2,
								clipPath,
								backgroundColor: 'red',
								filter,
							}}
						>
							<div
								style={{
									position: 'absolute',
									left: 72,
									top: 0,
									width: 10,
									height: 20,
									backgroundColor: 'blue',
								}}
							/>
							{distant ? (
								<div
									style={{
										position: 'absolute',
										left: 100000,
										top: 0,
										width: 10,
										height: 10,
										backgroundColor: 'green',
									}}
								/>
							) : null}
						</div>
					</div>
				),
			};
			const result = await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			const canvas = await result.canvas();
			return canvas.getContext('2d')!.getImageData(0, 0, 160, 80).data;
		};

		for (const clip of ['none', 'inset(10%)']) {
			const expected = await render(false, clip);
			const actual = await render(true, clip);
			expect(actual.every((value, index) => value === expected[index])).toBe(
				true,
			);
			const center = (40 * 160 + 36) * 4;
			expect([...actual.slice(center, center + 4)]).toEqual([255, 0, 0, 255]);
			const edge = (40 * 160 + 159) * 4;
			if (clip === 'none') expect(actual[edge]).toBeLessThan(actual[edge + 2]);
			else
				expect([...actual.slice(edge, edge + 4)]).toEqual([255, 255, 255, 255]);
		}
	},
);

test.for(['blur', 'opacity', 'drop-shadow', 'blend'])(
	'keeps a rotated shadow inside a zoomed %s layer',
	async (mode) => {
		const render = async (rotated: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'rotated-shadow',
					width: 72,
					height: 232,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							style={{
								width: 72,
								height: 232,
								backgroundColor: 'white',
								padding: 16,
							}}
						>
							<div
								style={
									mode === 'blur'
										? {zoom: 2, width: 20, height: 20, filter: 'blur(1px)'}
										: mode === 'drop-shadow'
											? {
													width: 40,
													height: 120,
													filter: 'drop-shadow(1px 0 0 green)',
												}
											: mode === 'blend'
												? {width: 40, height: 120, mixBlendMode: 'multiply'}
												: {width: 40, height: 120, opacity: 0.5}
								}
							>
								<div
									style={{
										width: 20,
										height: 20,
										backgroundColor: 'red',
										zoom: mode === 'blur' ? 1 : 2,
										transform: rotated ? 'rotate(90deg)' : 'none',
										boxShadow: rotated ? '80px 0 0 blue' : '0 80px 0 blue',
									}}
								/>
							</div>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			const ctx = (await result.canvas()).getContext('2d')!;
			const pixel = Array.from(ctx.getImageData(36, 196, 1, 1).data);
			if (mode === 'blur') expect(pixel).toEqual([0, 0, 255, 255]);
			else {
				expect(pixel[2]).toBe(255);
				expect(pixel[0]).toBeLessThan(pixel[2]);
			}

			return result.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('keeps the left bearing of text in a zoomed blur group', async () => {
	// Keep the same offscreen text rasterization on both sides. Padding
	// reserves space for the overhang without moving the glyph.
	const render = async (padding: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'text-ink',
				width: 200,
				height: 200,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{width: 200, height: 200, backgroundColor: 'white'}}>
						<div
							style={{position: 'absolute', left: 72 - padding * 2, top: 20}}
						>
							<div
								style={{
									zoom: 2,
									font: 'italic 64px/1.2 serif',
									color: 'black',
									filter: 'blur(0px)',
									paddingLeft: padding,
								}}
							>
								j
							</div>
						</div>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(32), await render(0)))
			.mismatchedPixels,
	).toBe(0);
});

test('keeps the full shadow of a zoomed leaf under an identity blur', async () => {
	const render = async (filtered: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'leaf-shadow',
				width: 160,
				height: 160,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left: 30,
							top: 30,
							width: 20,
							height: 20,
							zoom: 2,
							boxShadow: '0 0 10px black',
							filter: filtered ? 'blur(0px)' : 'none',
						}}
					/>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});

test('clips an inset shadow to the zoomed padding box', async () => {
	const render = async (zoom: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-inset',
				width: 30,
				height: 30,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							width: 30 / zoom,
							height: 30 / zoom,
							boxSizing: 'border-box',
							zoom,
							border: 5 / zoom + 'px solid transparent',
							boxShadow: 'inset ' + 2 / zoom + 'px 0 black',
						}}
					/>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(1), await render(0.5)))
			.mismatchedPixels,
	).toBe(0);
});
test.for(['50%', '16px'])(
	'preserves bevel corners on zoomed shadows with radius %s',
	async (radius, t) => {
		if (!CSS.supports('corner-shape', 'bevel')) return t.skip();
		const render = async (zoom: number) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'zoomed-bevel',
					width: 100,
					height: 100,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div style={{zoom}}>
							<div
								style={{
									width: 80 / zoom,
									height: 80 / zoom,
									backgroundColor: 'red',
									borderRadius: radius === '50%' ? radius : 16 / zoom + 'px',
									boxShadow: 8 / zoom + 'px ' + 12 / zoom + 'px 0 blue',
									...{cornerShape: 'bevel'},
								}}
							/>
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			const ctx = (await result.canvas()).getContext('2d')!;
			expect(Array.from(ctx.getImageData(48, 86, 1, 1).data)).toEqual([
				0, 0, 255, 255,
			]);
			if (radius === '50%')
				expect(ctx.getImageData(14, 14, 1, 1).data[3]).toBe(0);
			return result.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(1), await render(2)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.for(['visible', 'hidden', 'clip'])(
	'includes intermediate filters around zoomed shadow ink with overflow %s',
	async (overflow, t) => {
		if (!('filter' in CanvasRenderingContext2D.prototype)) return t.skip();
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-chain',
				width: 100,
				height: 20,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							width: 80,
							height: 10,
							filter: 'drop-shadow(1px 0 0 green)',
						}}
					>
						<div
							style={{
								overflow,
								width: overflow === 'visible' ? 10 : 45,
								height: 10,
								filter: 'drop-shadow(40px 0 0 green)',
							}}
						>
							<div
								style={{
									width: 5,
									height: 5,
									zoom: 2,
									boxShadow: '20px 0 0 blue',
								}}
							/>
						</div>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		expect(
			Array.from(
				ctx.getImageData(overflow === 'visible' ? 88 : 84, 5, 1, 1).data,
			),
		).toEqual([0, 128, 0, 255]);
	},
);
test.for(['blend', 'mask'])(
	'captures zoomed child filters in %s groups',
	async (mode, t) => {
		if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
			return t.skip();
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-' + mode + '-filter',
				width: 100,
				height: 20,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							width: 80,
							height: 10,
							...(mode === 'blend'
								? {mixBlendMode: 'multiply'}
								: {
										maskImage: 'linear-gradient(black, black)',
										maskClip: 'no-clip',
									}),
						}}
					>
						<div
							style={{
								zoom: 2,
								width: 5,
								height: 5,
								background: 'red',
								filter: 'drop-shadow(40px 0 0 blue)',
							}}
						/>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		const expected = new OffscreenCanvas(100, 20).getContext('2d')!;
		expected.fillStyle = 'red';
		expected.fillRect(0, 0, 10, 10);
		expected.fillStyle = 'blue';
		expected.fillRect(80, 0, 10, 10);
		expect(ctx.getImageData(0, 0, 100, 20).data).toEqual(
			expected.getImageData(0, 0, 100, 20).data,
		);
	},
);

test('resolves an inherited clip against each box inside a zoomed blur', async () => {
	const result = await renderStillOnWeb({
		composition: {
			id: 'zoomed-clip-inherit',
			width: 80,
			height: 20,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'relative',
						zoom: 2,
						width: 40,
						height: 10,
						clipPath: 'inset(0 50% 0 0)',
						filter: 'blur(0px)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: -20,
							width: 40,
							height: 10,
							background: 'red',
							clipPath: 'inherit',
						}}
					/>
					<div
						style={{
							position: 'absolute',
							left: 10,
							width: 10,
							height: 10,
							background: 'blue',
							clipPath: 'inherit',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(80, 20).getContext('2d')!;
	expected.fillStyle = 'blue';
	expected.fillRect(20, 0, 10, 20);
	expect(ctx.getImageData(0, 0, 80, 20).data).toEqual(
		expected.getImageData(0, 0, 80, 20).data,
	);
});

test.for(['stylesheet', 'fill-box'])(
	'retains %s clips on SVG filter roots',
	async (kind) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'filtered-svg-clip',
				width: 40,
				height: 20,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<>
						{kind === 'stylesheet' ? (
							<style>{'.filtered-icon{clip-path:inset(0 50% 0 0)}'}</style>
						) : null}
						<svg
							width={kind === 'stylesheet' ? 40 : 20}
							height={kind === 'stylesheet' ? 20 : 10}
							className="filtered-icon"
							style={
								kind === 'stylesheet'
									? {display: 'block', filter: 'drop-shadow(0 0 0 blue)'}
									: {
											display: 'block',
											zoom: 2,
											filter: 'blur(0px)',
											clipPath: 'inset(0% 50% 0% 0%) fill-box',
										}
							}
						>
							<rect
								width={kind === 'stylesheet' ? 40 : 20}
								height={kind === 'stylesheet' ? 20 : 10}
								fill="red"
							/>
						</svg>
					</>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		const expected = new OffscreenCanvas(40, 20).getContext('2d')!;
		expected.fillStyle = 'red';
		expected.fillRect(0, 0, 20, 20);
		expect(ctx.getImageData(0, 0, 40, 20).data).toEqual(
			expected.getImageData(0, 0, 40, 20).data,
		);
	},
);

test('keeps box shadow ink when path rotation cancels an authored transform', async () => {
	const render = async (motion: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'motion-shadow',
					width: 120,
					height: 120,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{width: 40, height: 120, opacity: 0.5}}>
							<div
								style={{
									width: 20,
									height: 20,
									backgroundColor: 'red',
									boxShadow: '80px 0 0 blue',
									...(motion
										? {
												offsetPath: 'path("M10 10 V110")',
												transform: 'rotate(-90deg)',
											}
										: {}),
								}}
							/>
						</div>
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
	'inset(0 50% 0 0)',
	'inset(0% 50% 0% 0%) view-box',
	'polygon(0% 0%, 50% 0%, 50% 100%, 0% 100%) fill-box',
])(
	'clips a zoomed SVG after blurring the entire source with %s',
	async (shape) => {
		const render = async (clip: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'svg-blur-clip',
						width: 80,
						height: 40,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<svg
								width={40}
								height={20}
								style={{
									display: 'block',
									zoom: 2,
									filter: 'blur(2px)',
									clipPath: clip ? shape : 'none',
								}}
							>
								<rect width={40} height={20} fill="red" />
							</svg>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).canvas();
		const expected = (await render(false)).getContext('2d')!;
		expected.clearRect(40, 0, 40, 40);
		const actual = (await render(true)).getContext('2d')!;
		const pixels = expected.getImageData(0, 0, 80, 40).data;
		expect(
			actual.getImageData(0, 0, 80, 40).data.every((v, i) => v === pixels[i]),
		).toBe(true);
	},
);

test('includes zoomed filter ink when path rotation cancels a transform', async () => {
	// Keep the same path origin in the control. Firefox applies zoom
	// differently to path coordinates. Only the tangent should change.
	const render = async (path: boolean) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'path-zoom',
					width: 140,
					height: 120,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{width: 80, height: 120, opacity: 0.5}}>
							<div
								style={{
									zoom: 2,
									width: 20,
									height: 20,
									background: 'red',
									filter: 'drop-shadow(40px 0 0 blue)',
									...(path
										? {
												offsetPath: 'path("M10 10 V110")',
												transform: 'rotate(-90deg)',
											}
										: {offsetPath: 'path("M10 10 H110")'}),
								}}
							/>
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).canvas();
	const ref = (await render(false)).getContext('2d')!;
	expect(ref.getImageData(100, 20, 1, 1).data[3]).toBeGreaterThan(0);
	const actual = (await render(true)).getContext('2d')!;
	const pixels = ref.getImageData(0, 0, 140, 120).data;
	expect(
		actual.getImageData(0, 0, 140, 120).data.every((v, i) => v === pixels[i]),
	).toBe(true);
});

test.for(['visible', 'hidden', 'clip', 'rotated'] as const)(
	'preserves generated flex ink in a zoomed blur with %s overflow',
	async (mode) => {
		const rotated = mode === 'rotated';
		const overflow = mode === 'rotated' ? 'visible' : mode;
		const width = rotated ? 200 : 40;
		const height = rotated ? 40 : 200;
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-generated-flex',
				width,
				height,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{width: 20, height: 20, zoom: 2, filter: 'blur(0px)'}}>
						<style>
							{
								'.flex-ink::before {content:"";height:80px;flex:none;background:red}'
							}
						</style>
						<div
							className="flex-ink"
							style={{
								display: 'flex',
								flexDirection: 'column',
								width: 20,
								height: 20,
								maxHeight: 20,
								overflow,
								transform: rotated ? 'rotate(-90deg)' : undefined,
							}}
						/>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const actual = (await result.canvas())
			.getContext('2d')!
			.getImageData(0, 0, width, height).data;
		const expected = new OffscreenCanvas(width, height).getContext('2d')!;
		expected.fillStyle = 'red';
		expected.fillRect(
			0,
			0,
			rotated ? 160 : 40,
			rotated ? 40 : overflow === 'visible' ? 160 : 40,
		);
		const pixels = expected.getImageData(0, 0, width, height).data;
		expect(
			actual.reduce((count, v, i) => count + Number(v !== pixels[i]), 0),
		).toBe(0);
	},
);

const guardCaptureSize = () => {
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 4096 || height > 4096)
					throw new Error('Oversized parent capture ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
};

test.for(
	['100000px 0', '-100000px 0', '0 100000px', '0 -100000px'].flatMap((offset) =>
		['filter', 'mask', 'blend', 'bright blend', 'isolation'].map((group) => ({
			offset,
			group,
		})),
	),
)(
	'crops a distant zoomed shadow inside an unzoomed $group group ($offset)',
	async ({offset, group}, t) => {
		guardCaptureSize();
		t.onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-child-shadow',
				width: 80,
				height: 20,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							isolation: group === 'isolation' ? 'isolate' : undefined,
							width: group === 'mask' ? 160 : 80,
							mixBlendMode: group.endsWith('blend') ? 'multiply' : undefined,
							height: 20,
							filter:
								group === 'filter'
									? 'drop-shadow(1px 0 0 green)'
									: group === 'bright blend'
										? 'brightness(2)'
										: undefined,
							// The mask uses the full 160px box even when the visible surface is 80px.
							maskImage:
								group === 'mask'
									? 'linear-gradient(to right,black 5%,transparent 5%)'
									: undefined,
						}}
					>
						<div
							style={{
								mixBlendMode: group === 'isolation' ? 'multiply' : undefined,
								width: 5,
								height: 5,
								zoom: 2,
								backgroundImage:
									'linear-gradient(red,red),linear-gradient(blue,blue)',
								filter: 'drop-shadow(' + offset + ' 0 blue)',
							}}
						/>
					</div>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		const expected = new OffscreenCanvas(80, 20).getContext('2d')!;
		if (group === 'filter') {
			expected.fillStyle = 'green';
			expected.fillRect(1, 0, 10, 10);
		}

		expected.fillStyle = 'red';
		expected.fillRect(0, 0, group === 'mask' ? 8 : 10, 10);
		expect(ctx.getImageData(0, 0, 80, 20).data).toEqual(
			expected.getImageData(0, 0, 80, 20).data,
		);
	},
);

test('ignores hidden filter subtrees in mask bounds', async (t) => {
	guardCaptureSize();
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const result = await renderStillOnWeb({
		composition: {
			id: 'hidden-mask-filter',
			width: 100,
			height: 100,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						width: 100,
						height: 100,
						background: 'red',
						maskImage: 'linear-gradient(black,black)',
					}}
				>
					<div
						style={{
							display: 'none',
							overflow: 'hidden',
							filter: 'blur(10000px)',
						}}
					/>
					<div style={{display: 'none'}}>
						<div style={{zoom: 2, filter: 'blur(10000px)'}} />
					</div>
					<div style={{width: 10, height: 10, background: 'blue'}} />
				</div>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(100, 100).getContext('2d')!;
	expected.fillStyle = 'red';
	expected.fillRect(0, 0, 100, 100);
	expected.fillStyle = 'blue';
	expected.fillRect(0, 0, 10, 10);
	expect(ctx.getImageData(0, 0, 100, 100).data).toEqual(
		expected.getImageData(0, 0, 100, 100).data,
	);
});

test('clips a zoomed blur to a single SVG shape after filtering', async () => {
	const render = async (duplicate: boolean) => {
		const composition = {
			id: 'zoomed-svg-clip',
			width: 100,
			height: 100,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<>
					<svg width={0} height={0} style={{position: 'absolute'}}>
						<defs>
							<clipPath id="zoom-clip">
								<rect width={25} height={50} />
								{duplicate ? <rect width={25} height={50} /> : null}
							</clipPath>
						</defs>
					</svg>
					<svg
						width={50}
						height={50}
						style={{zoom: 2, filter: 'blur(2px)', clipPath: 'url(#zoom-clip)'}}
					>
						<rect width={50} height={50} fill="red" />
					</svg>
				</>
			),
		};
		const result = await renderStillOnWeb({
			composition,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		if (!duplicate) {
			// Compare the hard clip boundary independently of blur sampling on the
			// outer edges. Firefox and Chromium use different SVG user units at zoom.
			const reference = await createImageBitmap(
				await captureNativeReference(composition, 0, {omitBackground: false}),
			);
			const sample = new OffscreenCanvas(100, 100).getContext('2d')!;
			sample.drawImage(reference, 0, 0);
			reference.close();
			const row = sample.getImageData(20, 50, 60, 1).data;
			sample.fillStyle = 'white';
			sample.fillRect(0, 0, 100, 100);
			sample.drawImage(await result.canvas(), 0, 0);
			expect(sample.getImageData(20, 50, 60, 1).data).toEqual(row);
		}

		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(false), await render(true)))
			.mismatchedPixels,
	).toBe(0);
});

test('retains a zoomed shadow and fill with a calculated corner radius', async () => {
	const render = async (zoom: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'zoomed-calc-corner',
				width: 120,
				height: 120,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							zoom,
							width: 80 / zoom,
							height: 80 / zoom,
							borderRadius: zoom === 2 ? 'calc(50% - 5px)' : '30px',
							backgroundColor: 'red',
							boxShadow: zoom === 2 ? '10px 10px blue' : '20px 20px blue',
						}}
					/>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		expect([...ctx.getImageData(40, 40, 1, 1).data]).toEqual([255, 0, 0, 255]);
		expect([...ctx.getImageData(90, 60, 1, 1).data]).toEqual([0, 0, 255, 255]);
		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render(1), await render(2)))
			.mismatchedPixels,
	).toBe(0);
});

test('keeps the entire backdrop blur input inside a partially visible mask', async () => {
	const render = async (
		left: number,
		blur: boolean,
		overflow: boolean | null,
	) => {
		const image = await renderStillOnWeb({
			composition: {
				id: 'masked-backdrop',
				width: 200 + left,
				height: 80,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left,
							top: 0,
							width: 200,
							height: 80,
							maskImage: 'linear-gradient(black,black)',
							backgroundColor: 'red',
						}}
					>
						<div style={{width: 100, height: 80, backgroundColor: 'blue'}} />
						<div
							style={{
								position: 'absolute',
								inset: 0,
								backdropFilter: blur ? 'blur(4px)' : 'none',
							}}
						/>
						{overflow ? (
							<div
								style={{
									position: 'absolute',
									left: 5000,
									top: 0,
									width: 20,
									height: 20,
									backgroundColor: 'pink',
								}}
							/>
						) : null}
					</div>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const bitmap = await createImageBitmap(await image.blob({format: 'png'}));
		const canvas = new OffscreenCanvas(180, 80);
		canvas.getContext('2d')!.drawImage(bitmap, -20 - left, 0);
		bitmap.close();
		return canvas.convertToBlob();
	};

	const reference = await render(0, true, null);
	// WebKit lacks the canvas blur used by the uncut control.
	if ('filter' in OffscreenCanvasRenderingContext2D.prototype)
		expect(
			(await compareNativePixels(reference, await render(0, false, null)))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	expect(
		(await compareNativePixels(reference, await render(-20, true, null)))
			.mismatchedPixels,
	).toBe(0);
	expect(
		(await compareNativePixels(reference, await render(-20, true, true)))
			.mismatchedPixels,
	).toBe(0);
});

test('scales rounded backdrop shadows before cropping the opacity group', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const render = async (zoom: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'backdrop-shadow-zoom',
				width: 120,
				height: 60,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							width: 80,
							height: 40,
							opacity: 0.5,
							backgroundColor: 'red',
						}}
					>
						<div
							style={{
								zoom,
								width: 20 / zoom,
								height: 20 / zoom,
								borderRadius: 2 / zoom,
								backdropFilter: 'blur(' + 0.5 / zoom + 'px)',
								boxShadow: 40 / zoom + 'px 0 0 blue',
							}}
						/>
					</div>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	const reference = await render(1);
	const bitmap = await createImageBitmap(reference);
	const context = new OffscreenCanvas(120, 60).getContext('2d')!;
	context.drawImage(bitmap, 0, 0);
	bitmap.close();
	expect(context.getImageData(50, 10, 1, 1).data[2]).toBe(255);
	expect(
		(await compareNativePixels(reference, await render(0.5))).mismatchedPixels,
	).toBe(0);
});

test('keeps stylesheet transforms and origins on a filtered SVG clip', async () => {
	const render = async (inline: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'transformed-clip',
				width: 120,
				height: 80,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<svg
						width={120}
						height={80}
						style={{
							filter: 'drop-shadow(2px 2px blue)',
							clipPath: 'url(#cutout)',
						}}
					>
						<style>
							{
								'.cut{transform:translateX(40px) scale(1.5);transform-origin:20px 40px}'
							}
						</style>
						<defs>
							<clipPath id="cutout">
								<circle
									cx={20}
									cy={40}
									r={12}
									className={inline ? undefined : 'cut'}
									style={
										inline
											? {
													transform: 'translateX(40px) scale(1.5)',
													transformOrigin: '20px 40px',
												}
											: undefined
									}
								/>
							</clipPath>
						</defs>
						<rect width={120} height={80} fill="red" />
					</svg>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			inputProps: {},
		});
		return result.blob({format: 'png'});
	};

	const control = await render(true);
	const bitmap = await createImageBitmap(control);
	const ctx = new OffscreenCanvas(120, 80).getContext('2d')!;
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();
	expect(ctx.getImageData(20, 40, 1, 1).data[3]).toBe(0);
	expect(ctx.getImageData(60, 40, 1, 1).data[3]).toBe(255);
	expect(
		(await compareNativePixels(control, await render(false))).mismatchedPixels,
	).toBe(0);
});

test('keeps transitive backdrop samples across z-index order in oversized masks', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	const render = async (overflow: boolean, second: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'overlapping-backdrops',
				width: 200,
				height: 80,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							position: 'absolute',
							left: -60,
							width: 260,
							height: 80,
							maskImage: 'linear-gradient(black,black)',
							backgroundColor: 'blue',
						}}
					>
						<div
							style={{
								position: 'absolute',
								width: 35,
								height: 80,
								backgroundColor: 'red',
							}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 20,
								width: 100,
								height: 80,
								zIndex: 1,
								backdropFilter: 'blur(20px)',
							}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 0,
								width: 40,
								height: 80,
								zIndex: 0,
								backdropFilter: second ? 'blur(10px)' : 'none',
							}}
						/>
						{overflow ? (
							<div
								style={{
									position: 'absolute',
									left: 5000,
									width: 10,
									height: 10,
									backgroundColor: 'lime',
								}}
							/>
						) : null}
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			inputProps: {},
		});
		return result.blob({format: 'png'});
	};

	const control = await render(false, true);
	expect(
		(await compareNativePixels(control, await render(false, false)))
			.mismatchedPixels,
	).toBeGreaterThan(0);
	expect(
		(await compareNativePixels(control, await render(true, true)))
			.mismatchedPixels,
	).toBe(0);
});

test('keeps stylesheet path data on a filtered SVG clip', async () => {
	const shape = 'M30 10H90V70H30Z';
	const result = await renderStillOnWeb({
		composition: {
			id: 'path-data-clip',
			width: 120,
			height: 80,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<svg
					width={120}
					height={80}
					style={{filter: 'drop-shadow(0 0 0 blue)', clipPath: 'url(#cutout)'}}
				>
					<style>{`.cut{d:path("${shape}")}`}</style>
					<defs>
						<clipPath id="cutout">
							<path className="cut" d="M0 0H120V80H0Z" />
						</clipPath>
					</defs>
					<rect width={120} height={80} fill="red" />
				</svg>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
		inputProps: {},
	});
	const bitmap = await createImageBitmap(await result.blob({format: 'png'}));
	const ctx = new OffscreenCanvas(120, 80).getContext('2d')!;
	ctx.drawImage(bitmap, 0, 0);
	bitmap.close();
	const actual = ctx.getImageData(0, 0, 120, 80).data;
	ctx.clearRect(0, 0, 120, 80);
	ctx.fillStyle = 'red';
	if (CSS.supports('d', `path("${shape}")`)) ctx.fillRect(30, 10, 60, 60);
	else ctx.fillRect(0, 0, 120, 80);
	const expected = ctx.getImageData(0, 0, 120, 80).data;
	expect(actual.findIndex((value, i) => value !== expected[i])).toBe(-1);
});

test('keeps inner clip definitions on filtered SVGs', async () => {
	const render = async (nested: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'nested-clip',
				width: 100,
				height: 100,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<svg
						width={100}
						height={100}
						style={{filter: 'drop-shadow(0 0 0 blue)', clipPath: 'url(#outer)'}}
					>
						<defs>
							<clipPath id="inner">
								<rect x={30} y={30} width={40} height={40} />
							</clipPath>
							<clipPath id="outer">
								{nested ? (
									<circle cx={50} cy={50} r={45} clipPath="url(#inner)" />
								) : (
									<rect x={30} y={30} width={40} height={40} />
								)}
							</clipPath>
						</defs>
						<rect width={100} height={100} fill="red" />
					</svg>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			inputProps: {},
		});
		return result.blob({format: 'png'});
	};

	const expected = await render(false);
	const actual = await render(true);
	expect((await compareNativePixels(expected, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('preserves CSS transforms on a filtered SVG clip resource', async () => {
	const render = async (transformed: string, zoom: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'clip-resource-transform',
				width: 100 * zoom,
				height: 100 * zoom,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<svg
						width={100}
						height={100}
						style={{
							zoom,
							filter: 'drop-shadow(0 0 0 blue)',
							clipPath: 'url(#cut)',
						}}
					>
						<style>
							{`#cut { ${transformed === 'inline' ? '' : transformed} transform-origin:20px 50px }`}
						</style>
						<defs>
							<clipPath
								id="cut"
								style={
									transformed === 'inline'
										? {transform: 'translateX(30px) scale(1.5)'}
										: undefined
								}
							>
								<circle
									cx={transformed ? 20 : 50}
									cy={50}
									r={transformed ? 10 : 15}
								/>
							</clipPath>
						</defs>
						<rect width={100} height={100} fill="red" />
					</svg>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			inputProps: {},
		});
		return result.blob({format: 'png'});
	};

	for (const zoom of [1, 2]) {
		const expected = await render('', zoom);
		const bitmap = await createImageBitmap(expected);
		const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
			'2d',
		)!;
		ctx.drawImage(bitmap, 0, 0);
		bitmap.close();
		expect(ctx.getImageData(50 * zoom, 50 * zoom, 1, 1).data[3]).toBe(255);
		expect(ctx.getImageData(20 * zoom, 50 * zoom, 1, 1).data[3]).toBe(0);
		for (const rule of [
			'inline',
			'transform:translateX(30px) scale(1.5);',
			'translate:30px;scale:1.5;',
		]) {
			const actual = await render(rule, zoom);
			expect(
				(await compareNativePixels(expected, actual)).mismatchedPixels,
			).toBe(0);
		}
	}
});

test('keeps a filtered root clip in viewport coordinates under viewBox and CSS zoom', async () => {
	// On black the red channel measures circle coverage directly, independently
	// of backdrop rounding. Exercise hard edges on white as well.
	const cases = ['circle', 'rect'].flatMap((shape) =>
		[1, 2].flatMap((zoom) =>
			['0 0 50 50', '5 10 50 40'].map((viewBox, i) => {
				const id = 'view-clip-' + shape + '-' + zoom + '-' + i;
				return {
					frame: 0,
					composition: {
						id,
						width: 100 * zoom,
						height: 100 * zoom,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div style={{background: shape === 'circle' ? 'black' : 'white'}}>
								<svg
									width={100}
									height={100}
									viewBox={viewBox}
									style={{
										zoom,
										filter: 'drop-shadow(0 0 0 blue)',
										clipPath: `url(#${id})`,
									}}
								>
									<defs>
										<clipPath id={id}>
											{shape === 'circle' ? (
												<circle cx={25} cy={25} r={10} />
											) : (
												<rect x={15} y={15} width={20} height={20} />
											)}
										</clipPath>
									</defs>
									<rect width={150} height={150} fill="red" />
								</svg>
							</div>
						),
					},
				};
			}),
		),
	);
	await expectNativePixels({columns: 4, cases});
});

test('retains clip geometry and rounded backdrops under zoom', async (t) => {
	guardCaptureSize();
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const templates = ['style', 'attribute', 'use', 'solid'].map((rule) => ({
		frame: 0,
		composition: {
			id: 'clip-template-' + rule,
			width: 100,
			height: 100,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<svg
					width={100}
					height={100}
					style={{
						filter: 'drop-shadow(0 0 0 blue)',
						clipPath: `url(#cut-${rule})`,
					}}
				>
					<style>
						{rule === 'style' ? `#shape-${rule} {clip-rule:evenodd}` : ''}
					</style>
					<defs>
						<path
							id={`shape-${rule}`}
							clipRule={rule === 'attribute' ? 'evenodd' : undefined}
							d="M10 10H90V90H10Z M30 30H70V70H30Z"
						/>
						<clipPath id={`cut-${rule}`}>
							<use
								href={`#shape-${rule}`}
								clipRule={rule === 'use' ? 'evenodd' : undefined}
							/>
						</clipPath>
					</defs>
					<rect width={100} height={100} fill="red" />
				</svg>
			),
		},
	}));
	const clips = (['userSpaceOnUse', 'objectBoundingBox'] as const).map(
		(units) => {
			const relative = units === 'objectBoundingBox';
			const id = 'zoomed-url-clip-' + units;
			const clip = {
				id,
				width: 80,
				height: 20,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'white'}}>
						<svg width={0} height={0} style={{position: 'absolute'}}>
							<defs>
								<clipPath id={id} clipPathUnits={units}>
									<rect
										width={relative ? 0.05 : 8}
										height={relative ? 1 : 20}
									/>
								</clipPath>
							</defs>
						</svg>
						<div
							style={{
								position: 'absolute',
								width: relative ? 160 : 80,
								height: 20,
								clipPath: `url(#${id})`,
							}}
						>
							<div
								style={{
									width: 5,
									height: 5,
									zoom: 2,
									backgroundImage:
										'linear-gradient(red,red),linear-gradient(white,white)',
									filter: 'drop-shadow(20000px 0 0 blue)',
								}}
							/>
						</div>
					</div>
				),
			};
			return {composition: clip, frame: 0};
		},
	);
	const backdrop = {
		id: 'roundedBackdropZoom',
		width: 96,
		height: 96,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{position: 'absolute', inset: 0, background: 'white'}}>
				<div style={{width: 48, height: 96, background: 'black'}} />
				<div
					style={{
						position: 'absolute',
						left: 14,
						top: 0,
						width: 12,
						height: 96,
						background: 'white',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 8,
						top: 8,
						width: 48,
						height: 48,
						zoom: 1.5,
						borderRadius: 3,
						backdropFilter: 'blur(2px)',
					}}
				/>
			</div>
		),
	};
	const cases = [...templates, ...clips];
	if (t.task.file.projectName === 'chromium')
		cases.push({composition: backdrop, frame: 0});
	const composition = makeNativeGrid({cases, columns: 4}, 'white');
	const reference = await captureNativeReference(composition, 0, {
		omitBackground: false,
	});
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	for (const x of [1, composition.cellWidth + 1])
		expect(
			Array.from(ctx.getImageData(x, composition.cellHeight + 1, 1, 1).data),
		).toEqual([255, 0, 0, 255]);
	await expectExactPixels(
		composition,
		reference,
		await result.blob({format: 'png'}),
	);
});

test('keeps inherited blur on children of a zoomed filter group', async () => {
	const render = async (filter: string) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'inheritedBlur',
					width: 96,
					height: 96,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 16,
								top: 16,
								zoom: 2,
								filter: 'blur(2px)',
							}}
						>
							<div style={{width: 16, height: 16, background: 'red', filter}} />
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				inputProps: {},
			})
		).blob({format: 'png'});
	expect(
		(
			await compareNativePixels(
				await render('blur(2px)'),
				await render('inherit'),
			)
		).mismatchedPixels,
	).toBe(0);
});

test.for(['userSpaceOnUse', 'objectBoundingBox'] as const)(
	'clips a zoomed blur after resolving a dependent %s clip',
	async (units, t) => {
		// Gecko paints the full outer rectangle for an objectBoundingBox clip
		// on a shape inside a second objectBoundingBox clip.
		const bottom =
			units === 'objectBoundingBox' && t.task.file.projectName === 'firefox'
				? 1
				: 0.5;
		const render = async (nested: boolean, use: boolean | null) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'nested-zoom-clip',
					width: 100,
					height: 100,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<svg
							width={50}
							height={50}
							style={{zoom: 2, filter: 'blur(2px)', clipPath: 'url(#outer)'}}
						>
							<defs>
								{use ? <rect id="inner-shape" width={1} height={1} /> : null}
								<clipPath id="inner" clipPathUnits={units}>
									{use ? (
										<use href="#inner-shape" />
									) : (
										<rect width={1} height={0.5} />
									)}
								</clipPath>
								<clipPath id="outer" clipPathUnits="objectBoundingBox">
									<rect
										width={0.5}
										height={nested ? 1 : bottom}
										clipPath={nested ? 'url(#inner)' : undefined}
									/>
								</clipPath>
							</defs>
							<rect width={50} height={50} fill="red" />
						</svg>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				inputProps: {},
			});
			const ctx = (await result.canvas()).getContext('2d')!;
			expect(ctx.getImageData(25, 25, 1, 1).data[3]).toBe(255);
			expect(ctx.getImageData(50, 25, 1, 1).data[3]).toBe(0);
			return result.blob({format: 'png'});
		};

		// A use inside the inner clip stays in the source SVG. The outer
		// rectangle still has to clip the composited blur.
		if (units === 'userSpaceOnUse') await render(true, true);
		const expected = await render(false, null);
		const actual = await render(true, null);
		expect((await compareNativePixels(expected, actual)).mismatchedPixels).toBe(
			0,
		);
	},
);
