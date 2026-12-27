import {useCurrentFrame} from 'remotion';
import {test, expect, vi} from 'vitest';
import {getFilterRects} from '../drawing/handle-filter';
import {renderMediaOnWeb} from '../render-media-on-web';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels} from './expect-native-pixels';
import {filteredBackdrop} from './fixtures/filtered-backdrop';
import '../symbol-dispose';
import {countNativePixels, compareNativePixels} from './native-reference';

test.for(['opacity(0.5)', 'opacity(0.4) invert(1)', 'blur(4px)'])(
	'applies %s once to overlapping siblings',
	async (filter) => {
		const render = async (overlap: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'filtered-siblings',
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
								width: 100,
								height: 100,
								filter,
							}}
						>
							{overlap ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										backgroundColor: 'red',
									}}
								/>
							) : null}
							<div
								style={{
									position: 'absolute',
									inset: 0,
									backgroundColor: 'blue',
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
			return result.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('includes the child blur halo before inverting the group', async () => {
	const render = async (padding: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'filtered-halo',
				width: 180,
				height: 180,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							position: 'absolute',
							inset: 40 - padding,
							filter: 'invert(1)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: padding,
								backgroundColor: 'red',
								filter: 'blur(10px)',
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
		return result.blob({format: 'png'});
	};

	const actual = await render(0);
	expect(
		(await compareNativePixels(await render(40), actual)).mismatchedPixels,
	).toBe(0);
	const bitmap = await createImageBitmap(actual);
	try {
		const ctx = new OffscreenCanvas(180, 180).getContext('2d')!;
		ctx.drawImage(bitmap, 0, 0);
		expect(Array.from(ctx.getImageData(90, 90, 1, 1).data)).toEqual([
			0, 255, 255, 255,
		]);
	} finally {
		bitmap.close();
	}
});

test('bounds the source raster for a downscaled filter group', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 4096 || height > 4096)
					throw new Error('Oversized source surface ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const result = await renderStillOnWeb({
		composition: {
			id: 'large-scaled-filter',
			width: 2160,
			height: 2160,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						width: 40000,
						height: 40000,
						transformOrigin: '0 0',
						transform: 'scale(0.05,0.04)',
						filter: 'blur(0px)',
						backgroundColor: 'red',
					}}
				>
					<div
						style={{
							position: 'absolute',
							right: 0,
							bottom: 0,
							width: 2000,
							height: 2000,
							backgroundColor: 'blue',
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
	// The transformed child covers the last 100 by 80 output pixels.
	const reference = new OffscreenCanvas(2160, 2160);
	const ctx = reference.getContext('2d')!;
	ctx.fillStyle = 'red';
	ctx.fillRect(0, 0, 2000, 1600);
	ctx.fillStyle = 'blue';
	ctx.fillRect(1900, 1520, 100, 80);
	expect(
		(
			await compareNativePixels(
				await reference.convertToBlob(),
				await result.blob({format: 'png'}),
			)
		).mismatchedPixels,
	).toBe(0);
});

test.for(['none', 'rotate(90deg)'])(
	'includes flex overflow in filtered groups with %s',
	async (transform) => {
		const render = async (filter: string) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'filtered-flex-overflow',
					width: 100,
					height: 100,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{width: 100, height: 100, backgroundColor: 'white'}}>
							<div
								style={{
									position: 'absolute',
									left: 40,
									top: 40,
									width: 20,
									height: 20,
									filter,
								}}
							>
								<div
									style={{
										display: 'flex',
										flexDirection: 'column',
										width: 20,
										maxHeight: 20,
										transform,
									}}
								>
									<div style={{flex: '0 0 20px', background: 'red'}} />
									<div style={{flex: '0 0 20px', background: 'blue'}} />
								</div>
							</div>
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			const ctx = (await result.canvas()).getContext('2d')!;
			const [x, y] = transform === 'none' ? [50, 70] : [30, 50];
			expect(Array.from(ctx.getImageData(x, y, 1, 1).data)).toEqual([
				0, 0, 255, 255,
			]);
			return result.blob({format: 'png'});
		};

		expect(
			(
				await compareNativePixels(
					await render('none'),
					await render('blur(0px)'),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test('applies inherited filters inside a filtered opacity group', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	const result = await renderStillOnWeb({
		composition: {
			id: 'filter-inherit',
			width: 40,
			height: 40,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{filter: 'invert(1)'}}>
					<style>{'.inherit-filter {filter:inherit}'}</style>
					<div
						className="inherit-filter"
						style={{
							width: 40,
							height: 40,
							opacity: 0.5,
							backgroundColor: 'red',
						}}
					/>
				</div>
			),
		},
		licenseKey: 'free-license',
		frame: 0,
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	expect(Array.from(ctx.getImageData(20, 20, 1, 1).data)).toEqual([
		255, 0, 0, 128,
	]);
});

test('keeps outer float exclusions when a filter creates a layer', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	const render = async (filter: string) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'float-filter',
				width: 240,
				height: 144,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{width: 240, height: 144}}>
						<div
							style={{
								float: 'left',
								width: 110,
								height: 52,
								background: 'blue',
							}}
						/>
						<div style={{filter}}>
							<div style={{font: '20px/24px Arial'}}>
								This text wraps around the preceding float before filling the
								full width of the paragraph.
							</div>
						</div>
					</div>
				),
			},
			licenseKey: 'free-license',
			frame: 0,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	expect(
		(await compareNativePixels(await render('none'), await render('blur(0px)')))
			.mismatchedPixels,
	).toBe(0);
});
test.for(['html', 'svg'])(
	'clips inherited shapes at the child size inside a filtered %s layer',
	async (kind, t) => {
		if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
			return t.skip();
		const render = async (clipPath: string) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'filtered-clip-inheritance',
					width: 100,
					height: 100,
					fps: 30,
					durationInFrames: 1,
					component: () =>
						kind === 'svg' ? (
							<svg
								width={50}
								height={50}
								style={{
									zoom: 2,
									filter: 'blur(0px)',
									clipPath: 'circle(50%) fill-box',
								}}
							>
								<rect
									x={15}
									y={15}
									width={20}
									height={20}
									fill="red"
									style={{
										clipPath:
											clipPath === 'inherit'
												? 'inherit'
												: 'circle(50%) fill-box',
									}}
								/>
							</svg>
						) : (
							<div
								style={{
									width: 100,
									height: 100,
									filter: 'blur(0px)',
									clipPath: 'circle(50%)',
									display: 'grid',
									placeItems: 'center',
								}}
							>
								<div
									style={{
										width: 40,
										height: 40,
										backgroundColor: 'red',
										clipPath,
									}}
								/>
							</div>
						),
				},
				licenseKey: 'free-license',
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			const ctx = (await result.canvas()).getContext('2d')!;
			expect(ctx.getImageData(50, 50, 1, 1).data[3]).toBe(255);
			expect(ctx.getImageData(31, 31, 1, 1).data[3]).toBe(0);
			return result.blob({format: 'png'});
		};

		expect(
			(
				await compareNativePixels(
					await render('circle(50%)'),
					await render('inherit'),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['horizontal', 'vertical'])(
	'keeps both rows of a compressed %s filter strip opaque',
	async (axis, t) => {
		const horizontal = axis === 'horizontal';
		const width = horizontal ? 2160 : 8;
		const height = horizontal ? 8 : 2160;
		vi.stubGlobal(
			'OffscreenCanvas',
			class extends OffscreenCanvas {
				constructor(w: number, h: number) {
					if (Math.max(w, h) > 4096) throw new Error('Oversized filter raster');
					super(w, h);
				}
			},
		);
		t.onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const result = await renderStillOnWeb({
			composition: {
				id: 'compressed-strip',
				width,
				height,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							position: 'absolute',
							width: horizontal ? 40000 : 2,
							height: horizontal ? 2 : 40000,
							transformOrigin: '0 0',
							transform: horizontal ? 'scale(0.05,1)' : 'scale(1,0.05)',
							filter: 'blur(0px)',
							background: 'red',
						}}
					>
						<div
							style={{
								position: 'absolute',
								right: 0,
								bottom: 0,
								width: horizontal ? 2000 : 1,
								height: horizontal ? 1 : 2000,
								background: 'blue',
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
		const expected = new OffscreenCanvas(width, height).getContext('2d')!;
		expected.fillStyle = 'red';
		expected.fillRect(0, 0, horizontal ? 2000 : 2, horizontal ? 2 : 2000);
		expected.fillStyle = 'blue';
		expected.fillRect(
			horizontal ? 1900 : 1,
			horizontal ? 1 : 1900,
			horizontal ? 100 : 1,
			horizontal ? 1 : 100,
		);
		const pixels = expected.getImageData(0, 0, width, height).data;

		expect(
			ctx
				.getImageData(0, 0, width, height)
				.data.every((v, i) => v === pixels[i]),
		).toBe(true);
	},
);

test('keeps the shadow cast across a compressed filter strip boundary', async () => {
	const result = await renderStillOnWeb({
		composition: {
			id: 'cross-strip-shadow',
			width: 2160,
			height: 8,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						width: 40000,
						height: 2,
						transformOrigin: '0 0',
						transform: 'scale(0.05,1)',
						filter: 'drop-shadow(200px 0 0 blue)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 3600,
							width: 100,
							height: 2,
							background: 'red',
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
	const expected = new OffscreenCanvas(2160, 8).getContext('2d')!;
	expected.fillStyle = 'red';
	expected.fillRect(180, 0, 5, 2);
	expected.fillStyle = 'blue';
	expected.fillRect(190, 0, 5, 2);

	expect(ctx.getImageData(0, 0, 2160, 8).data).toEqual(
		expected.getImageData(0, 0, 2160, 8).data,
	);
});

test.for(['self', 'ancestor'])(
	'includes motion-path rotation on the filter %s when sizing child ink',
	async (mode) => {
		const render = async (motion: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'motion-child-shadow',
						width: 120,
						height: 120,
						durationInFrames: 1,
						fps: 30,
						component: () => {
							const path = motion
								? {
										offsetPath: 'path("M10 10 V110")',
										transform: 'rotate(-90deg)',
									}
								: {};
							return (
								<div style={{width: 40, height: 120, filter: 'invert(1)'}}>
									<div
										style={{
											width: 20,
											height: 20,
											...(mode === 'ancestor' ? path : {}),
										}}
									>
										<div
											style={{
												width: 20,
												height: 20,
												backgroundColor: 'red',
												filter: 'drop-shadow(80px 0 0 blue)',
												...(mode === 'self' ? path : {}),
											}}
										/>
									</div>
								</div>
							);
						},
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).canvas();
		const expected = (await render(false)).getContext('2d')!;
		const actual = (await render(true)).getContext('2d')!;
		expect(expected.getImageData(90, 10, 1, 1).data[3]).toBe(255);
		const pixels = expected.getImageData(0, 0, 120, 120).data;
		expect(
			actual.getImageData(0, 0, 120, 120).data.every((v, i) => v === pixels[i]),
		).toBe(true);
	},
);

test('bounds the source raster for an almost flat skewed filter group', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (width > 4096 || height > 4096)
					throw new Error('Oversized source surface ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const render = (filter: string) =>
		renderStillOnWeb({
			composition: {
				id: 'skewed-filter',
				width: 2160,
				height: 2160,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							position: 'absolute',
							width: 40000,
							height: 40000,
							transformOrigin: '0 0',
							transform: 'matrix(1,0,1,0.001,0,0)',
							filter,
						}}
					>
						<div
							style={{width: '100%', height: '100%', backgroundColor: 'red'}}
						/>
					</div>
				),
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
	const blurred = await render('blur(1px)');
	expect((await blurred.canvas()).width).toBe(2160);
	const filtered = await render('blur(0px)');
	const plain = await render('none');
	expect(
		(
			await compareNativePixels(
				await plain.blob({format: 'png'}),
				await filtered.blob({format: 'png'}),
			)
		).mismatchedPixels,
	).toBe(0);
});

test('preserves inherited filters in a zoomed SVG', async () => {
	const render = async (filter: string) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'svg-filter-inherit',
					width: 100,
					height: 100,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<svg width={50} height={50} style={{zoom: 2, filter: 'blur(2px)'}}>
							<style>
								{'rect:not([style]) { filter: inherit; fill:red; }'}
							</style>
							<rect
								x={15}
								y={15}
								width={20}
								height={20}
								fill={filter === 'stylesheet' ? 'black' : 'red'}
								style={filter === 'stylesheet' ? undefined : {filter}}
							/>
						</svg>
					),
				},
				licenseKey: 'free-license',
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	const explicit = await render('blur(2px)');
	// WebKit currently ignores even explicit CSS filters on SVG image children.
	// Verify the serialized input independently of the browser's rasterizer.
	if ('filter' in OffscreenCanvasRenderingContext2D.prototype) {
		expect(
			(await compareNativePixels(explicit, await render('none')))
				.mismatchedPixels,
		).toBeGreaterThan(0);
	}

	const serializer = vi.spyOn(XMLSerializer.prototype, 'serializeToString');
	try {
		const inherited = await render('inherit');
		expect(
			(await compareNativePixels(explicit, await render('stylesheet')))
				.mismatchedPixels,
		).toBe(0);
		expect(
			(await compareNativePixels(explicit, inherited)).mismatchedPixels,
		).toBe(0);
		expect(
			serializer.mock.results.some(({value}) => {
				const rect = new DOMParser()
					.parseFromString(String(value), 'image/svg+xml')
					.querySelector('rect');
				return rect?.style.filter === 'blur(2px)';
			}),
		).toBe(true);
	} finally {
		serializer.mockRestore();
	}
});

test('preserves SVG root style selectors when capturing a filter group', async () => {
	const render = async (explicit: boolean) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'svg-root-selector',
				width: 120,
				height: 120,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<svg width={50} height={50}>
						<style>
							{'svg {zoom:2;filter:blur(2px)} svg:not([style]) rect {fill:red}'}
						</style>
						<rect
							x={10}
							y={10}
							width={30}
							height={30}
							fill={explicit ? 'red' : 'black'}
						/>
						<text x={4} y={8} fontSize={6}>
							A
						</text>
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

	expect(
		(await compareNativePixels(await render(true), await render(false)))
			.mismatchedPixels,
	).toBe(0);
});

const GradientStroke = ({mode}: {readonly mode: 'selector' | 'explicit'}) => {
	const hidden = useCurrentFrame() === 1;
	return (
		<svg
			className={hidden ? 'hidden-stroke' : undefined}
			width={80}
			height={60}
		>
			<style>
				{'svg {zoom:2;filter:blur(1px)}' +
					(mode === 'selector'
						? 'svg:not([style]):not(.hidden-stroke) ellipse {stroke:url(#arc)}'
						: '')}
			</style>
			<defs>
				<linearGradient id="arc">
					<stop offset="0" stopColor="red" />
					<stop offset="1" stopColor="blue" />
				</linearGradient>
			</defs>
			<ellipse
				cx={40}
				cy={30}
				rx={30}
				ry={20}
				strokeWidth={6}
				fill="none"
				stroke={mode === 'explicit' && !hidden ? 'url(#arc)' : 'none'}
			/>
		</svg>
	);
};

const strokeComposition = (mode: 'selector' | 'explicit') => ({
	id: 'stroke-selector',
	width: 160,
	height: 120,
	fps: 30,
	durationInFrames: 3,
	component: () => <GradientStroke mode={mode} />,
});

test('keeps a gradient stroke selected by the filtered SVG root across frames', async (t) => {
	const render = async (mode: 'selector' | 'explicit', frame: number) =>
		(
			await renderStillOnWeb({
				composition: strokeComposition(mode),
				frame,
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				inputProps: {},
			})
		).blob({format: 'png'});
	const painted = await render('explicit', 0);
	const empty = await render('explicit', 1);
	expect(
		(await countNativePixels(painted, empty)).mismatchedPixels,
	).toBeGreaterThan(0);

	const expected = [painted, empty, painted];
	const frames: Blob[] = [];
	if (t.task.file.projectName === 'webkit') {
		for (const frame of [0, 1, 2]) frames.push(await render('selector', frame));
	} else {
		const still = await render('selector', 0);
		expect((await compareNativePixels(painted, still)).mismatchedPixels).toBe(
			0,
		);
		// Capture before encoding and keep the same transparent backdrop as the stills.
		await renderMediaOnWeb({
			transparent: true,
			container: 'webm',
			composition: strokeComposition('selector'),
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			onFrame: async (frame) => {
				const canvas = new OffscreenCanvas(160, 120);
				const ctx = canvas.getContext('2d')!;
				ctx.drawImage(frame, 0, 0);
				frames.push(await canvas.convertToBlob());
				return frame;
			},
		});
	}

	expect(frames).toHaveLength(3);
	for (const [index, frame] of frames.entries()) {
		expect(
			(await compareNativePixels(expected[index], frame)).mismatchedPixels,
		).toBe(0);
	}
});

test('bounds a uniform group with a filter halo larger than the canvas limit', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	vi.stubGlobal(
		'OffscreenCanvas',
		class extends OffscreenCanvas {
			constructor(width: number, height: number) {
				if (Math.max(width, height) > 4096)
					throw new Error('Oversized filter halo ' + width + 'x' + height);
				super(width, height);
			}
		},
	);
	t.onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const result = await renderStillOnWeb({
		composition: {
			id: 'large-halo',
			width: 100,
			height: 100,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{width: 100, height: 100, filter: 'blur(10000px)'}}>
					<div style={{width: 100, height: 100, backgroundColor: 'red'}} />
				</div>
			),
		},
		frame: 0,
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
		inputProps: {},
	});
	const pixels = (await result.canvas())
		.getContext('2d')!
		.getImageData(0, 0, 100, 100).data;
	// Even the peak alpha of this 100px square is below half a byte at sigma 10000.
	expect(pixels.some((value) => value !== 0)).toBe(false);
});

test.for(['horizontal', 'vertical'])(
	'preserves one-pixel destination detail in a wide %s filtered export',
	async (axis, t) => {
		const horizontal = axis === 'horizontal';
		const width = horizontal ? 5000 : 40;
		const height = horizontal ? 40 : 5000;
		const stripes = [0, 2044, 2046, 4090, 4096, 4999];
		const render = async (factor: number) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'wide-strips',
					width,
					height,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								width: horizontal ? width * factor : width,
								height: horizontal ? height : height * factor,
								transformOrigin: '0 0',
								transform: horizontal
									? `scaleX(${1 / factor})`
									: `scaleY(${1 / factor})`,
								filter: 'opacity(0.5)',
								background: 'red',
							}}
						>
							{stripes.map((at) => (
								<div
									key={at}
									style={{
										position: 'absolute',
										left: horizontal ? at * factor : 0,
										top: horizontal ? 0 : at * factor,
										width: horizontal ? factor : width,
										height: horizontal ? height : factor,
										background: 'blue',
									}}
								/>
							))}
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return (await result.canvas())
				.getContext('2d')!
				.getImageData(0, 0, width, height).data;
		};

		const reference = await render(1);
		expect(reference[2]).toBe(255);
		expect(reference[horizontal ? 4 : 4 * width]).toBe(255);
		vi.stubGlobal(
			'OffscreenCanvas',
			class extends OffscreenCanvas {
				constructor(w: number, h: number) {
					if (Math.max(w, h) > 5000) throw new Error('Oversized strip capture');
					super(w, h);
				}
			},
		);
		t.onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const actual = await render(2);
		expect(actual.every((value, i) => value === reference[i])).toBe(true);
	},
);

test.for(['shadow', 'text'])(
	'keeps the full filtered leaf %s without an element child',
	async (kind, t) => {
		if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
			return t.skip();
		const large = kind === 'text';
		vi.stubGlobal(
			'OffscreenCanvas',
			class extends OffscreenCanvas {
				constructor(width: number, height: number) {
					if (Math.max(width, height) > 4096)
						throw new Error('Oversized leaf ' + width + 'x' + height);
					super(width, height);
				}
			},
		);
		t.onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		// An invisible second shadow reserves the full fade in the control.
		// The hidden span similarly requests subtree sizing without adding ink.
		const render = async (control: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'filtered-leaf-' + kind,
					width: large ? 2160 : 180,
					height: large ? 2160 : 180,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: large ? 0 : 50,
								top: large ? 0 : 50,
								width: large ? 40000 : 80,
								height: large ? 40000 : 80,
								transformOrigin: '0 0',
								transform: large ? 'scale(0.05,0.04)' : 'none',
								background: 'red',
								filter: 'opacity(0.5)',
								fontSize: 800,
								boxShadow: large
									? 'none'
									: control
										? '0 0 20px blue,0 0 0 40px transparent'
										: '0 0 20px blue',
							}}
						>
							{large ? 'Title' : null}
							{large && control ? <span style={{display: 'none'}} /> : null}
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
				ctx.getImageData(large ? 1900 : 29, large ? 1500 : 90, 1, 1).data[3],
			).toBeGreaterThan(0);
			return result.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(true), await render(false)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.for(['none', 'circle(50%)'])(
	'keeps style attribute selectors on filtered gradient leaves with clip-path %s',
	async (clipPath) => {
		const render = async (selector: string) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'filterStyleSelector',
						width: 96,
						height: 48,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<>
								<style>
									{'.filtered-leaf' +
										selector +
										` {width:80px;height:40px;background:linear-gradient(red,blue);filter:opacity(0.5);color:white;clip-path:${clipPath}}`}
								</style>
								<div className="filtered-leaf">Text</div>
							</>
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
					await render(''),
					await render(':not([style])'),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test('filters overlapping colors, leaf paints, shadows and rounded cards together', async (t) => {
	const colors = ['brightness(2)', 'saturate(2)', 'hue-rotate(90deg)'].flatMap(
		(filter, i) =>
			[true, false].map((opaque) => ({
				frame: 0,
				composition: {
					id: 'color-group-' + i + '-' + opaque,
					width: 80,
					height: 80,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							style={{
								width: 80,
								height: 80,
								filter,
								background: 'red',
								display: 'flex',
							}}
						>
							<div
								style={{
									margin: 10,
									width: 60,
									height: 60,
									background: opaque ? 'blue' : 'rgba(0,0,255,0.5)',
									opacity: opaque ? 0.5 : 1,
								}}
							/>
						</div>
					),
				},
			})),
	);
	const leaves = ['border', 'shadow', 'text'].flatMap((paint) =>
		(paint === 'text'
			? ['brightness(2)', 'saturate(2)']
			: ['brightness(2)', 'opacity(0.5)']
		).map((filter, i) => ({
			frame: 0,
			composition: {
				id: 'leaf-' + paint + i,
				width: 64,
				height: 64,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							width: 64,
							height: 64,
							boxSizing: 'border-box',
							filter,
							backgroundColor: 'red',
							border:
								paint === 'border' ? '10px solid rgba(0,0,255,0.5)' : undefined,
							boxShadow:
								paint === 'shadow'
									? 'inset 12px 0 0 rgba(0,0,255,0.5)'
									: undefined,
							font: 'bold 48px/64px Arial',
							color: 'rgba(0,0,255,0.5)',
						}}
					>
						{paint === 'text' ? 'M' : null}
					</div>
				),
			},
		})),
	);

	const cards =
		t.task.file.projectName === 'chromium'
			? [0.5, 3.5].flatMap((radius) =>
					[true, false].map((empty) => ({
						frame: 0,
						composition: {
							id: 'blur-card-' + radius * 10 + '-' + empty,
							width: 112,
							height: 88,
							fps: 30,
							durationInFrames: 1,
							component: () => (
								<div
									style={{
										position: 'absolute',
										left: 16.375,
										top: 16,
										width: 80,
										height: 56,
										backgroundColor: '#172034',
										borderRadius: 16,
										filter: 'blur(' + radius + 'px)',
									}}
								>
									{empty ? null : (
										<div
											style={{
												position: 'absolute',
												inset: 18,
												background: 'white',
											}}
										/>
									)}
								</div>
							),
						},
					})),
				)
			: [];

	await expectNativePixels({
		columns: 5,
		cases: [
			...colors,
			...leaves,
			...cards,
			...(t.task.file.projectName === 'chromium'
				? [
						{composition: filteredBackdrop, frame: 1},
						{
							frame: 0,
							composition: {
								id: 'zoomed-rounded-gradient',
								width: 112,
								height: 88,
								durationInFrames: 1,
								fps: 30,
								component: () => (
									<div
										style={{
											position: 'absolute',
											left: 4,
											top: 4,
											zoom: 2,
											width: 48,
											height: 36,
											boxSizing: 'border-box',
											borderRadius: 8,
											padding: 5,
											backgroundColor: 'red',
											backgroundImage: 'linear-gradient(blue, blue)',
											backgroundRepeat: 'no-repeat',
											backgroundOrigin: 'content-box',
											filter: 'blur(0px)',
										}}
									/>
								),
							},
						},
					]
				: []),
			...['opacity(0.5)', 'brightness(2)'].map((filter, i) => ({
				frame: 0,
				composition: {
					id: 'shadow-overlap-' + i,
					width: 72,
					height: 72,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								top: 8,
								left: 8,
								width: 32,
								height: 32,
								filter,
								boxShadow: '16px 8px 0 rgba(0,0,255,0.5), 8px 16px 0 red',
							}}
						/>
					),
				},
			})),
		],
	});
});

test('does not filter temporary caption measurement spans', async () => {
	const render = async (selector: string) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'caption-filter',
				width: 160,
				height: 60,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div className="caption-filter">
						<style>{`
                            .caption-filter span { display: inline-block; background: red; }
                            .caption-filter ${selector} { filter: opacity(0.5); }
                            /* Bound recursion even if the measurement span gets its own layer. */
                            .caption-filter span span span { filter: none; }
                        `}</style>
						<span>Caption</span>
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
		(await compareNativePixels(await render('> span'), await render('span')))
			.mismatchedPixels,
	).toBe(0);
});

test('does not expose a style attribute on the caption measurement span', async () => {
	const render = async (rule: string) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'measurement-attribute',
					width: 160,
					height: 100,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							className="measured-caption"
							style={{font: '20px Arial', color: 'blue'}}
						>
							<style>{rule}</style>Caption
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	expect(
		(
			await compareNativePixels(
				await render(''),
				await render(
					'.measured-caption span[style] {color:red;font-size:80px}',
				),
			)
		).mismatchedPixels,
	).toBe(0);
});

test('reserves the full text shadow fade on a filtered caption', (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
		return t.skip();
	const element = document.createElement('div');
	element.textContent = 'Caption';
	const filter = 'brightness(2)';
	Object.assign(element.style, {
		position: 'absolute',
		left: '100px',
		top: '100px',
		width: '400px',
		height: '16px',
		font: '16px/16px Arial',
		background: 'red',
		filter,
		textShadow: Array(8).fill('0 0 30px blue').join(', '),
	});
	document.body.appendChild(element);
	t.onTestFinished(() => element.remove());
	const box = element.getBoundingClientRect();
	const {output: capture} = getFilterRects({
		projected: false,
		element,
		filter,
		filterRoot: null,
		omitShadow: null,
	});
	// The canvas shadow can extend beyond the CSS blur radius on every side.
	expect(
		Math.min(
			box.left - capture.left,
			box.top - capture.top,
			capture.right - box.right,
			capture.bottom - box.bottom,
		),
	).toBeGreaterThanOrEqual(60);
});

test.for(['rows', 'columns'])(
	'keeps enlarged filtered %s sharp',
	async (axis, t) => {
		if (!('filter' in OffscreenCanvasRenderingContext2D.prototype))
			return t.skip();
		const rows = axis === 'rows';
		const result = await renderStillOnWeb({
			composition: {
				id: 'scaled-filter-' + axis,
				width: 40,
				height: 40,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							width: rows ? 40 : 20,
							height: rows ? 20 : 40,
							filter: 'brightness(2)',
							transformOrigin: '0 0',
							transform: rows ? 'scale(1,2)' : 'scale(2,1)',
						}}
					>
						{Array.from({length: 20}, (_, i) => (
							<div
								key={i}
								style={{
									position: 'absolute',
									left: rows ? 0 : i,
									top: rows ? i : 0,
									width: rows ? 40 : 1,
									height: rows ? 1 : 40,
									backgroundColor: i % 2 ? 'white' : 'black',
								}}
							/>
						))}
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		const actual = ctx.getImageData(0, 0, 40, 40).data;
		const expected = new Uint8ClampedArray(actual.length);
		for (let i = 0; i < 1600; i++) {
			const at = rows ? Math.floor(i / 40) : i % 40;
			expected.set(at % 4 < 2 ? [0, 0, 0, 255] : [255, 255, 255, 255], 4 * i);
		}

		expect(actual).toEqual(expected);
	},
);

test('keeps filtered captions wrapped around a float outside the layer', async () => {
	const render = async (filter: string) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'caption-float',
					width: 240,
					height: 156,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{position: 'absolute', inset: 0, font: '20px/24px Arial'}}
						>
							<div
								style={{
									float: 'left',
									width: 120,
									height: 48,
									backgroundColor: 'red',
								}}
							/>
							<div style={{filter}}>
								<div style={{textDecoration: 'underline', color: 'black'}}>
									This caption wraps around a floating image.
								</div>
							</div>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	// Black text is invariant under brightness. The filter must keep the
	// caption's measured line breaks even when it creates a separate surface.
	const reference = await render('none');
	const filtered = await render('brightness(2)');
	expect(
		(await compareNativePixels(reference, filtered)).mismatchedPixels,
	).toBe(0);
});

test.for(['internal', 'external'])(
	'measures a promoted SVG clip with %s root selectors',
	async (sheet) => {
		const render = async (selector: string) => {
			const rules = (
				<style>
					{'.zoomed-clip {zoom:2;filter:blur(0px);clip-path:url(#promoted)} svg' +
						selector +
						' #disc {r:20px}'}
				</style>
			);
			return (
				await renderStillOnWeb({
					composition: {
						id: 'filteredSvgClip',
						width: 120,
						height: 120,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<>
								{sheet === 'external' ? rules : null}
								<svg className="zoomed-clip" width="60" height="60">
									{sheet === 'internal' ? rules : null}
									<defs>
										<clipPath id="promoted">
											<circle id="disc" cx="30" cy="30" r="5" />
										</clipPath>
									</defs>
									<rect width="60" height="60" fill="red" />
								</svg>
							</>
						),
					},
					frame: 0,
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
					inputProps: {},
				})
			).blob({format: 'png'});
		};

		expect(
			(
				await compareNativePixels(
					await render(''),
					await render(':not([style])'),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test('keeps rotated canvas stripes sharp under a color filter and zoom', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Compare a clipped group and a lone canvas that crosses the viewport.
	const render = async (size: number, clip: boolean, onChild = false) =>
		(
			await renderStillOnWeb({
				composition: {
					id: 'filtered-stripes',
					width: clip ? 144 : 64,
					height: clip ? 144 : 64,
					fps: 30,
					durationInFrames: 1,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: clip ? 24 : -8,
								top: clip ? 24 : -16,
								overflow: clip ? 'hidden' : 'visible',
								transformOrigin: 'top left',
								width: size,
								height: size,
								filter: onChild ? undefined : 'brightness(1.25)',
								transform: `rotate(8deg) scale(${96 / size})`,
							}}
						>
							<canvas
								ref={(canvas) => {
									if (!canvas) return;
									const ctx = canvas.getContext('2d')!;
									ctx.fillStyle = 'white';
									ctx.fillRect(0, 0, 96, 96);
									ctx.fillStyle = 'black';
									for (let x = 0; x < 96; x += 2) ctx.fillRect(x, 0, 1, 96);
								}}
								width={96}
								height={96}
								style={{
									filter: onChild ? 'brightness(1.25)' : undefined,
									display: 'block',
									width: '100%',
									height: '100%',
								}}
							/>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
	// A clipped group needs a zoomed layer. A lone bitmap should match
	// the same filter applied directly to the canvas.
	const full = await render(96, true);
	const zoom = await render(48, true);
	expect((await compareNativePixels(full, zoom)).mismatchedPixels).toBe(0);
	const direct = await render(64, false, true);
	const wrapped = await render(64, false);
	expect((await compareNativePixels(direct, wrapped)).mismatchedPixels).toBe(0);
});
