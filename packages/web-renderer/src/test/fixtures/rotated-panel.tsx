import {useCurrentFrame} from 'remotion';

const RotatedPanel = () => {
	const frame = useCurrentFrame();
	const translated = frame > 0 && frame < 4;
	const fractionalChild = frame === 4;
	// Frame 2 supplies the equivalent integer layout for frame 1.
	const rounded = frame === 2;
	return (
		<div style={{position: 'absolute', inset: 0, background: '#112233'}}>
			<div
				style={{
					position: 'absolute',
					left: translated ? (rounded ? 14 : 14.25) : 0,
					top: translated ? 12 : 0,
					transform: translated ? 'translateX(0.5px)' : 'none',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: fractionalChild ? 32.25 : rounded ? 33 : 32.75,
						top: rounded ? 16 : 16.25,
						width: 80,
						height: 104,
						boxSizing: 'border-box',
						background: '#1144cc',
						border: frame >= 3 ? 'none' : '4px solid white',
						transform:
							translated || fractionalChild ? 'rotate(90deg)' : 'rotate(-6deg)',
						overflow: 'hidden',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: fractionalChild ? 0 : 8,
							width: fractionalChild ? 79.5 : undefined,
							background: '#ff8080',
						}}
					/>
				</div>
			</div>
		</div>
	);
};

export const rotatedPanel = {
	id: 'rotated-panel',
	component: RotatedPanel,
	width: 160,
	height: 160,
	durationInFrames: 5,
	fps: 30,
} as const;
