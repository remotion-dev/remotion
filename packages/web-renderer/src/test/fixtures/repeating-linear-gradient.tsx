import {useCurrentFrame} from 'remotion';

const RepeatingLinearGradient = () => {
	const frame = useCurrentFrame();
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
	durationInFrames: 2,
};
