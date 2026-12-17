import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
	const gradient =
		'radial-gradient(circle at 25% 50%, #ff705c 0 30px, #47d4bd 30px 60px, #6682ff 60px)';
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
							backgroundImage: gradient,
							backgroundRepeat: ['repeat', 'no-repeat', 'repeat-x', 'repeat-y'][
								frame
							],
							backgroundClip: clip,
							backgroundOrigin:
								clip === 'padding-box'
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

export const radialOrigin = {
	id: 'radial-origin',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 4,
} as const;
