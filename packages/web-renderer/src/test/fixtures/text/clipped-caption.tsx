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
