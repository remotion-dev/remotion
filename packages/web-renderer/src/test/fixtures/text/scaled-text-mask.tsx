import {useCurrentFrame} from 'remotion';

const Caption = () => {
	const frame = useCurrentFrame();
	return (
		<div style={{position: 'absolute', inset: 0, font: '96px/120px Arial'}}>
			<div
				style={{
					position: 'relative',
					width: 160,
					transform: 'scale(' + [0.8, 1.1, 1.2, 1.375][frame] + ')',
					transformOrigin: '0 0',
					backgroundImage: 'linear-gradient(90deg,red,blue)',
					backgroundClip: 'text',
					color: 'transparent',
				}}
			>
				Ab
			</div>
		</div>
	);
};

export const scaledTextMask = {
	id: 'scaled-text-mask',
	width: 360,
	height: 260,
	durationInFrames: 4,
	fps: 30,
	component: Caption,
} as const;
