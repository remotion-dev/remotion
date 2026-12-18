import {AbsoluteFill, useCurrentFrame} from 'remotion';

const columnWidth = 132;
const rowHeight = 52;

// A half CSS pixel at zoom 2 scrolls the content by one layout pixel.
// Use the inverse zoom on the captions to keep their font size constant.
const ScrolledCaptions = () => (
	<AbsoluteFill style={{backgroundColor: 'white'}}>
		{[1.25, 2].map((zoom, row) => (
			<div
				key={zoom}
				ref={(element) => {
					if (element) element.scrollTop = 0.5;
				}}
				style={{
					position: 'relative',
					zoom,
					width: (columnWidth * 4) / zoom,
					height: (rowHeight * 2) / zoom,
					overflow: 'hidden',
				}}
			>
				<div style={{zoom: 1 / zoom, height: 300}}>
					{Array.from({length: 8}, (_, i) => (
						<div
							key={i}
							style={{
								position: 'absolute',
								left: (i % 4) * columnWidth,
								top: Math.floor(i / 4) * rowHeight + (i % 4) * 0.25,
								transform: row ? 'translate(0px)' : undefined,
								opacity: i < 4 ? 1 : 0.5,
								font: 'bold 20px Arial',
								lineHeight: `${rowHeight}px`,
								color: 'red',
							}}
						>
							HELLO
						</div>
					))}
				</div>
			</div>
		))}
	</AbsoluteFill>
);

const Component = () => {
	const frame = useCurrentFrame();
	if (frame === 19) return <ScrolledCaptions />;

	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				filter: frame === 7 || frame === 9 ? 'brightness(1)' : undefined,
			}}
		>
			<AbsoluteFill
				style={{
					translate:
						frame === 12 || frame === 15 || frame === 16
							? '0 0.4px'
							: frame === 13
								? '0 -0.4px'
								: undefined,
				}}
			>
				{Array.from({length: 16}, (_, i) => (
					<div
						key={i}
						style={{
							position: 'absolute',
							left: (i % 4) * columnWidth + (frame === 6 ? 0.75 : 0),
							top:
								Math.floor(i / 4) * rowHeight +
								(i % 4) / 4 +
								(frame >= 12 && frame < 20 ? 0.125 : 0),
							width: columnWidth,
							height: rowHeight,
							opacity:
								frame === 14 || frame === 15 || frame === 17 ? 0.5 : undefined,
							display: 'flex',
							alignItems: 'center',
							font: 'bold ' + [16, 22, 31, 36][Math.floor(i / 4)] + 'px Arial',
							translate:
								frame === 10
									? '0 0.25px'
									: frame === 11
										? '0 -0.25px'
										: undefined,
							...(frame === 18
								? {
										offsetPath: 'path("M 0 10 L 100 10")',
										offsetAnchor: 'left top',
										offsetRotate: '0deg',
									}
								: {}),
							transform: [
								undefined,
								undefined,
								'translateY(0.25px)',
								'translateX(0.25px)',
								'translate(0.5px,-0.25px)',
								'translate(0px)',
								'translateX(1.25px)',
								undefined,
								'translateY(0.33px)',
								'translateY(0.25px)',
								'translateY(0.25px)',
								'translateY(-0.25px)',
								undefined,
								undefined,
								'translate(0px)',
								undefined,
								undefined,
								'translate(0px)',
								undefined,
								undefined,
								'translateY(0.25px)',
								'translateY(0.25px)',
								'translateY(0.25px)',
							][frame],
							...(frame > 0 && frame !== 15 && frame !== 17
								? {
										backgroundImage:
											frame === 1 || frame >= 5
												? 'linear-gradient(90deg,red,red)'
												: frame === 3
													? 'linear-gradient(90deg,red 48px,blue 48px)'
													: 'linear-gradient(180deg,red 26px,blue 26px)',
										backgroundClip: 'text',
										color:
											frame === 5 || frame === 7 || frame >= 9
												? 'blue'
												: 'transparent',
									}
								: {color: 'red'}),
						}}
					>
						{frame >= 21 ? (
							<span
								style={{
									display: 'inline-block',
									transform:
										frame === 21 ? 'translateY(0.33px)' : 'translate(5%, -1px)',
								}}
							>
								HELLO
							</span>
						) : frame === 20 ? (
							<span style={{display: 'inline-block', translate: '0 0.25px'}}>
								HELLO
							</span>
						) : frame === 16 ? (
							<span
								style={{
									offsetPath: 'path("M 0 30 L 100 30")',
									offsetAnchor: 'left center',
									offsetRotate: '0deg',
								}}
							>
								HELLO
							</span>
						) : (
							'HELLO'
						)}
					</div>
				))}
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

export const scaledBaseline = {
	width: columnWidth * 4,
	height: rowHeight * 4,
	id: 'scaled-baseline',
	fps: 30,
	durationInFrames: 23,
	component: Component,
} as const;
