import {useCurrentFrame} from 'remotion';
import '../symbol-dispose';
import {test} from 'vitest';
import {server} from 'vitest/browser';
import {expectNativePixels} from './expect-native-pixels';
import {coverZoom} from './fixtures/cover-zoom';
import {roundedChart} from './fixtures/rounded-chart';

const Bars = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, background: '#14213a'}}>
			<canvas
				ref={(canvas) => {
					if (!canvas) return;
					const context = canvas.getContext('2d')!;
					context.fillStyle = '#ffcf42';
					for (let x = 0; x < 156; x += 4) {
						const height = 20 + ((x * 7) % 71);
						context.fillRect(x, 92 - height, 2, height);
					}
				}}
				width={156}
				height={92}
				style={{
					position: 'absolute',
					left: 20.25 + (frame % 4) * 1.5,
					objectPosition: [
						'0.75px 0px',
						'-0.5px 0.75px',
						'calc(50% + 0.75px) 50%',
						'0% 100%',
					][frame - 4],
					top: 20.75,
					width: 156,
					height: 92,
				}}
			/>
		</div>
	);
};

const composition = {
	id: 'Bars',
	// Trim only the empty margin beyond the bars.
	width: 190,
	height: 116,
	fps: 30,
	durationInFrames: 8,
	component: Bars,
};

test.runIf(server.browser === 'chromium')(
	'aligns fractional canvas fills and rotated charts inside rounded clips',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [
				...[0, 1, 4, 5, 6, 7].map((frame) => ({composition, frame})),
				...[0, 1, 2, 3].map((frame) => ({composition: roundedChart, frame})),
			],
		});
	},
);

test.runIf(server.browser !== 'chromium')(
	'aligns fractional canvas fills at the start of a zoom',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: (server.browser === 'firefox' ? [2, 3] : [2]).map((frame) => ({
				composition: roundedChart,
				frame,
			})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps both edges of a cover crop during zoom',
	async () => {
		await expectNativePixels({composition: coverZoom, frame: 0, scale: 1});
	},
);
