import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	if (frame === 7) {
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
						position: 'relative',
						left: 0.25,
						color: 'white',
						font: 'bold 48px/55px Arial',
						textAlign: 'center',
						width: 420,
						transform: 'rotate(-5deg)',
						WebkitTextStroke: '6px #abcdef',
					}}
				>
					MIX V 2026
				</div>
			</AbsoluteFill>
		);
	}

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
					padding: frame === 2 || frame === 3 ? 8.25 : 0,
					translate: frame === 3 ? '0.25px 0' : 'none',
				}}
			>
				<div
					style={{
						position: 'relative',
						color: 'white',
						font: 'bold 48px/55px Arial',
						left: frame === 4 ? 0.25 : 0,
						textRendering: frame === 6 ? 'geometricPrecision' : 'auto',
						scale: frame === 4 ? '2' : 'none',
						transform: [
							'scale(1.25)',
							'rotate(-5deg)',
							'translateX(0.5px)',
							'rotate(-5deg)',
							'scale(0.5)',
							'none',
							'none',
						][frame],
						width: frame === 0 ? 377.5 : undefined,
						paddingLeft: frame === 0 ? 3 : 0,
						textAlign: 'center',
					}}
				>
					{frame === 5 ? (
						<span style={{paddingLeft: 14.25}}>New York City</span>
					) : frame === 1 || frame === 4 ? (
						'Remotion'
					) : (
						'New York City'
					)}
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
	durationInFrames: 8,
} as const;
