import {AbsoluteFill, useCurrentFrame} from 'remotion';

const LineClamp = () => {
	const frame = useCurrentFrame();
	const title =
		'A practical introduction to motion design for the web and for mobile video editors';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#152344',
				color: 'white',
				justifyContent: 'center',
				alignItems: 'center',
				gap: 12,
			}}
		>
			<style>{'.fixture-clamp {display: -webkit-box}'}</style>
			{(frame >= 4 ? [2] : [1, 2, 3]).map((lines) => (
				<div
					key={lines}
					className={frame === 4 ? 'fixture-clamp' : undefined}
					style={{
						width: 360 + (frame % 4) * 10,
						boxSizing: 'border-box',
						height: frame === 4 ? 300 : undefined,
						backgroundColor: '#3156aa',
						font: 'bold 34px/42px Arial',
						overflow: 'hidden',
						padding: '0 20px',
						display: frame === 4 ? undefined : '-webkit-box',
						WebkitBoxOrient: 'vertical',
						WebkitLineClamp: lines,
					}}
				>
					{frame === 3 && lines === 2 ? (
						<>
							<span style={{isolation: 'isolate', backgroundColor: '#ab4079'}}>
								New
							</span>
							<span style={{marginLeft: -16, backgroundColor: '#167391'}}>
								{title}
							</span>
						</>
					) : lines === 2 ? (
						<span
							style={
								frame === 5
									? {
											boxDecorationBreak: 'clone',
											padding: '0 10px',
											borderRadius: 10,
											...{cornerShape: 'bevel'},
											backgroundColor: '#a93260',
										}
									: undefined
							}
						>
							{title}
						</span>
					) : (
						title
					)}
				</div>
			))}
		</AbsoluteFill>
	);
};

export const lineClamp = {
	component: LineClamp,
	id: 'LineClamp',
	width: 408,
	height: 312,
	fps: 30,
	durationInFrames: 6,
} as const;
