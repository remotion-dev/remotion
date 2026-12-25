import {AbsoluteFill, useCurrentFrame} from 'remotion';

const bars = [50, 70, 49, 98, 80];
const Chart = () => {
	const frame = useCurrentFrame();
	const control = frame >= 8;
	const step = frame % 8;
	return (
		<AbsoluteFill style={{background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 18,
					width: 216,
					height: 140,
					display: 'flex',
					alignItems: 'flex-end',
					justifyContent: 'space-around',
					transform: 'perspective(400px) rotateY(' + (step * 6 - 22) + 'deg)',
				}}
			>
				{bars.map((value, i) => {
					const height = value * (0.7 + step * 0.08);
					return (
						<div
							key={value}
							style={{
								...(control
									? {
											position: 'absolute',
											bottom: 0,
											left: Math.round(((i + 0.5) * 216) / bars.length - 11.5),
										}
									: {}),
								width: 23,
								height: control ? 140 - Math.round(140 - height) : height,
								borderRadius: '8px 8px 0 0',
								background: '#49dbaa',
							}}
						/>
					);
				})}
			</div>
		</AbsoluteFill>
	);
};

export const tiltedBars = {
	id: 'TiltedBars',
	width: 264,
	height: 180,
	durationInFrames: 16,
	fps: 30,
	component: Chart,
} as const;
