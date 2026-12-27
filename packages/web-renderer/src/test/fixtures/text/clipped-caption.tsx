import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#15243d',
				alignItems: 'center',
				justifyContent: 'center',
			}}
		>
			<div
				style={{
					font: 'bold 48px/63px Arial',
					width: 287.5,
					textAlign: 'center',
					background: [
						'linear-gradient(red, yellow)',
						'linear-gradient(to right, cyan, white)',
						'orange',
					][frame],
					backgroundClip: 'text',
					color: 'transparent',
				}}
			>
				Remotion
			</div>
			<div
				style={{
					position: 'absolute',
					top: 40,
					left: 298,
					width: 20,
					height: 90,
					font: 'bold 16px/20px Arial',
					writingMode:
						frame === 0
							? 'vertical-rl'
							: frame === 1
								? 'sideways-lr'
								: 'vertical-lr',
					transform: frame === 1 ? 'rotate(5deg)' : undefined,
					background:
						frame === 2 ? 'orange' : 'linear-gradient(cyan 50%, white 50%)',
					backgroundClip: 'text',
					color: 'transparent',
				}}
			>
				Chapter 1
			</div>
			{[false, true].map((transformed) => (
				<div
					key={String(transformed)}
					style={{
						position: 'absolute',
						left: 24,
						opacity: frame === 0 && transformed ? 0.8 : 1,
						top: transformed ? (frame !== 2 ? 134 : 120) : 6,
						transform: transformed
							? frame !== 2
								? 'rotate(8deg)'
								: 'scale(.75)'
							: undefined,
						width: 272,
						font: 'bold 20px/24px Arial',
						textAlign: 'center',
						background:
							// A hard stop keeps this check independent of gradient rounding.
							frame !== 2
								? 'linear-gradient(to right, cyan 50%, white 50%)'
								: 'orange',
						backgroundClip: 'text',
						color: 'transparent',
						overflow: 'hidden',
						...(frame !== 2
							? ({whiteSpace: 'nowrap', textOverflow: 'ellipsis'} as const)
							: ({
									display: '-webkit-box',
									WebkitLineClamp: 2,
									WebkitBoxOrient: 'vertical',
								} as const)),
					}}
				>
					{frame === 0 && !transformed ? (
						<>
							<span>Golden </span>
							<em>Titles</em> Here And More Content for editors
						</>
					) : (
						'A practical introduction to motion design for mobile video editors'
					)}
				</div>
			))}
		</AbsoluteFill>
	);
};

export const clippedCaption = {
	component: Caption,
	id: 'clipped-caption',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 3,
} as const;
