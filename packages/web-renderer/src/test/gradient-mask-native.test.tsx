import {AbsoluteFill} from 'remotion';
import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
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

test('matches native gradient masks', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const entries = Object.entries(cases);
	const cellWidth = 140;
	const cellHeight = 100;
	const columns = 4;
	const fixture = {
		component: () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{entries.map(([name, style], index) => (
					<div
						key={name}
						style={{
							position: 'absolute',
							left: (index % columns) * cellWidth,
							top: Math.floor(index / columns) * cellHeight,
							width: cellWidth,
							height: cellHeight,
							display: 'flex',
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
					</div>
				))}
			</AbsoluteFill>
		),
		id: 'gradient-mask-matrix',
		width: columns * cellWidth,
		height: Math.ceil(entries.length / columns) * cellHeight,
		fps: 30,
		durationInFrames: 1,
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
