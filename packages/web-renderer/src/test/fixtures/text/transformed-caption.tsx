import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#345672',
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					transform: frame === 2 ? 'rotate(4deg)' : 'none',
					padding: frame >= 2 ? 8.25 : 0,
					translate: frame === 3 ? '0.25px 0' : 'none',
				}}
			>
				<div
					style={{
						position: 'relative',
						color: 'white',
						font: 'bold 48px/55px Arial',
						transform: [
							'scale(1.25)',
							'rotate(-5deg)',
							'translateX(0.5px)',
							'rotate(-5deg)',
						][frame],
						width: frame === 0 ? 377.5 : undefined,
						paddingLeft: frame === 0 ? 3 : 0,
						textAlign: 'center',
					}}
				>
					{frame === 1 ? 'Remotion' : 'New York City'}
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const transformedCaption = {
	component: Caption,
	id: 'transformed-caption',
	width: 500,
	height: 180,
	fps: 30,
	durationInFrames: 4,
} as const;
