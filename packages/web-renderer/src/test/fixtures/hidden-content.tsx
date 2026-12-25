import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

const HiddenContent: React.FC = () => {
	const frame = useCurrentFrame();
	if (frame >= 8) {
		const contentVisibility = frame === 8 ? 'visible' : 'hidden';
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<p style={{font: '24px Arial'}}>
					<ruby style={{contentVisibility}}>
						Base<rt>Note</rt>
					</ruby>
					<span
						style={{
							display: 'inline list-item',
							listStyle: 'none',
							contentVisibility,
						}}
					>
						Caption
					</span>
				</p>
			</AbsoluteFill>
		);
	}

	const media: React.CSSProperties = {
		position: 'absolute',
		top: 54,
		width: 80,
		height: 72,
		contentVisibility: frame === 3 ? 'visible' : 'hidden',
		backgroundColor: '#19c9c0',
	};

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
					writingMode: frame === 6 ? 'vertical-rl' : 'horizontal-tb',
					backdropFilter: frame === 7 ? 'blur(2px)' : 'none',
					font: 'bold 26px Arial',
					color: '#162040',
				}}
			>
				{frame >= 5 ? (
					'A title that wraps onto several lines'
				) : (
					<>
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
					</>
				)}
			</div>
			{frame >= 3 ? (
				<>
					<Img
						style={{...media, left: 80}}
						src={
							'data:image/svg+xml,' +
							encodeURIComponent(
								'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="72"><rect width="80" height="72" fill="red"/></svg>',
							)
						}
					/>
					<canvas
						ref={(node) => {
							if (!node) return;
							const ctx = node.getContext('2d')!;
							ctx.fillStyle = 'blue';
							ctx.fillRect(0, 0, 80, 72);
						}}
						width={80}
						height={72}
						style={{...media, left: 160}}
					/>
				</>
			) : null}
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
	durationInFrames: 10,
	component: HiddenContent,
};
