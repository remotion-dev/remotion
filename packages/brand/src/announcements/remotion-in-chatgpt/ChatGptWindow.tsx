import type {ReactNode} from 'react';
import {
	AbsoluteFill,
	Easing,
	Img,
	interpolate,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';

// Native device and screen geometry from the homepage studio-handoff renderer.
const DEVICE_WIDTH = 1390;
const BEZEL = 19;
const RAIL_WIDTH = 45;

export const ChatGptWindow = ({children}: {readonly children: ReactNode}) => {
	const frame = useCurrentFrame();
	const {width, height} = useVideoConfig();
	const screenWidth = DEVICE_WIDTH - 2 * BEZEL;
	const fitScale = (screenWidth - RAIL_WIDTH) / width;
	const closeScale = (height + 4) / (height * fitScale);
	const sideMargin = 24;
	const wideScale = (width - 2 * sideMargin) / DEVICE_WIDTH;
	const pullback = interpolate(frame, [63, 135], [0, 1], {
		easing: Easing.bezier(0.42, 0, 0.58, 1),
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});
	const scale = interpolate(pullback, [0, 1], [closeScale, wideScale]);
	const left = interpolate(
		pullback,
		[0, 1],
		[-(BEZEL + RAIL_WIDTH) * closeScale, sideMargin],
	);
	const top = interpolate(pullback, [0, 1], [-BEZEL * closeScale - 1, 56]);
	// Extend the screen just beyond the shot and keep the Studio's right edge aligned.
	const screenHeight = (height - top) / scale - BEZEL + 2;
	const deviceHeight = screenHeight + 2 * BEZEL;
	const contentScale = screenHeight / height;

	return (
		<AbsoluteFill
			style={{
				overflow: 'hidden',
				background: 'linear-gradient(#fff 80%, #f7f7f7)',
			}}
		>
			<div
				style={{
					position: 'absolute',
					width: DEVICE_WIDTH,
					height: deviceHeight,
					boxSizing: 'border-box',
					background: '#101114',
					border: '1px solid #35373d',
					borderRadius: '30px 30px 0 0',
					transformOrigin: 'top left',
					transform: `translate(${left}px, ${top}px) scale(${scale})`,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: BEZEL - 1,
						borderRadius: `${12 * pullback}px ${12 * pullback}px 0 0`,
						overflow: 'hidden',
						background: '#fff',
					}}
				>
					<Img
						src="https://remotion.media/chatgpt-promo/promo/chatgpt-icon-rail-8b88ea189c48.png"
						alt="ChatGPT navigation"
						style={{
							position: 'absolute',
							top: 12,
							left: 0,
							width: RAIL_WIDTH,
							height: 167,
						}}
					/>
					<div
						style={{
							position: 'absolute',
							inset: `0 0 0 ${RAIL_WIDTH}px`,
							borderTopLeftRadius: 10 * pullback,
							boxShadow: `0 0 0 1px rgba(0, 0, 0, ${0.07 * pullback})`,
							overflow: 'hidden',
						}}
					>
						<div
							style={{
								position: 'absolute',
								right: 0,
								width,
								height,
								transformOrigin: 'top right',
								transform: `scale(${contentScale})`,
							}}
						>
							{children}
						</div>
					</div>
				</div>
			</div>
		</AbsoluteFill>
	);
};
