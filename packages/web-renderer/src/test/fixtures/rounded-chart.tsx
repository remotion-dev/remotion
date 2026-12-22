import {useCurrentFrame} from 'remotion';

// The chart extends beyond the viewport to isolate sampling inside the clip.
// Removing the radius changes even the pixels far from the rounded corners.
const RoundedChart = () => {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				position: 'absolute',
				left: -72,
				top: -48,
				width: 240,
				height: 160,
				overflow: 'hidden',
				borderRadius: 22,
				transform: frame === 0 ? 'rotate(13deg)' : 'rotate(-30deg)',
			}}
		>
			<canvas
				ref={(node) => {
					if (!node) return;
					const context = node.getContext('2d')!;
					context.fillStyle = 'black';
					context.fillRect(0, 0, 480, 320);
					context.fillStyle = frame === 0 ? 'white' : 'red';
					for (let x = frame * 12; x < 480; x += 48)
						context.fillRect(x, 0, 16, 320);
				}}
				width={480}
				height={320}
				style={{width: '100%', height: '100%', display: 'block'}}
			/>
		</div>
	);
};

export const roundedChart = {
	id: 'rounded-chart',
	width: 96,
	height: 64,
	fps: 30,
	durationInFrames: 2,
	component: RoundedChart,
} as const;
