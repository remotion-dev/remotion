import {AbsoluteFill, useCurrentFrame} from 'remotion';

const LineClamp = () => {
	const frame = useCurrentFrame();
	const title =
		'A practical introduction to motion design for the web and for mobile video editors';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#152344',
				color: 'white',
				justifyContent: 'center',
				alignItems: 'center',
				gap: 12,
			}}
		>
			{[1, 2, 3].map((lines) => (
				<div
					key={lines}
					style={{
						width: 360 + frame * 10,
						boxSizing: 'border-box',
						backgroundColor: '#3156aa',
						font: 'bold 34px/42px Arial',
						overflow: 'hidden',
						padding: '0 20px',
						display: '-webkit-box',
						WebkitBoxOrient: 'vertical',
						WebkitLineClamp: lines,
					}}
				>
					{lines === 2 ? <span>{title}</span> : title}
				</div>
			))}
		</AbsoluteFill>
	);
};

export const lineClamp = {
	component: LineClamp,
	id: 'LineClamp',
	width: 480,
	height: 324,
	fps: 30,
	durationInFrames: 4,
} as const;
