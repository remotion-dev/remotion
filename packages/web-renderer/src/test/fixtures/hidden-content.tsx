import {AbsoluteFill, useCurrentFrame} from 'remotion';

const HiddenContent: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#243b5e'}}>
			<div
				style={{
					position: 'absolute',
					inset: '30px 56px',
					backgroundColor: '#19c9c0',
					border: '6px solid white',
					contentVisibility: frame === 0 ? 'visible' : 'hidden',
					transformStyle: frame === 2 ? 'preserve-3d' : 'flat',
					font: 'bold 26px Arial',
					color: '#162040',
				}}
			>
				Title
				<div
					style={{
						position: 'absolute',
						left: 14,
						top: 38,
						width: 168,
						height: 52,
						transform: frame === 2 ? 'translateZ(40px)' : 'none',
						backgroundColor: '#162040',
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 12,
							top: 12,
							width: 96,
							height: 28,
							backgroundColor: '#ffca23',
							visibility: 'visible',
							zIndex: 1,
						}}
					/>
				</div>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 56,
					bottom: 10,
					width: 208,
					height: 8,
				}}
			>
				<span style={{display: 'contents', contentVisibility: 'hidden'}}>
					<span
						style={{
							display: 'block',
							width: 208,
							height: 8,
							backgroundColor: '#ffca23',
						}}
					/>
				</span>
			</div>
		</AbsoluteFill>
	);
};

export const hiddenContent = {
	id: 'hidden-content',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 3,
	component: HiddenContent,
};
