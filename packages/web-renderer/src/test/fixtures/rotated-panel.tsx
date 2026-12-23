import {Img, useCurrentFrame} from 'remotion';

const transparent =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';
const RotatedPanel = () => {
	const frame = useCurrentFrame();
	const image = frame === 5;
	const wrapper = frame === 6 || frame === 7;
	const translated = (frame > 0 && frame < 4) || wrapper;
	const fractionalChild = frame === 4;
	// Frame 2 supplies the equivalent integer layout for frame 1.
	const rounded = frame === 2 || frame === 7;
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
						left: rounded
							? 33
							: fractionalChild || image || wrapper
								? 32.25
								: 32.75,
						top: rounded ? 16 : 16.25,
						width: 80,
						height: 104,
						boxSizing: 'border-box',
						background: '#1144cc',
						border: frame >= 3 ? 'none' : '4px solid white',
						transform:
							translated || fractionalChild || image
								? 'rotate(90deg)'
								: 'rotate(-6deg)',
						transformOrigin: wrapper ? '0 0' : undefined,
						overflow: 'hidden',
					}}
				>
					{image ? (
						<Img
							src={transparent}
							style={{
								position: 'absolute',
								inset: 0,
								width: '100%',
								height: '100%',
								background: '#ff8080',
							}}
						/>
					) : (
						<div
							style={{
								position: 'absolute',
								inset: fractionalChild ? 0 : 8,
								width: fractionalChild ? 79.5 : undefined,
								background: '#ff8080',
							}}
						/>
					)}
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
	durationInFrames: 8,
	fps: 30,
} as const;
