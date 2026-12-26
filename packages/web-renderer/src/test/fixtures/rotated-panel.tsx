import {useMemo} from 'react';
import {Img, useCurrentFrame} from 'remotion';

const transparent =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=';
const RotatedPanel = () => {
	const index = useCurrentFrame();
	// Also exercise both fractional layouts with a whole-pixel CSS translation.
	const frame = index === 14 ? 10 : index === 15 ? 12 : index;
	const natural = frame >= 8;
	const source = useMemo(() => {
		if (!natural) return transparent;
		const canvas = document.createElement('canvas');
		canvas.width = 80;
		canvas.height = 104;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = '#ff8080';
		ctx.fillRect(0, 0, 80, 104);
		return canvas.toDataURL();
	}, [natural]);
	if (frame >= 41)
		return (
			<div style={{position: 'absolute', inset: 0, background: '#112233'}}>
				<div
					style={{
						position: 'absolute',
						left: frame === 46 ? 32 : frame % 2 ? 32.25 : 32.75,
						top: frame === 46 ? 16 : 16.25,
						width: 80,
						height: frame >= 43 && frame < 55 ? 104 : 80,
						overflow: 'hidden',
						transform: frame >= 43 ? 'rotate(90deg)' : 'translateZ(1px)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background:
								frame >= 47
									? 'transparent'
									: 'linear-gradient(90deg,blue 50%,lime 50%)',
							transform: frame >= 43 ? 'translateX(0)' : 'rotate(90deg)',
							filter:
								frame === 43 || frame === 47 || frame >= 49
									? 'drop-shadow(0 0 0 transparent)'
									: 'none',
							maskImage:
								frame === 44 || frame === 48
									? 'linear-gradient(black,black)'
									: 'none',
							opacity: frame === 45 || frame === 46 ? 0.75 : 1,
						}}
					>
						{frame === 51 || frame === 52 ? (
							<Img
								src={source}
								style={{position: 'absolute', inset: 0, width: 80, height: 104}}
							/>
						) : frame >= 47 ? (
							<div
								style={{
									position: 'absolute',
									inset:
										frame >= 57
											? '0.25px -0.25px -0.25px 0.25px'
											: frame >= 49 && frame < 55
												? '0 1px 0 -1px'
												: 0,
									transform:
										frame >= 55
											? 'rotate(-90deg)'
											: frame >= 53
												? 'translateX(1px) rotate(180deg)'
												: frame >= 49
													? 'translateX(1px)'
													: 'none',
									background: 'linear-gradient(90deg,blue 50%,lime 50%)',
								}}
							/>
						) : null}
					</div>
				</div>
			</div>
		);
	const image = frame === 5 || natural;
	const wrapper = frame === 6 || frame === 7;
	const translated = (frame > 0 && frame < 4) || wrapper || natural;
	const fractionalChild = frame === 4;
	// Frame 2 supplies the equivalent integer layout for frame 1.
	const rounded = frame === 2 || frame === 7 || (frame >= 8 && frame % 2 === 1);
	return (
		<div style={{position: 'absolute', inset: 0, background: '#112233'}}>
			<div
				style={{
					position: 'absolute',
					left: translated ? (rounded ? 14 : 14.25) : 0,
					top: translated ? 12 : 0,
					transform:
						index >= 14
							? 'translateX(1px)'
							: translated
								? 'translateX(0.5px)'
								: 'none',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: natural
							? rounded
								? 34
								: 33.25
							: rounded
								? 33
								: fractionalChild || image || wrapper
									? 32.25
									: 32.75,
						top: natural ? (rounded ? 17 : 16.5) : rounded ? 16 : 16.25,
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
					{frame === 40 ? (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								transform: 'translateZ(1px)',
								background: 'linear-gradient(90deg,blue 50%,lime 50%)',
							}}
						/>
					) : frame >= 36 ? (
						<div
							style={{
								position: 'absolute',
								left: 0,
								top: 0,
								width: 80,
								height: 104,
								background: '#ff8080',
								offsetPath: 'path("M 0 0 H 100")',
								offsetAnchor: '0 0',
								offsetDistance: frame >= 38 ? '8.5px' : '0px',
								offsetRotate: '0deg',
							}}
						/>
					) : frame >= 26 ? (
						<div
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								width: 80,
								height: 104,
								background: '#ff8080',
								...(
									[
										{maskImage: 'linear-gradient(black,black)'},
										{filter: 'brightness(0.75)'},
										{isolation: 'isolate'},
										{opacity: 0.5},
										{clipPath: 'inset(2px)'},
									] as const
								)[Math.floor((frame - 26) / 2)],
							}}
						/>
					) : frame >= 24 ? (
						<video
							muted
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								width: 80,
								height: 104,
								background: '#ff8080',
							}}
						/>
					) : frame >= 20 ? (
						<svg
							width={frame >= 22 ? 80 : 79.5}
							height={frame >= 22 ? 103.5 : 104}
							style={{
								position: 'absolute',
								top: 0,
								left: 0,
								background: '#ff8080',
							}}
						/>
					) : frame >= 16 ? (
						<div
							style={{
								position: 'absolute',
								left: frame >= 18 ? 4.25 : 0,
								top: 0,
								width: 40,
								height: 52,
								zoom: 2,
								background: '#ff8080',
							}}
						/>
					) : frame >= 12 ? (
						<canvas
							ref={(node) => {
								if (!node) return;
								const ctx = node.getContext('2d')!;
								ctx.fillStyle = '#ff8080';
								ctx.fillRect(0, 0, 80, 104);
							}}
							width={80}
							height={104}
							style={{position: 'absolute', inset: 0}}
						/>
					) : frame >= 10 ? (
						<svg
							width={80}
							height={104}
							style={{position: 'absolute', inset: 0}}
						>
							<rect width={80} height={104} fill="#ff8080" />
						</svg>
					) : image ? (
						<Img
							src={source}
							style={{
								position: 'absolute',
								inset: 0,
								width: '100%',
								height: '100%',
								background: natural ? undefined : '#ff8080',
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
	durationInFrames: 59,
	fps: 30,
} as const;
