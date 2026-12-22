import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'black', color: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 96,
					top: 87,
					width: 448,
					height: 182,
					opacity: 0.5,
					transform: `scale(${1 + frame * 0.09})`,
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
	width: 640,
	height: 360,
	fps: 30,
	durationInFrames: 4,
	component: Caption,
} as const;
