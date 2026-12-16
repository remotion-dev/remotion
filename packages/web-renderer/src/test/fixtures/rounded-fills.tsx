import {AbsoluteFill, useCurrentFrame} from 'remotion';

const RoundedFills = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: frame === 0 ? 'white' : '#1454dd'}}>
			{['#141727', '#196ccd', '#ffb046'].map((backgroundColor, row) =>
				[6, 12, 24].map((borderRadius, col) => (
					<div
						key={backgroundColor + borderRadius}
						style={{
							position: 'absolute',
							left: 8 + col * 76,
							top: 8 + row * 56,
							width: col === 2 ? 48 : 68,
							height: 48,
							backgroundColor,
							borderRadius,
						}}
					/>
				)),
			)}
		</AbsoluteFill>
	);
};

export const roundedFills = {
	id: 'rounded-fills',
	width: 220,
	height: 176,
	fps: 30,
	durationInFrames: 2,
	component: RoundedFills,
} as const;
