import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	if (frame >= 6) {
		const wrapped = frame === 9 || frame === 11;
		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#162340',
					justifyContent: 'center',
					alignItems: 'center',
				}}
			>
				<div
					style={{
						font: 'bold 48px/60px Arial',
						color: frame === 8 ? 'transparent' : '#22e6ff',
						WebkitTextStroke: '6px white',
						paintOrder: 'stroke fill',
						...(frame === 10 || frame === 12
							? ({
									textDecoration: 'underline 5px solid lime',
									textUnderlineOffset: '-8px',
									textDecorationSkipInk: 'none',
								} as const)
							: {}),
						...(wrapped
							? {
									lineHeight: '24px',
									width: 48,
									fontSize: 32,
									WebkitTextStroke: '12px red',
									textAlign: 'justify' as const,
								}
							: {}),
						textShadow:
							frame === 9 || frame === 12
								? '0 0 transparent'
								: frame === 7
									? '0 0 8px #ff2088, 4px 6px 0 #52144b'
									: '5px 6px 0 #ec205b',
					}}
				>
					{wrapped ? '你好' : 'Video'}
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 20,
					top: 16,
					font: 'bold 36px/48px Arial',
					color: frame % 3 === 1 ? 'rgba(0,0,0,0.5)' : 'transparent',
					WebkitTextStroke: frame % 3 === 2 ? '2px blue' : undefined,
					textShadow: frame < 3 ? '0 40px red' : '0 4px 8px #0008',
				}}
			>
				Video
			</div>
		</AbsoluteFill>
	);
};

export const captionShadow = {
	component: Caption,
	id: 'caption-shadow',
	width: 160,
	height: 120,
	durationInFrames: 13,
	fps: 30,
} as const;
