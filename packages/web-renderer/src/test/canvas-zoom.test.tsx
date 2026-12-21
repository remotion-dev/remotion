import {useCurrentFrame} from 'remotion';
import '../symbol-dispose';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';

const Chart = () => {
	const frame = useCurrentFrame();
	const transform = 'scale(' + [1.125, 1.25, 1.5, 2][frame % 4] + ')';
	const direct = frame >= 8;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 56.375 + (frame % 4) * 1.25,
					top: 55.625,
					width: 96,
					height: 64,
					transform: direct ? undefined : transform,
					transformOrigin: frame < 4 ? 'center' : '25% 75%',
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = '#ffcc22';
						for (let x = 0; x < 96; x += 4) ctx.fillRect(x, x % 24, 2, 64);
					}}
					width={96}
					height={64}
					style={{display: 'block', transform: direct ? transform : undefined}}
				/>
			</div>
		</div>
	);
};

const composition = {
	id: 'Chart',
	width: 240,
	height: 180,
	fps: 30,
	durationInFrames: 12,
	component: Chart,
};

test.runIf(server.browser === 'chromium')(
	'aligns the canvas before scaling it or its parent',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: Array.from({length: 12}, (_, frame) => ({composition, frame})),
		});
	},
);

const ClippedChart = () => {
	const index = useCurrentFrame();
	const frame = index % 24;
	const reveal =
		frame < 8 ? null : [0.25, 5 / 64, 1 / 16, 0][Math.floor((frame - 8) / 4)];
	const horizontal = frame % 2 === 0;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div style={{transform: 'scale(4)', transformOrigin: '0 0'}}>
				<div
					style={{
						position: 'absolute',
						left: reveal !== null ? 10 : 10.375 + (frame % 2) * 0.25,
						top: reveal !== null ? 6 : 5.625,
						width:
							reveal !== null && horizontal ? reveal : frame < 4 ? 16 : 15.5,
						height:
							reveal !== null && !horizontal ? reveal : frame < 4 ? 8 : 7.75,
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

test.runIf(server.browser === 'chromium')(
	'aligns scaled canvas clips and ignores hidden canvases and boxless wrappers',
	async () => {
		const clipped = {
			...composition,
			id: 'ClippedChart',
			width: 112,
			height: 64,
			component: ClippedChart,
			durationInFrames: 26,
		};
		const clip = {
			...composition,
			id: 'ClipEligibility',
			width: 40,
			height: 24,
			component: ClipEligibility,
			durationInFrames: 2,
		};
		await expectNativePixels({
			columns: 2,
			cases: [
				...Array.from({length: 26}, (_, frame) => ({
					composition: clipped,
					frame,
				})),
				...[0, 1].map((frame) => ({composition: clip, frame})),
			],
		});
	},
);
