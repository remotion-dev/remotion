import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
	const gradient =
		'linear-gradient(90deg, #ff705c 0 36px, #47d4bd 36px 70%, #6682ff 70%)';
	return (
		<AbsoluteFill
			style={{
				padding: 12,
				display: 'grid',
				gridTemplateColumns: '1fr 1fr',
				gap: 12,
				backgroundColor: '#111c34',
			}}
		>
			{(['content-box', 'padding-box', 'border-box', 'text'] as const).map(
				(clip) => (
					<div
						key={clip}
						style={{
							border: '8px solid transparent',
							padding: '12px 16px',
							backgroundImage:
								frame >= 4
									? gradient + ', linear-gradient(transparent, transparent)'
									: gradient,
							backgroundRepeat: [
								'repeat',
								'no-repeat',
								'repeat-x',
								'repeat-y',
								'repeat-x, no-repeat',
								'repeat, no-repeat',
								'no-repeat, repeat',
							][frame],
							backgroundClip: frame === 6 ? clip + ', padding-box' : clip,
							backgroundOrigin:
								frame === 5
									? 'border-box, padding-box'
									: frame === 6
										? 'border-box, border-box'
										: clip === 'padding-box'
											? 'border-box'
											: clip === 'border-box'
												? 'content-box'
												: 'padding-box',
							font: 'bold 36px Arial',
							color: 'transparent',
							display: 'flex',
							alignItems: 'center',
						}}
					>
						{clip === 'text' ? 'HELLO' : null}
					</div>
				),
			)}
		</AbsoluteFill>
	);
};

export const gradientOrigin = {
	id: 'gradient-origin',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 7,
} as const;
