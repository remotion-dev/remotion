import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	const plain = frame === 4;
	return (
		<AbsoluteFill style={{backgroundColor: 'black', color: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: plain ? 16.75 : 16,
					top: plain ? 17.25 : 17,
					width: 448,
					height: 182,
					opacity: plain ? 1 : 0.5,
					transform: plain ? undefined : `scale(${1 + frame * 0.09})`,
					display: 'flex',
					alignItems: 'center',
					justifyContent: 'center',
				}}
			>
				<div
					style={{
						width: 315,
						font: 'bold 36px/42px Arial',
						overflowWrap: 'anywhere',
					}}
				>
					Watch the next episode tonight
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const scaledWrappedCaption = {
	id: 'scaled-wrapped-caption',
	width: 480,
	height: 220,
	fps: 30,
	durationInFrames: 5,
	component: Caption,
} as const;
