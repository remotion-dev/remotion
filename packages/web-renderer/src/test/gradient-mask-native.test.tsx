import {AbsoluteFill} from 'remotion';
import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels, makeNativeGrid} from './expect-native-pixels';
import {rasterMask} from './fixtures/mask-image-url-sizing';
import {captureNativeReference, countNativePixels} from './native-reference';

const cases: Record<string, React.CSSProperties> = {
	'linear gradient': {
		maskImage: 'linear-gradient(to right, black, transparent)',
	},
	'linear gradient with px stops': {
		maskImage: 'linear-gradient(to right, black 20px, transparent 60px)',
	},
	'two gradient layers': {
		maskImage:
			'linear-gradient(to right, black, transparent), linear-gradient(to bottom, black 30%, transparent 30%)',
	},
	'radial gradient': {
		maskImage: 'radial-gradient(circle, black 40%, transparent 41%)',
	},
	'conic gradient': {
		maskImage: 'conic-gradient(black 25%, transparent 25%)',
	},
	'sized and repeated gradient': {
		maskImage: 'linear-gradient(black, transparent)',
		maskSize: '50% 50%',
		maskRepeat: 'repeat',
	},
	'none and gradient layers': {
		maskImage: 'none, radial-gradient(circle, black 40%, transparent 41%)',
	},
	...Object.fromEntries(
		(['add', 'subtract', 'intersect', 'exclude'] as const).flatMap(
			(maskComposite) => [
				[
					`two gradient layers with mask-composite: ${maskComposite}`,
					{
						maskImage:
							'linear-gradient(to right, black 60%, transparent 60%), radial-gradient(circle, black 40%, transparent 41%)',
						maskComposite,
					},
				],
				[
					`gradient and url() layers with mask-composite: ${maskComposite}`,
					{
						maskImage: `linear-gradient(to right, black 60%, transparent 60%), url("${rasterMask}")`,
						maskComposite,
						maskSize: 'auto, 16px 8px',
						maskRepeat: 'no-repeat, repeat',
						maskPosition: '0 0, 7px 5px',
					},
				],
			],
		),
	),
};

test('matches native gradient, raster and composite mask layers', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const fixture = makeNativeGrid(
		{
			// Keep the composite masks in two rows to match standalone rasterization.
			columns: 8,
			cases: Object.entries(cases).map(([name, style]) => ({
				frame: 0,
				composition: {
					component: () => (
						<AbsoluteFill
							style={{
								backgroundColor: 'white',
								justifyContent: 'center',
								alignItems: 'center',
							}}
						>
							<div
								style={{
									width: 120,
									height: 90,
									background: 'linear-gradient(90deg, #e11d48, #2563eb)',
									...style,
								}}
							/>
						</AbsoluteFill>
					),
					id: `mask-${name.replace(/[^a-z0-9]+/gi, '-')}`,
					width: 140,
					height: 100,
					fps: 30,
					durationInFrames: 1,
				},
			})),
		},
		'white',
	);
	const reference = await captureNativeReference(fixture, 0, {
		omitBackground: false,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: fixture,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
		})
	).blob({format: 'png'});

	// The browser may round a masked color channel differently by 1.
	expect(
		(await countNativePixels(reference, actual)).maxChannelDelta,
	).toBeLessThanOrEqual(2);
});

test.for([1.5, 2.5])(
	'a hard gradient mask cuts at the same pixel as a narrower box at scale %s',
	async (scale) => {
		// 17px becomes a fractional canvas width at these scales, while the
		// box edges and the 8px cut land on whole pixels.
		const render = async (width: number, maskImage: string) => {
			const result = await renderStillOnWeb({
				composition: {
					component: () => (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<div
								style={{
									position: 'absolute',
									left: 10,
									top: 10,
									width,
									height: 20,
									backgroundColor: '#2563eb',
									maskImage,
								}}
							/>
						</AbsoluteFill>
					),
					id: 'hard-mask-scale',
					width: 40,
					height: 40,
					fps: 30,
					durationInFrames: 1,
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				scale,
			});
			return result.blob({format: 'png'});
		};

		const expected = await render(8, 'none');
		for (const maskImage of [
			'linear-gradient(90deg, black 8px, transparent 8px)',
			'linear-gradient(90deg, black 8px, transparent 8px), linear-gradient(90deg, black 8px, transparent 8px)',
		]) {
			expect(
				(await countNativePixels(expected, await render(17, maskImage)))
					.maxChannelDelta,
			).toBeLessThanOrEqual(2);
		}
	},
);

test.for([1.5, 2.5])(
	'layered image masks and SVG clip paths cut at the same pixel as a narrower box at scale %s',
	async (scale) => {
		const canvas = new OffscreenCanvas(1, 1);
		const context = canvas.getContext('2d')!;
		context.fillRect(0, 0, 1, 1);
		const opaqueImage = URL.createObjectURL(
			await canvas.convertToBlob({type: 'image/png'}),
		);

		const render = async (width: number, style: React.CSSProperties) => {
			const result = await renderStillOnWeb({
				composition: {
					component: () => (
						<AbsoluteFill style={{backgroundColor: 'white'}}>
							<svg width={0} height={0} style={{position: 'absolute'}}>
								<clipPath id="first-8px" clipPathUnits="userSpaceOnUse">
									<rect x={0} y={0} width={8} height={20} />
								</clipPath>
							</svg>
							<div
								style={{
									position: 'absolute',
									left: 10,
									top: 10,
									width,
									height: 20,
									backgroundColor: '#2563eb',
									...style,
								}}
							/>
						</AbsoluteFill>
					),
					id: 'cut-scale',
					width: 40,
					height: 40,
					fps: 30,
					durationInFrames: 1,
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				scale,
			});
			return result.blob({format: 'png'});
		};

		try {
			const expected = await render(8, {});
			for (const style of [
				{
					maskImage: `url("${opaqueImage}"), url("${opaqueImage}")`,
					maskSize: '8px 100%',
					maskRepeat: 'no-repeat',
				},
				{clipPath: 'url(#first-8px)'},
			]) {
				expect(
					(await countNativePixels(expected, await render(17, style)))
						.maxChannelDelta,
				).toBeLessThanOrEqual(2);
			}
		} finally {
			URL.revokeObjectURL(opaqueImage);
		}
	},
);

test('preserves mixed WebKit mask operators inside and outside an inset clip', async (t) => {
	if (
		!CSS.supports('-webkit-mask-composite', 'source-in, destination-out') ||
		t.task.file.projectName === 'firefox'
	) {
		t.skip();
		return;
	}

	const fixture = {
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{['none', 'inset(2px round 4px)'].map((clipPath, index) => (
					<div
						key={clipPath}
						style={{
							position: 'absolute',
							left: index * 64,
							width: 64,
							height: 64,
							clipPath,
						}}
					>
						<AbsoluteFill
							style={{
								backgroundColor: 'red',
								maskImage:
									'linear-gradient(90deg, black 75%, transparent 75%), linear-gradient(black 50%, transparent 50%), linear-gradient(90deg, transparent 25%, black 25%)',
								WebkitMaskComposite: 'source-in, destination-out',
							}}
						/>
					</div>
				))}
			</AbsoluteFill>
		),
		id: 'mixed-legacy-mask',
		width: 128,
		height: 64,
		fps: 30,
		durationInFrames: 1,
	};
	const reference = await captureNativeReference(fixture);
	const actual = await (
		await renderStillOnWeb({
			composition: fixture,
			licenseKey: 'free-license',
			inputProps: {},
			frame: 0,
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await countNativePixels(reference, actual)).mismatchedPixels).toBe(0);
});

test('preserves mask box geometry on padded children inside inset clips', async (t) => {
	if (!CSS.supports('-webkit-mask-composite', 'source-over')) {
		t.skip();
		return;
	}

	const fixture = {
		component: () => (
			<AbsoluteFill style={{background: 'white'}}>
				{(
					[
						{maskClip: 'content-box'},
						{maskClip: 'content-box', borderRadius: '24px'},
						{maskClip: 'content-box', borderRadius: '24px', border: 'none'},
						{maskClip: 'padding-box', borderRadius: '24px'},
						{maskClip: 'padding-box'},
						{
							maskOrigin: 'content-box',
							maskRepeat: 'no-repeat',
							maskSize: '50% 100%',
						},
					] as const
				).map((style, i) => (
					<div
						key={JSON.stringify(style)}
						style={{
							position: 'absolute',
							left: i * 80,
							width: 80,
							height: 64,
							clipPath: 'inset(2px)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: 0,
								background: 'red',
								border: '4px solid red',
								padding: '6px 10px',
								maskImage: 'linear-gradient(black, black)',
								...style,
								WebkitMaskComposite: 'source-over',
							}}
						/>
					</div>
				))}
			</AbsoluteFill>
		),
		id: 'inset-mask-box',
		width: 480,
		height: 64,
		fps: 30,
		durationInFrames: 1,
	};
	const reference = await captureNativeReference(fixture);
	const actual = await (
		await renderStillOnWeb({
			composition: fixture,
			licenseKey: 'free-license',
			inputProps: {},
			frame: 0,
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await countNativePixels(reference, actual)).mismatchedPixels).toBe(0);
});

test.for([
	'masked conic',
	'conic sibling',
	'double border',
	'double top border',
] as const)(
	'preserves %s inside a rounded inset with a legacy mask',
	async (target, t) => {
		if (!CSS.supports('-webkit-mask-composite', 'source-over')) {
			t.skip();
			return;
		}

		const sibling = target !== 'masked conic';
		const fixture = {
			component: () => (
				<AbsoluteFill style={{clipPath: 'inset(2px round 4px)'}}>
					{sibling ? (
						<div
							style={{
								position: 'absolute',
								left: 8,
								top: 8,
								width: 64,
								height: 48,
								background: 'green',
								maskImage:
									'linear-gradient(90deg, black 75%, transparent 75%), linear-gradient(black 50%, transparent 50%), linear-gradient(90deg, transparent 25%, black 25%)',
								WebkitMaskComposite: 'source-in, destination-out',
							}}
						/>
					) : null}
					<div
						style={{
							position: 'absolute',
							inset: 8,
							left: sibling ? 88 : 8,
							...(target === 'double border'
								? {border: '6px double red'}
								: target === 'double top border'
									? {borderTop: '6px double red'}
									: {
											background:
												'conic-gradient(red 0deg 180deg, blue 180deg)',
										}),
							maskImage: sibling ? undefined : 'linear-gradient(black, black)',
							WebkitMaskComposite: sibling ? undefined : 'source-over',
						}}
					/>
				</AbsoluteFill>
			),
			id: 'inset-legacy-mask',
			width: sibling ? 160 : 80,
			height: 64,
			fps: 30,
			durationInFrames: 1,
		};
		const actual = await (
			await renderStillOnWeb({
				composition: fixture,
				licenseKey: 'free-license',
				frame: 0,
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const native = await captureNativeReference(fixture);
		if (
			t.task.file.projectName === 'webkit' &&
			target !== 'double top border'
		) {
			// WebKit dithers conic stops and antialiases double border corners
			// differently in SVG even without a mask. Compare the
			// footprint of painted pixels independently of color and opacity.
			const coverage = async (blob: Blob) => {
				const image = await createImageBitmap(blob);
				try {
					const ctx = new OffscreenCanvas(
						fixture.width,
						fixture.height,
					).getContext('2d');
					if (!ctx) throw new Error('Could not create coverage canvas');
					ctx.drawImage(image, 0, 0);
					const {data} = ctx.getImageData(0, 0, fixture.width, fixture.height);
					return data
						.filter((_, i) => i % 4 === 3)
						.map((alpha) => Number(alpha !== 0));
				} finally {
					image.close();
				}
			};

			const painted = await coverage(actual);
			if (target !== 'double border') {
				expect(
					painted.filter(
						(v, i) => v && i % fixture.width >= fixture.width - 80,
					),
				).toHaveLength(64 * 48);
			}

			expect(painted).toEqual(await coverage(native));
			return;
		}

		expect((await countNativePixels(native, actual)).mismatchedPixels).toBe(0);
	},
);

test('matches native gradient mask sizes and repeat directions', async () => {
	const tiles = [
		['repeat-x', '53px 57px'],
		['repeat-y', '100% 19px'],
		['repeat', '50% 19px'],
		['no-repeat', '53px 57px'],
		['repeat-y', '53px 57px'],
	] as const;
	await expectNativePixels({
		columns: 5,
		cases: tiles.map(([maskRepeat, maskSize]) => {
			const composition = {
				id: `gradient-${maskRepeat}-${maskSize}`,
				width: 106,
				height: 57,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<AbsoluteFill style={{background: 'white'}}>
						<AbsoluteFill
							style={{
								background: 'black',
								maskImage: 'linear-gradient(30deg, black, transparent)',
								maskRepeat,
								maskSize,
								maskPosition: 'center',
							}}
						/>
					</AbsoluteFill>
				),
			};

			return {composition, frame: 0};
		}),
	});
});

test('keeps a radial reveal centered under fractional zoom', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const reveals = [1.09, 1.18].flatMap((zoom) =>
		[
			{left: 24, translate: 'none', offset: ''},
			{left: 24.375, translate: 'none', offset: ''},
			{left: 24, translate: '0.375px 0', offset: ''},
			{left: 24, translate: 'none', offset: 'translateX(0.375px) '},
		].map(({left, translate, offset}, index) => ({
			frame: 0,
			composition: {
				id: 'RadialZoom-' + zoom + '-' + index,
				width: 192,
				height: 128,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<AbsoluteFill style={{background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								left,
								top: 20,
								width: 144,
								height: 88,
								background: 'white',
								maskImage:
									'radial-gradient(ellipse at center,black 50%,transparent 50%)',
								translate,
								transform: offset + 'scale(' + zoom + ')',
							}}
						/>
					</AbsoluteFill>
				),
			},
		})),
	);
	await expectNativePixels({columns: 2, cases: reveals});
});
