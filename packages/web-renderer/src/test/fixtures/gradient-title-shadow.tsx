import {AbsoluteFill, useCurrentFrame} from 'remotion';

const GradientTitleShadow = () => {
	const frame = useCurrentFrame();
	const separate = frame >= 2;
	const textShadow =
		frame % 2 === 0
			? '28px 10px 0 #0008'
			: '0 0 18px #fff9, 12px 8px 0 #ffc04280';
	const style = {
		position: 'absolute',
		inset: 0,
		font: '900 96px/200px Arial',
		textAlign: 'center',
		color: 'transparent',
	} as const;
	return (
		<AbsoluteFill style={{backgroundColor: '#141429'}}>
			<div
				style={{
					...style,
					backgroundImage: 'linear-gradient(90deg,#e6096b,cyan)',
					backgroundClip: 'text',
					textShadow: separate ? 'none' : textShadow,
				}}
			>
				VISION
			</div>
			{separate ? <div style={{...style, textShadow}}>VISION</div> : null}
		</AbsoluteFill>
	);
};

export const gradientTitleShadow = {
	id: 'gradient-title-shadow',
	component: GradientTitleShadow,
	width: 384,
	height: 200,
	fps: 30,
	durationInFrames: 4,
} as const;
