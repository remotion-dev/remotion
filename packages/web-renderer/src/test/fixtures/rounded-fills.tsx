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
							transform: frame === 3 ? 'translateX(4px)' : undefined,
							color: 'white',
							font: '14px Arial',
						}}
					>
						{frame === 2 ? (
							'Hi'
						) : frame === 3 ? (
							<div
								style={{
									width: 16,
									height: 16,
									margin: 16,
									backgroundColor: 'white',
								}}
							/>
						) : null}
					</div>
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
	durationInFrames: 4,
	component: RoundedFills,
} as const;
