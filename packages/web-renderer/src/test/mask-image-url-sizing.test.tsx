import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {createMaskImageLayersGridFixture} from './fixtures/mask-image-layers';
import '../symbol-dispose';
import {maskImageUrlCalcPosition} from './fixtures/mask-image-url-calc-position';
import {
	maskMathExtendedTransparent,
	maskMathExtendedMultipleTransparent,
} from './fixtures/mask-image-url-math-size';
import {
	maskImageUrlSizing,
	rasterMask,
	rasterMaskTiles,
} from './fixtures/mask-image-url-sizing';
import {
	captureNativeReference,
	countNativePixels,
	compareNativePixels,
} from './native-reference';
import {testCompositions, testImage} from './utils';

test('renders raster mask sizing and repeat at scale 2', async () => {
	const scale = 2;
	await page.viewport(500 * scale, 180 * scale);
	const blob = await (
		await renderStillOnWeb({
			composition: maskImageUrlSizing,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			scale,
		})
	).blob({format: 'png'});
	await testImage({
		blob,
		testId: `mask-image-url-sizing-${scale}`,
		threshold: 0.02,
	});
});

test('tiles a 520px mask instead of stretching it at scale 0.5', async () => {
	const scale = 0.5;
	const Component = () => (
		<div
			style={{
				width: 1040,
				height: 520,
				backgroundColor: 'red',
				maskImage: `url("${rasterMask}")`,
				maskSize: '520px 520px',
				maskRepeat: 'repeat',
			}}
		/>
	);
	const blob = await (
		await renderStillOnWeb({
			composition: {
				component: Component,
				id: 'repeating-mask',
				fps: 30,
				width: 1040,
				height: 520,
				durationInFrames: 1,
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
			scale,
		})
	).blob({format: 'png'});
	const bitmap = await createImageBitmap(blob);
	try {
		const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
			'2d',
		)!;
		context.drawImage(bitmap, 0, 0);
		for (const [x, alpha] of [
			[130, 255],
			[390, 0],
			[650, 255],
			[910, 0],
		]) {
			expect(context.getImageData(x * scale, 260 * scale, 1, 1).data[3]).toBe(
				alpha,
			);
		}
	} finally {
		bitmap.close();
	}
});

const cases: {
	size: string;
	repeat: string;
	samples: [number, number, number][];
}[] = [
	{
		size: 'contain',
		repeat: 'no-repeat',
		samples: [
			[25, 25, 255],
			[75, 25, 0],
			[25, 55, 0],
		],
	},
	{
		size: 'cover',
		repeat: 'no-repeat',
		samples: [
			[20, 20, 255],
			[90, 20, 0],
		],
	},
	{
		size: 'auto',
		repeat: 'no-repeat',
		samples: [
			[0, 0, 255],
			[9, 0, 0],
			[0, 8, 0],
		],
	},
	{
		size: '50% auto',
		repeat: 'no-repeat',
		samples: [
			[10, 10, 255],
			[40, 10, 0],
			[10, 40, 0],
		],
	},
	{
		size: 'auto 20px',
		repeat: 'no-repeat',
		samples: [
			[10, 10, 255],
			[30, 10, 0],
			[10, 30, 0],
		],
	},
	{
		size: '0px 0px',
		repeat: 'repeat',
		samples: [
			[0, 0, 0],
			[50, 30, 0],
		],
	},
	{
		size: '40px 20px',
		repeat: 'repeat no-repeat',
		samples: [
			[10, 10, 255],
			[30, 10, 0],
			[50, 10, 255],
			[10, 30, 0],
		],
	},
	{
		size: '40px 20px',
		repeat: 'no-repeat repeat',
		samples: [
			[10, 10, 255],
			[30, 10, 0],
			[10, 30, 255],
			[50, 30, 0],
		],
	},
];

// All cases share one render: each case gets its own 100x60 cell with a 10px gap.
test('preserves intrinsic sizing and alpha for every size / repeat case', async () => {
	const Component = () => (
		<>
			{cases.map(({size, repeat}, index) => (
				<div
					key={`${size} / ${repeat}`}
					style={{
						position: 'absolute',
						left: (index % 4) * 110,
						top: Math.floor(index / 4) * 70,
						width: 100,
						height: 60,
						backgroundColor: 'red',
						maskImage: `url("${rasterMask}")`,
						maskSize: size,
						maskRepeat: repeat,
					}}
				/>
			))}
		</>
	);
	const blob = await (
		await renderStillOnWeb({
			composition: {
				component: Component,
				id: 'sized-mask',
				fps: 30,
				width: 430,
				height: 130,
				durationInFrames: 1,
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	const bitmap = await createImageBitmap(blob);
	try {
		const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
			'2d',
		)!;
		context.drawImage(bitmap, 0, 0);
		const expected: string[] = [];
		const actual: string[] = [];
		cases.forEach(({size, repeat, samples}, index) => {
			for (const [x, y, alpha] of samples) {
				const label = `${size} / ${repeat} at ${x},${y}: alpha`;
				expected.push(`${label} ${alpha}`);
				actual.push(
					`${label} ${
						context.getImageData(
							(index % 4) * 110 + x,
							Math.floor(index / 4) * 70 + y,
							1,
							1,
						).data[3]
					}`,
				);
			}
		});
		expect(actual).toEqual(expected);
	} finally {
		bitmap.close();
	}
});

test('clips a repeating mask to its border box when children overflow', async () => {
	const Component = () => (
		<div
			style={{
				position: 'absolute',
				left: 10,
				top: 10,
				width: 40,
				height: 40,
				maskImage: `url("${rasterMask}")`,
				maskSize: '20px 20px',
				maskRepeat: 'repeat',
			}}
		>
			<div style={{width: 100, height: 100, backgroundColor: 'red'}} />
		</div>
	);
	const blob = await (
		await renderStillOnWeb({
			composition: {
				component: Component,
				id: 'clipped-mask',
				fps: 30,
				width: 120,
				height: 120,
				durationInFrames: 1,
			},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	const bitmap = await createImageBitmap(blob);
	try {
		const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
			'2d',
		)!;
		context.drawImage(bitmap, 0, 0);
		for (const [x, y, alpha] of [
			[15, 15, 255],
			[35, 35, 255],
			[55, 15, 0],
			[15, 55, 0],
			[95, 95, 0],
		]) {
			expect(context.getImageData(x, y, 1, 1).data[3]).toBe(alpha);
		}
	} finally {
		bitmap.close();
	}
});

const maskOperations = ['add', 'intersect', 'exclude', 'subtract'] as const;

for (const style of [
	{},
	{maskRepeat: 'no-repeat', maskSize: '48px 32px'},
	{maskRepeat: 'repeat-x', maskPosition: 'left top'},
	{maskSize: 'cover'},
	{maskSize: '50% 100%'},
	{maskSize: '48px 32px'},
	...maskOperations.flatMap((maskComposite) =>
		['luminance', 'alpha, luminance', 'luminance, alpha'].map((maskMode) => ({
			maskComposite,
			maskMode,
			maskPosition: 'center, 0px 0px',
		})),
	),
	...maskOperations.flatMap(
		(maskComposite) =>
			[
				{
					maskComposite,
					maskMode: 'luminance, alpha',
					layers: ['url', 'linear-gradient(white, transparent)'],
				},
				{
					maskComposite,
					maskMode: 'match-source, luminance',
					layers: ['radial-gradient(white, transparent)', 'url'],
				},
				{
					maskComposite,
					maskMode: 'luminance, alpha',
					layers: ['none', 'linear-gradient(white, transparent)', 'url'],
				},
			] as const,
	),
] as const) {
	test(
		'matches native raster luminance ' + JSON.stringify(style),
		async (t) => {
			if (!CSS.supports('mask-mode', 'luminance')) {
				t.skip();
				return;
			}

			const tile = document.createElement('canvas');
			tile.width = 24;
			tile.height = 16;
			const ctx = tile.getContext('2d');
			if (!ctx) throw new Error('Missing canvas context');
			['black', 'white', 'gray', 'red', 'rgba(255,255,255,0.5)'].forEach(
				(color, i) => {
					ctx.fillStyle = color;
					ctx.fillRect(4 * i, 0, 4, 16);
				},
			);
			const url = 'url("' + tile.toDataURL() + '")';
			const {layers, ...properties} =
				'layers' in style
					? style
					: {
							...style,
							layers: 'maskComposite' in style ? ['url', 'url'] : ['url'],
						};
			const composition = {
				id: 'mask-luminance',
				width: 106,
				height: 57,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{background: 'white'}}>
						<div
							style={{
								width: 106,
								height: 57,
								background: 'black',
								maskPosition: 'center',
								maskMode: 'luminance',
								maskImage: layers
									.map((layer) => (layer === 'url' ? url : layer))
									.join(', '),
								...properties,
							}}
						/>
					</div>
				),
			};
			const native = await captureNativeReference(composition, 0, {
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
			expect((await countNativePixels(native, actual)).mismatchedPixels).toBe(
				0,
			);
		},
	);
}

for (const unsupported of [
	{
		maskMode: 'luminance',
		maskImage: 'url("' + rasterMask + '"), linear-gradient(white, transparent)',
	},
	{
		maskOrigin: 'content-box',
		maskClip: 'content-box, no-clip',
		maskImage: 'url("' + rasterMask + '"), url("' + rasterMask + '")',
	},
	{maskClip: 'no-clip'},
]) {
	test(`rejects unsupported raster mask styles: ${JSON.stringify(unsupported)}`, async () => {
		const Component = () => (
			<div
				style={{
					width: 100,
					height: 60,
					backgroundColor: 'red',
					maskImage: `url("${rasterMask}")`,
					maskSize: '20px 20px',
					maskRepeat: 'repeat',
					...unsupported,
				}}
			/>
		);
		await expect(
			renderStillOnWeb({
				composition: {
					component: Component,
					id: 'unsupported-mask',
					fps: 30,
					width: 100,
					height: 60,
					durationInFrames: 1,
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			}),
		).rejects.toThrow('Unsupported value');
	});
}

test(
	'renders positioned masks, compositing operators and CSS math sizes',
	{timeout: 15_000},
	async () => {
		await testCompositions({
			scale: null,
			cases: [
				maskImageUrlCalcPosition,
				createMaskImageLayersGridFixture(false),
				maskMathExtendedTransparent,
				maskMathExtendedMultipleTransparent,
			].map((composition) => ({composition, frame: 1})),
			columns: 2,
			testId: 'mask-image-position-layers-math',
		});
	},
);

for (const layered of [false, true]) {
	test(
		'matches native raster space masks at intrinsic size, layered ' + layered,
		async () => {
			// Exercise gaps, one tile, clipping, exact fits and fractional gaps.
			const boxes = [
				[74, 37],
				[24, 13],
				[13, 6],
				[64, 32],
				[47, 23],
			];
			const composition = {
				id: 'mask-space',
				width: 400,
				height: 200,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							background: 'white',
							width: 400,
							height: 200,
							position: 'relative',
						}}
					>
						{[
							'space',
							'space repeat',
							'repeat space',
							'space no-repeat',
							'no-repeat space',
						].map((maskRepeat, row) =>
							boxes.map(([width, height], column) => (
								<div
									key={maskRepeat + width}
									style={{
										position: 'absolute',
										left: column * 80,
										top: row * 40,
										width,
										height,
										background: 'black',
										maskImage:
											'url("' +
											rasterMask +
											'")' +
											(layered
												? ', linear-gradient(90deg, black 50%, transparent 50%)'
												: ''),
										maskPosition: 'center',
										maskRepeat,
										maskComposite: layered ? 'intersect' : 'add',
									}}
								/>
							)),
						)}
					</div>
				),
			};
			const native = await captureNativeReference(composition, 0, {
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
			expect((await countNativePixels(native, actual)).mismatchedPixels).toBe(
				0,
			);
		},
	);
}

test.for([0, 1, 2, 3])(
	'matches native single-axis, round and space URL masks at frame %i',
	async (frame) => {
		const reference = await captureNativeReference(rasterMaskTiles, frame, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: rasterMaskTiles,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['round', 'space'])(
	'matches a 20px %s URL mask at the canvas edge',
	async (maskRepeat) => {
		const fixture = {
			component: () => (
				<div style={{backgroundColor: 'white', width: 100, height: 60}}>
					<div
						style={{
							width: 100,
							height: 60,
							backgroundColor: 'red',
							maskImage: 'url("' + rasterMask + '")',
							maskSize: '20px 20px',
							maskRepeat,
						}}
					/>
				</div>
			),
			id: 'sized-mask-' + maskRepeat,
			width: 100,
			height: 60,
			durationInFrames: 1,
			fps: 30,
		};
		const reference = await captureNativeReference(fixture, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: fixture,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['border-box', 'border-box, no-clip', 'no-translate', 'reverse'])(
	'keeps translated SVG mask overflow %s',
	async (mode) => {
		const fixture = {
			component: () => (
				<div style={{backgroundColor: 'white', width: 120, height: 64}}>
					<svg width={120} height={64} style={{position: 'absolute'}}>
						<defs>
							<mask
								id="overflow-tile"
								maskUnits="userSpaceOnUse"
								x={0}
								y={0}
								width={80}
								height={32}
							>
								<rect x={16} y={0} width={64} height={32} fill="white" />
							</mask>
						</defs>
					</svg>
					<div
						style={{
							position: 'absolute',
							left: mode === 'no-translate' ? 16 : 80,
							top: 16,
							width: 32,
							height: 32,
							maskClip: mode === 'border-box, no-clip' ? mode : 'border-box',
							transform: mode === 'no-translate' ? 'none' : 'translateX(-64px)',
							maskImage:
								mode === 'reverse'
									? 'url("#overflow-tile"), url("' + rasterMask + '")'
									: 'url("' + rasterMask + '"), url("#overflow-tile")',
							maskSize:
								mode === 'reverse' ? 'auto, 16px 8px' : '16px 8px, auto',
							maskRepeat:
								mode === 'reverse' ? 'no-repeat, round' : 'round, no-repeat',
							maskComposite: 'add',
						}}
					>
						<div style={{width: 80, height: 32, backgroundColor: 'red'}} />
					</div>
				</div>
			),
			id: 'mask-overflow-tiles',
			width: 120,
			height: 64,
			durationInFrames: 1,
			fps: 30,
		};
		const reference = await captureNativeReference(fixture, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: fixture,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test.for(['round', 'space'])('hides zero-size %s tiles', async (maskRepeat) => {
	const url = 'url("' + rasterMask + '")';
	const fixture = {
		component: () => (
			<div style={{backgroundColor: 'white'}}>
				{[url, url + ', none, ' + url].map((maskImage) => (
					<div key={maskImage} style={{display: 'flex'}}>
						{[
							'0px 0px',
							'0px 8px',
							'12px 0px',
							'0% auto',
							'calc(50% - 15px) 8px',
							'16px 8px',
						].map((maskSize) => (
							<div
								key={maskSize}
								style={{
									width: 30,
									height: 30,
									backgroundColor: 'red',
									maskImage,
									maskSize,
									maskRepeat,
								}}
							/>
						))}
					</div>
				))}
			</div>
		),
		id: 'zero-mask-' + maskRepeat,
		width: 180,
		height: 60,
		durationInFrames: 1,
		fps: 30,
	};
	const reference = await captureNativeReference(fixture, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: fixture,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test.for(['round', 'space'])(
	'preserves %s mask edges at fractional offsets',
	async (maskRepeat) => {
		const offsets = [
			-1.75, -1.5, -1.25, -0.75, -0.5, -0.25, 0.25, 0.5, 0.75, 1.25, 1.5, 1.75,
		];
		const tile = document.createElement('canvas');
		tile.width = 1;
		tile.height = 1;
		tile.getContext('2d')!.fillRect(0, 0, 1, 1);
		const maskImage = 'url("' + tile.toDataURL() + '")';
		const fixture = {
			component: () => (
				<div
					style={{
						backgroundColor: 'white',
						width: 100,
						height: offsets.length * 10,
					}}
				>
					{offsets.map((x) => (
						<div
							key={x}
							style={{
								width: 100,
								height: 10,
								backgroundColor: 'red',
								maskImage,
								maskRepeat,
								maskSize: '10px 10px',
								transform: 'translateX(' + x + 'px)',
							}}
						/>
					))}
				</div>
			),
			id: 'mask-fraction-' + maskRepeat,
			width: 100,
			height: offsets.length * 10,
			durationInFrames: 1,
			fps: 30,
		};
		const reference = await captureNativeReference(fixture, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition: fixture,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

test('an all-none mask list leaves the element visible', async () => {
	const fixture = {
		id: 'disabled-mask-list',
		width: 120,
		height: 40,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{display: 'flex', backgroundColor: 'white'}}>
				{['none', 'none, none', 'none, none, none'].map((maskImage) => (
					<div
						key={maskImage}
						style={{
							width: 40,
							height: 40,
							backgroundColor: 'red',
							maskSize: '0px 0px',
							maskRepeat: 'round',
							maskImage,
						}}
					/>
				))}
			</div>
		),
	};
	const reference = await captureNativeReference(fixture, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: fixture,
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

const maskBoxes = ['border-box', 'padding-box', 'content-box'];
test.for(['repeat', 'no-repeat', 'repeat-x', 'round', 'space', 'round space'])(
	'fits URL masks to inner boxes with %s',
	async (maskRepeat) => {
		const composition = {
			id: 'inner-mask',
			width: 288,
			height: 384,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						backgroundColor: 'white',
						display: 'grid',
						gridTemplateColumns: 'repeat(3,96px)',
					}}
				>
					{[false, true].flatMap((layered) =>
						maskBoxes.flatMap((maskOrigin) =>
							maskBoxes.map((maskClip) => (
								<div
									key={[maskOrigin, maskClip, layered].join('-')}
									style={{
										boxSizing: 'border-box',
										width: 96,
										height: 64,
										padding: '6px 10px 10px 6px',
										border: '4px solid blue',
										backgroundColor: 'red',
										maskImage:
											'url("' +
											rasterMask +
											'")' +
											(layered
												? ',linear-gradient(black 50%, transparent 50%)'
												: ''),
										maskSize: layered ? '16px 8px, 100% 100%' : '16px 8px',
										maskRepeat,
										maskOrigin,
										maskClip,
										maskPosition: 'center',
										maskComposite: layered ? 'intersect' : 'add',
									}}
								/>
							)),
						),
					)}
				</div>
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
	},
);

test('resolves zero-size tiles against the mask origin', async () => {
	const composition = {
		id: 'mask-inner-zero',
		width: 192,
		height: 64,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{display: 'flex', backgroundColor: 'white'}}>
				{['padding-box', 'content-box'].map((maskOrigin) => (
					<div
						key={maskOrigin}
						style={{
							width: 96,
							height: 64,
							boxSizing: 'border-box',
							padding: 8,
							border: '4px solid blue',
							backgroundColor: 'red',
							maskImage: 'url("' + rasterMask + '")',
							maskRepeat: 'round',
							maskSize: 'calc(100% - 72px) 8px',
							maskOrigin,
						}}
					/>
				))}
			</div>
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

test.for(['repeat-x', 'repeat-y'])(
	'paints intrinsic %s tiles even with an empty content box',
	async (maskRepeat) => {
		const horizontal = maskRepeat === 'repeat-x';
		const composition = {
			id: 'intrinsic-mask',
			width: 200,
			height: 40,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{display: 'flex', backgroundColor: 'white'}}>
					{['auto', '16px auto', 'auto 8px', 'cover', 'contain'].map(
						(maskSize) => (
							<div
								key={maskSize}
								style={{
									width: 40,
									height: 40,
									boxSizing: 'border-box',
									padding: horizontal ? '0 20px' : '20px 0',
									backgroundColor: 'red',
									maskImage: 'url("' + rasterMask + '")',
									maskRepeat,
									maskSize,
									maskOrigin: 'content-box',
									maskClip: 'border-box',
								}}
							/>
						),
					)}
				</div>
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
	},
);
