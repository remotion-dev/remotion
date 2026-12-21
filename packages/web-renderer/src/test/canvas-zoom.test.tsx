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
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div style={{transform: 'scale(4)', transformOrigin: '0 0'}}>
				<div
					style={{
						position: 'absolute',
						left: 10.375 + (frame % 2) * 0.25,
						top: 5.625,
						width: frame < 4 ? 36 : 35.5,
						height: frame < 4 ? 20 : 19.75,
						overflow: frame % 4 < 2 ? 'hidden' : 'clip',
					}}
				>
					<canvas
						ref={(canvas) => {
							if (!canvas) return;
							const ctx = canvas.getContext('2d')!;
							ctx.fillStyle = '#fff';
							ctx.fillRect(0, 0, 36, 20);
							ctx.fillStyle = '#fc2';
							ctx.fillRect(1, 1, 34, 18);
						}}
						width={36}
						height={20}
						style={{display: 'block', imageRendering: 'pixelated'}}
					/>
				</div>
			</div>
		</div>
	);
};

test.runIf(server.browser === 'chromium')(
	'aligns scaled canvas edges with the wrapper clip',
	async () => {
		const clipped = {
			...composition,
			id: 'ClippedChart',
			width: 192,
			height: 108,
			component: ClippedChart,
			durationInFrames: 8,
		};
		await expectNativePixels({
			columns: 2,
			cases: Array.from({length: 8}, (_, frame) => ({
				composition: clipped,
				frame,
			})),
		});
	},
);
