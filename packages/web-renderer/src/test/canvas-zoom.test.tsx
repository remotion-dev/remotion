import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {calculateObjectFit} from '../drawing/calculate-object-fit';
import {
	drawRoundedCanvas,
	releaseCrop,
	type ImageCropBuffer,
} from '../drawing/draw-cropped-image';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectNativePixels, expectExactPixels} from './expect-native-pixels';
import {captionedCanvas} from './fixtures/captioned-canvas';
import {rotatedBitmap} from './fixtures/rotated-bitmap';
import {compareNativePixels} from './native-reference';

const Chart = () => {
	const frame = useCurrentFrame();
	const transform = 'scale(' + [1.125, 1.25, 1.5, 2][frame % 4] + ')';
	const fractional = frame >= 12;
	const direct = frame >= 8 && frame < 16;
	const origin = fractional ? '0 0' : undefined;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: (fractional ? 8.375 : 40.375) + (frame % 4) * 1.25,
					top: fractional ? 8.625 : 27.625,
					width: fractional ? 63.5 : 64,
					height: fractional ? 31.75 : 32,
					overflow: frame >= 16 ? 'hidden' : 'visible',
					transform: direct ? undefined : transform,
					transformOrigin: origin ?? (frame < 4 ? 'center' : '25% 75%'),
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#ffcc22';
						for (let x = 0; x < 64; x += 4) ctx.fillRect(x, x % 24, 2, 32);
					}}
					width={64}
					height={32}
					style={{
						display: 'block',
						width: fractional ? '100%' : undefined,
						height: fractional ? '100%' : undefined,
						transformOrigin: origin,
						transform: direct ? transform : undefined,
					}}
				/>
			</div>
		</div>
	);
};

const composition = {
	id: 'Chart',
	width: 160,
	// The tallest chart ends at y=76, including the zoom.
	height: 80,
	fps: 30,
	durationInFrames: 20,
	component: Chart,
};

test.runIf(server.browser === 'chromium')(
	'aligns the canvas before scaling it or its parent',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: Array.from({length: composition.durationInFrames}, (_, frame) => ({
				composition,
				frame,
			})),
		});
	},
);

const TransformedChart = () => {
	const frame = useCurrentFrame();
	const rotation = [
		'rotate(-9deg)',
		'rotate(7deg) scale(1.25)',
		'rotate(12deg) scaleX(-1)',
		'rotate(165deg)',
		'rotate(90deg)',
		'rotate(-90deg) scale(1.5)',
	][frame - 4];
	const direct = frame === 4;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 32.375,
					top: 16.125,
					width: 48,
					height: 32,
					transform: direct
						? undefined
						: (rotation ?? (frame % 2 === 0 ? 'scale(1.5)' : 'scale(2)')),
					maskImage:
						rotation && frame < 8
							? undefined
							: frame < 2 || frame === 8
								? 'linear-gradient(90deg, transparent 50%, black 50%)'
								: 'linear-gradient(180deg, transparent 25%, black 25% 75%, transparent 75%)',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#ffcc22';
						// Leave a margin on rotated charts to isolate layout alignment
						// from sampling at the canvas boundary.
						const inset = rotation ? 4 : 0;
						for (let x = inset; x < 48 - inset; x += 4)
							ctx.fillRect(x, inset + (x % 12), 2, 32 - 2 * inset - (x % 12));
					}}
					width={48}
					height={32}
					style={{display: 'block', transform: direct ? rotation : undefined}}
				/>
			</div>
		</div>
	);
};

const FittedChart = ({identity}: {readonly identity: boolean | null}) => {
	const index = useCurrentFrame();
	const frame = index % 5;
	const fractional = identity || (index >= 5 && index < 10);
	// Even whole layout sizes can project to fractional device edges.
	const zoom = index >= 10 ? [1.09, 1.18, 1.27, 0.89, 1.18][frame] : null;
	const transform = identity
		? 'scale(1)'
		: 'scale(' + (zoom ?? [1.125, 1.25, 1.5, 2, 2][frame]) + ')';
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: identity ? 2.375 : 32.375,
					top: identity ? 2.625 : 16.625,
					width: fractional ? 47.5 : 48,
					height: fractional ? 31.75 : 32,
					overflow: index === 2 || index === 14 ? 'hidden' : 'visible',
					transform: frame === 0 && zoom === null ? undefined : transform,
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#26387c';
						ctx.fillRect(0, 0, 64, 32);
						// Isolate edge coverage from interpolation inside the bitmap.
						if (index === 10 || index === 13) return;

						ctx.fillStyle = '#fb5';
						for (let x = 0; x < 64; x += 4) ctx.fillRect(x, x % 12, 2, 32);
					}}
					width={index === 14 ? 48 : 64}
					height={32}
					style={{
						display: 'block',
						width: '100%',
						height: '100%',
						objectFit: frame === 4 && zoom === null ? 'contain' : 'cover',
						objectPosition: frame === 3 ? '25% 50%' : '50% 50%',
						transform: frame === 0 && zoom === null ? transform : undefined,
					}}
				/>
			</div>
		</div>
	);
};

const PaintedZoom = ({background}: {readonly background: string | null}) => (
	<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
		{(
			[
				{scale: 1.25, top: 2, left: 2, overflow: 'visible'},
				{scale: 1.5, top: 18, left: 2, overflow: 'visible'},
				{scale: 1.1, top: 12, left: 2, overflow: 'visible'},
				{scale: 1.2, top: 12, left: 24, overflow: 'visible'},
				{scale: 1.1, top: 31, left: 2, overflow: 'hidden'},
				{scale: 1.2, top: 31, left: 24, overflow: 'clip'},
			] as const
		).map(({scale, top, left, overflow}, i) => (
			<div
				key={scale + '-' + overflow}
				style={{
					position: 'absolute',
					left,
					top,
					overflow,
					width: i < 2 ? 32 : 16,
					height: i < 2 ? 8 : 4,
					background: background ?? (i < 2 ? '#122242' : '#152344'),
					transformOrigin: '0 0',
					transform: 'scale(' + scale + ')',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#26387c';
						ctx.fillRect(0, 0, 128, 32);
						ctx.fillStyle = '#fb5';
						if (i < 2) {
							for (let x = 0; x < 128; x += 13) ctx.fillRect(x, 0, 4, 32);
						} else {
							// Different colors on opposite edges expose any texture wrapping.
							ctx.fillRect(0, 0, 80, 32);
						}
					}}
					width={128}
					height={32}
					style={{
						display: 'block',
						width: '100%',
						height: '100%',
						objectFit: 'cover',
					}}
				/>
			</div>
		))}
	</div>
);

test.runIf(server.browser === 'chromium')(
	'keeps fitted canvases aligned at scale(1) and over painted zoom layers',
	async () => {
		const initial = {
			...composition,
			id: 'InitialZoom',
			width: 52,
			height: 36,
			durationInFrames: 2,
			component: () => <FittedChart identity />,
		};
		const cropped = {
			...composition,
			id: 'CroppedCanvasZoom',
			width: 26,
			height: 10,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
					<div
						style={{
							position: 'absolute',
							left: 2,
							top: 2,
							width: 16,
							height: 4,
							background: '#152344',
							overflow: 'hidden',
							transform: 'scale(1.2)',
							transformOrigin: '0 0',
						}}
					>
						<canvas
							ref={(node) => {
								if (!node) return;
								const ctx = node.getContext('2d')!;
								ctx.fillStyle = '#ffcc22';
								ctx.fillRect(0, 0, 256, 32);
							}}
							width={256}
							height={32}
							style={{
								display: 'block',
								width: '100%',
								height: '100%',
								objectFit: 'cover',
							}}
						/>
					</div>
				</div>
			),
		};
		await expectNativePixels({
			columns: 2,
			cases: [
				...[0, 1].map((frame) => ({composition: initial, frame})),
				{
					composition: {
						...initial,
						id: 'PaintedZoom',
						component: () => <PaintedZoom background={null} />,
					},
					frame: 0,
				},
				{composition: cropped, frame: 0},
			],
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'ignores the RGB channels of fully transparent zoom backgrounds',
	async () => {
		const render = async (background: string) =>
			(
				await renderStillOnWeb({
					composition: {
						...composition,
						width: 52,
						height: 36,
						component: () => <PaintedZoom background={background} />,
					},
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await render('transparent');
		const actual = await render('rgba(255,0,0,0)');
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);

const ClippedChart = () => {
	const index = useCurrentFrame();
	const frame = index < 26 ? index % 24 : [0, 4, 8, 20][index - 26];
	const reveal =
		frame < 8 ? null : [0.25, 5 / 64, 1 / 16, 0][Math.floor((frame - 8) / 4)];
	const horizontal = frame % 2 === 0;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					opacity: index === 26 || index === 29 ? 0.5 : 1,
					transform: 'scale(4)',
					transformOrigin: '0 0',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: reveal !== null ? 10 : 10.375 + (frame % 2) * 0.25,
						top: reveal !== null ? 6 : 5.625,
						width:
							reveal !== null && horizontal ? reveal : frame < 4 ? 16 : 15.5,
						height:
							reveal !== null && !horizontal ? reveal : frame < 4 ? 8 : 7.75,
						opacity: index === 27 || index === 28 ? 0.5 : 1,
						overflow: frame % 4 < 2 ? 'hidden' : 'clip',
					}}
				>
					<canvas
						ref={(canvas) => {
							if (!canvas) return;
							const ctx = canvas.getContext('2d')!;
							ctx.fillStyle = '#fff';
							ctx.fillRect(0, 0, 16, 8);
							ctx.fillStyle = '#fc2';
							ctx.fillRect(1, 1, 14, 6);
						}}
						width={16}
						height={8}
						style={{
							display: 'block',
							imageRendering: 'pixelated',
							objectPosition:
								index === 24 ? '0% 0%' : index === 25 ? '100% 100%' : undefined,
						}}
					/>
				</div>
			</div>
		</div>
	);
};

const ClipEligibility = () => {
	const boxless = useCurrentFrame() === 1;
	return (
		<div style={{position: 'absolute', inset: 0, background: 'blue'}}>
			<div style={{transform: 'scale(4)', transformOrigin: '0 0'}}>
				<svg width={1} height={1} style={{position: 'absolute'}} />
				<div
					style={{
						position: 'absolute',
						left: 2.25,
						top: 1,
						width: 6,
						height: 4,
						display: boxless ? 'contents' : 'block',
						overflow: 'hidden',
						background: 'red',
					}}
				>
					{!boxless && (
						<div style={{position: 'absolute', inset: 0, background: 'blue'}} />
					)}
					<canvas
						ref={(node) => {
							if (node) node.getContext('2d')!.fillRect(0, 0, 6, 4);
						}}
						width={6}
						height={4}
						style={{
							display: boxless ? 'block' : 'none',
							imageRendering: 'pixelated',
						}}
					/>
				</div>
			</div>
		</div>
	);
};

// Independent edge rounding would shrink the painted wrapper by one CSS pixel.
const PaintedClip = () => {
	const vertical = useCurrentFrame() === 1;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 17.625,
					top: 8.625,
					width: vertical ? 40 : 39.5,
					height: vertical ? 19.5 : 20,
					background: 'red',
					overflow: 'hidden',
					transform: 'scale(2)',
					transformOrigin: '0 0',
				}}
			>
				<canvas
					width={40}
					height={20}
					style={{display: 'block', width: '100%', height: '100%'}}
				/>
			</div>
		</div>
	);
};

const FadingChart = () => {
	const frame = useCurrentFrame();
	const chart = (
		<canvas
			ref={(node) => {
				if (!node) return;
				const ctx = node.getContext('2d')!;
				ctx.fillStyle = 'white';
				for (let x = 0; x < 40; x += 4) ctx.fillRect(x, x % 12, 2, 20);
			}}
			width={40}
			height={20}
			style={{
				display: 'block',
				imageRendering: 'pixelated',
				width: frame >= 8 ? 39.75 : undefined,
				height: frame >= 8 ? 19.75 : undefined,
			}}
		/>
	);
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 24.375 + (frame % 4) * 1.25,
					top: 16.625,
					width: 40,
					height: 20,
					backgroundColor: frame % 2 ? 'red' : 'transparent',
					opacity: [0.25, 0.5, 0.75, 0.875][frame % 4],
					transform: 'scale(2)',
				}}
			>
				{frame % 8 < 4 ? chart : <div>{chart}</div>}
			</div>
		</div>
	);
};

test.runIf(server.browser === 'chromium')(
	'aligns scaled canvas clips and fades through opacity layers',
	async () => {
		const clipped = {
			...composition,
			id: 'ClippedChart',
			width: 112,
			height: 64,
			component: ClippedChart,
			durationInFrames: 30,
		};
		const transformed = {
			...clipped,
			id: 'TransformedChart',
			component: TransformedChart,
			durationInFrames: 10,
		};
		const fitted = {
			...clipped,
			id: 'FittedChart',
			component: () => <FittedChart identity={null} />,
			durationInFrames: 15,
		};
		const clip = {
			...composition,
			id: 'ClipEligibility',
			width: 40,
			height: 24,
			component: ClipEligibility,
			durationInFrames: 2,
		};
		const painted = {
			...clipped,
			id: 'PaintedClip',
			width: 100,
			height: 56,
			component: PaintedClip,
			durationInFrames: 2,
		};
		const fading = {
			...composition,
			id: 'FadingChart',
			width: 96,
			height: 56,
			durationInFrames: 16,
			component: FadingChart,
		};
		// Keep the smaller fade and clip cases on their own grid.
		await expectNativePixels({
			columns: 5,
			cases: [
				...Array.from({length: fading.durationInFrames}, (_, frame) => ({
					composition: fading,
					frame,
				})),
				...[0, 1].map((frame) => ({composition: clip, frame})),
				...[0, 1].map((frame) => ({composition: painted, frame})),
			],
		});
		await expectNativePixels({
			columns: 5,
			cases: [
				...Array.from({length: 30}, (_, frame) => ({
					composition: clipped,
					frame,
				})),
				...Array.from({length: fitted.durationInFrames}, (_, frame) => ({
					composition: fitted,
					frame,
				})),
				...Array.from({length: transformed.durationInFrames}, (_, frame) => ({
					composition: transformed,
					frame,
				})),
			],
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'samples a zoomed canvas with a caption on frames 2 and 4',
	async () => {
		await expectNativePixels({
			columns: 1,
			cases: [2, 4].map((frame) => ({
				composition: {...captionedCanvas, width: 200, height: 100},
				frame,
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps canvas edges unchanged for hidden siblings',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: captionedCanvas,
					frame,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		await expectExactPixels(captionedCanvas, await render(8), await render(9));
		await expectExactPixels(
			captionedCanvas,
			await render(10),
			await render(11),
		);
		for (const first of [
			66, 68, 70, 72, 74, 76, 78, 80, 84, 118, 120, 122, 124,
		]) {
			await expectExactPixels(
				captionedCanvas,
				await render(first),
				await render(first + 1),
			);
		}

		for (const frame of [82, 83])
			await expectExactPixels(
				captionedCanvas,
				await render(78),
				await render(frame),
			);
		const offstage = await render(38);
		await expectExactPixels(
			captionedCanvas,
			await render(64),
			await render(65),
		);
		await expectExactPixels(captionedCanvas, offstage, await render(63));
		await expectExactPixels(captionedCanvas, offstage, await render(62));
		await expectExactPixels(captionedCanvas, offstage, await render(59));
		for (const frame of [60, 61])
			await expectExactPixels(
				captionedCanvas,
				await render(8),
				await render(frame),
			);
		await expectExactPixels(captionedCanvas, offstage, await render(56));
		await expectExactPixels(
			captionedCanvas,
			await render(57),
			await render(58),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(52),
			await render(53),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(54),
			await render(55),
		);
		await expectExactPixels(captionedCanvas, offstage, await render(49));
		await expectExactPixels(
			captionedCanvas,
			await render(50),
			await render(51),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(46),
			await render(47),
		);
		await expectExactPixels(captionedCanvas, offstage, await render(48));
		await expectExactPixels(captionedCanvas, offstage, await render(39));
		await expectExactPixels(
			captionedCanvas,
			await render(43),
			await render(42),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(40),
			await render(41),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(44),
			await render(45),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(84),
			await render(89),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(92),
			await render(93),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(85),
			await render(94),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(82),
			await render(95),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(92),
			await render(96),
		);
		// An explicit visibility declaration inside a hidden use can restore paint.
		await expectExactPixels(
			captionedCanvas,
			await render(92),
			await render(110),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(82),
			await render(111),
		);
		// An opaque square entirely inside an opaque shadow adds no new ink.
		await expectExactPixels(
			captionedCanvas,
			await render(98),
			await render(99),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(82),
			await render(97),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(98),
			await render(100),
		);
		// A covered glyph cannot change the sampler when the filter shadow is already visible.
		await expectExactPixels(
			captionedCanvas,
			await render(103),
			await render(104),
		);
		const fill = await render(12);
		await expectExactPixels(captionedCanvas, fill, await render(109));
		await expectExactPixels(captionedCanvas, fill, await render(105));
		await expectExactPixels(captionedCanvas, fill, await render(102));
		await expectExactPixels(captionedCanvas, fill, await render(101));
		for (const frame of [
			13, 14, 15, 16, 17, 19, 20, 21, 22, 23, 24, 28, 29, 30, 31, 34, 35, 90,
			91,
		])
			await expectExactPixels(captionedCanvas, fill, await render(frame));
		await expectExactPixels(
			captionedCanvas,
			await render(32),
			await render(33),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(36),
			await render(37),
		);
		await expectExactPixels(
			captionedCanvas,
			await render(87),
			await render(88),
		);
		// Both versions paint the same pixels beyond the sibling box.
		for (const frame of [114, 116]) {
			await expectExactPixels(
				captionedCanvas,
				await render(frame),
				await render(frame + 1),
			);
		}

		const empty = await render(25);
		for (const frame of [26, 27, 86, 106, 108, 107, 112, 113])
			await expectExactPixels(captionedCanvas, empty, await render(frame));
		const tint = await render(5);
		for (const frame of [6, 7, 18])
			await expectExactPixels(captionedCanvas, tint, await render(frame));
	},
);

const ZoomBar = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					width: 48,
					height: 32,
					left: 16,
					top: 7,
					transform: 'scale(1.25)',
					overflow: 'hidden',
				}}
			>
				<canvas
					ref={(el) => {
						if (!el) return;
						const ctx = el.getContext('2d')!;
						ctx.fillStyle = '#ffc150';
						ctx.fillRect(0, 0, 48, 32);
						ctx.fillStyle = '#00aaaa';
						ctx.fillRect(11, 5, 25, 15);
					}}
					width={48}
					height={32}
					style={{display: 'block', objectFit: 'cover'}}
				/>
				{frame === 4 ? (
					<section style={{position: 'absolute', inset: 0}} />
				) : frame === 7 ? (
					<div
						style={{
							position: 'absolute',
							left: 72,
							bottom: 8,
							width: 32,
							height: 8,
							boxShadow: '-64px 0 #101014',
						}}
					/>
				) : frame >= 5 ? (
					<div
						style={{
							position: 'absolute',
							left: 8,
							top: 8,
							width: 0,
							height: 0,
							border: '8px solid #101014',
							overflow: frame === 5 ? 'visible' : 'hidden',
						}}
					/>
				) : frame === 1 ? null : (
					<div
						style={{
							position: 'absolute',
							left: frame === 3 ? 60 : 8,
							bottom: 8,
							width: 32,
							height: frame === 2 ? 0 : 8,
							backgroundColor: '#101014',
						}}
					/>
				)}
			</div>
		</div>
	);
};

test.runIf(server.browser === 'chromium')(
	'samples a zoomed canvas beneath an opaque bar',
	async () => {
		const zoomBar = {
			id: 'ZoomBar',
			width: 80,
			height: 46,
			durationInFrames: 8,
			fps: 30,
			component: ZoomBar,
		};
		await expectNativePixels({composition: zoomBar, frame: 0, scale: 1});
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: zoomBar,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const plain = await render(1);
		await expectExactPixels(zoomBar, await render(0), await render(7));
		await expectExactPixels(zoomBar, await render(5), await render(6));
		for (const frame of [2, 3, 4])
			await expectExactPixels(zoomBar, plain, await render(frame));
	},
);

test.runIf(server.browser === 'chromium')(
	'samples a rotated bitmap with and without a painted overlay',
	async () => {
		for (const frame of [2, 1, 0])
			await expectNativePixels({composition: rotatedBitmap, frame, scale: 1});
	},
);

test.runIf(server.browser === 'chromium')(
	'samples rotated cover and contain like the equivalent pre-cropped bitmap',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: rotatedBitmap,
					frame,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		for (const [frame, control] of [
			[3, 5],
			[4, 6],
			[7, 5],
		]) {
			const expected = await render(control);
			const actual = await render(frame);
			expect(
				(await compareNativePixels(expected, actual)).mismatchedPixels,
			).toBe(0);
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the last column and row of a fractional rounded viewport at 4x',
	() => {
		const viewport = document.createElement('div');
		viewport.style.cssText =
			'position:absolute;width:80.25px;height:80.25px;overflow:hidden;border-radius:8px';
		const wrapper = document.createElement('div');
		wrapper.style.cssText =
			'position:absolute;left:0;top:0;width:100px;height:100px';
		const canvas = document.createElement('canvas');
		canvas.width = 200;
		canvas.height = 200;
		canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
		canvas.getContext('2d')!.fillRect(0, 0, 200, 200);
		wrapper.append(canvas);
		viewport.append(wrapper);
		document.body.append(viewport);
		const buffers: ImageCropBuffer = new Map();
		try {
			const ctx = new OffscreenCanvas(500, 500).getContext('2d')!;
			ctx.scale(4, 4);
			ctx.rotate(0.15);
			const fit = calculateObjectFit({
				objectFit: 'fill',
				visibleOverflow: null,
				quantizePosition: null,
				objectPosition: '50% 50%',
				snapOrigin: null,
				contentOffset: null,
				zoom: 1,
				containerSize: {width: 100, height: 100, left: 0, top: 0},
				intrinsicSize: {width: 200, height: 200},
			});
			const draw = () =>
				drawRoundedCanvas({
					ctx,
					canvas,
					fit,
					style: getComputedStyle(canvas),
					buffers,
				});
			expect(draw()).toBe(true);
			const layer = buffers.get(canvas)!.current;
			expect(layer.getImageData(320, 160, 1, 1).data[3]).toBe(255);
			expect(layer.getImageData(160, 320, 1, 1).data[3]).toBe(255);
			// A fractional destination must put the right and bottom edges at
			// 80.25px. Rounding the offset instead loses the final device pixel.
			ctx.resetTransform();
			ctx.clearRect(0, 0, 500, 500);
			ctx.scale(4, 4);
			ctx.rotate(0.00001);
			wrapper.style.left = '-10.25px';
			wrapper.style.top = '-10.25px';
			fit.destX = -10.25;
			fit.bitmap.x = -10.25;
			fit.destY = -10.25;
			fit.bitmap.y = -10.25;
			expect(draw()).toBe(true);
			expect(ctx.getImageData(320, 160, 1, 1).data[3]).toBe(255);
			expect(ctx.getImageData(160, 320, 1, 1).data[3]).toBe(255);
			wrapper.style.left = '0px';
			wrapper.style.top = '0px';
			// A local half-turn preserves the bounding box but reverses the crop.
			canvas.style.transform = 'rotate(180deg)';
			expect(draw()).toBe(false);
		} finally {
			releaseCrop(buffers, canvas);
			viewport.remove();
		}
	},
);
