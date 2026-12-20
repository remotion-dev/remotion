import {AbsoluteFill, useCurrentFrame} from 'remotion';

const RoundedFills = () => {
	const frame = useCurrentFrame();
	if (frame >= 4) {
		return (
			<AbsoluteFill style={{backgroundColor: '#223344'}}>
				{[
					'bevel',
					'notch',
					'scoop',
					'squircle',
					'superellipse(2.5)',
					'round',
				].map((cornerShape, i) => (
					<div
						key={cornerShape}
						style={{
							position: 'absolute',
							left: 8 + (i % 3) * 70,
							top: 8 + Math.floor(i / 3) * 82,
							width: 64,
							height: 72,
							backgroundColor: frame === 4 ? '#ff8b56' : '#ff8b5688',
							borderRadius: frame === 4 ? '20px 8px 20px 0' : '0 0 16px 16px',
							...{cornerShape: frame === 6 ? 'bevel' : cornerShape},
						}}
					/>
				))}
			</AbsoluteFill>
		);
	}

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
	durationInFrames: 8,
	component: RoundedFills,
} as const;
