import {useCurrentFrame} from 'remotion';

const RepeatingLinearGradient = () => {
	const frame = useCurrentFrame();
	if (frame === 3) {
		return (
			<div style={{position: 'absolute', inset: 0, backgroundColor: 'black'}}>
				{[2, 1.25].map((zoom, i) => (
					<div
						key={zoom}
						style={{
							position: 'absolute',
							left: i === 0 ? 40 : 96,
							top: 56,
							zoom: i === 0 ? 1 : zoom,
						}}
					>
						<div
							style={{
								position: 'absolute',
								zoom: i === 0 ? zoom : 1,
								left: -20,
								top: -12,
								width: 40,
								height: 24,
								transform: 'rotate(90deg)',
								backgroundImage:
									'repeating-linear-gradient(90deg,red 0 4px,blue 4px 8px)',
							}}
						/>
					</div>
				))}
			</div>
		);
	}

	if (frame === 2) {
		return (
			<div style={{position: 'absolute', inset: 0, backgroundColor: 'black'}}>
				{[
					'repeating-radial-gradient(circle, #f05 0 8px, #48e 8px 16px)',
					'repeating-conic-gradient(#f05 0deg 15deg, #48e 15deg 30deg)',
					'repeating-linear-gradient(90deg, red 0 5px, yellow 5px 10px)',
					'repeating-linear-gradient(45deg, cyan 2px 6px, blue 6px 13px)',
				].map((backgroundImage, i) => (
					<div
						key={backgroundImage}
						style={{
							position: 'absolute',
							left: 8 + (i % 2) * 80,
							top: 8 + Math.floor(i / 2) * 56,
							width: 64,
							height: 40,
							transform: 'rotate(8deg)',
							backgroundImage,
						}}
					/>
				))}
			</div>
		);
	}

	const gradients = [
		'90deg, red 0 5px, yellow 5px 10px',
		'0deg, cyan 2px 6px, blue 6px 13px',
		'90deg, magenta 0% 20%, transparent 20% 25%',
		'180deg, white 0 1px, transparent 1px 2px',
	];
	return (
		<div style={{position: 'absolute', inset: 0, backgroundColor: 'black'}}>
			{gradients.map((gradient, i) => (
				<div
					key={gradient}
					style={{
						position: 'absolute',
						width: 80,
						height: 48,
						left: (i % 2) * 80 - 4,
						transform: 'translateX(4px)',
						backgroundClip: frame ? 'border-box' : 'content-box',
						top: 8 + Math.floor(i / 2) * 48,
						backgroundImage:
							'repeating-linear-gradient(' +
							(frame ? gradient.replace(/^\d+deg/, '45deg') : gradient) +
							')',
					}}
				/>
			))}
		</div>
	);
};

export const repeatingLinearGradient = {
	id: 'RepeatingLinearGradient',
	component: RepeatingLinearGradient,
	width: 160,
	height: 112,
	fps: 30,
	durationInFrames: 4,
};
