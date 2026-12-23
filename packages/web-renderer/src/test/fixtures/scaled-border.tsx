import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame} from 'remotion';

const source = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 304;
	canvas.height = 272;
	const ctx = canvas.getContext('2d')!;
	ctx.fillStyle = '#863ce8';
	ctx.fillRect(0, 0, 304, 272);
	ctx.fillStyle = 'teal';
	ctx.fillRect(160, 0, 144, 272);
	return canvas.toDataURL();
};

const Panel = () => {
	const index = useCurrentFrame();
	const uniformCanvas = index === 17 || index === 18;
	const nested = index === 15 || index === 16 || index === 39 || index === 40;
	// Frames 43 and 44 keep the panel zoomed and change only the child's
	// CSS size and zoom. Both children occupy the same padding box.
	const cancelZoom = index === 43 || index === 44;
	const motion = index >= 21 && index <= 24;
	const scaledMask = index === 19 || index === 20;
	// From frame 19 onward pair the same surface at integer and fractional origins.
	const frame =
		index >= 19
			? index % 2 === 1
				? 10
				: 11
			: ([8, 11, 11, 12, 13][index - 14] ?? index);
	const integerOrigin =
		!cancelZoom && !nested && (frame === 10 || frame === 12);
	const phase = frame >= 3 ? 0 : frame;
	const image = useMemo(source, []);
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<AbsoluteFill
				style={{translate: frame === 6 ? '0.4px 0.4px' : undefined}}
			>
				<AbsoluteFill style={{opacity: frame === 6 ? 0.5 : 1}}>
					<div
						style={{
							position: 'absolute',
							left: integerOrigin
								? 26
								: (phase === 1 ? 22.375 : 26.375) + phase * 1.25,
							top: integerOrigin ? 25 : phase === 1 ? 20.625 : 24.625,
							width: phase === 1 ? 80 : 160,
							height: phase === 1 ? 72 : frame === 8 || frame === 9 ? 160 : 144,
							boxSizing: 'border-box',
							border: '4px solid white',
							overflow: 'hidden',
							...(cancelZoom
								? {
										zoom: 2,
										left: 13.1875,
										top: 12.3125,
										width: 80,
										height: 72,
										borderWidth: 2,
									}
								: {}),
							transform:
								frame >= 12 && !uniformCanvas
									? 'scale(1.25, 1.5)'
									: 'scale(' + [1.25, 1.5, 0.75][phase] + ')',
						}}
					>
						{index >= 45 ? (
							<div
								style={{
									position: 'absolute',
									top: 9.125,
									left: 9.125,
									width: 52,
									height: 44,
									border: '2px solid white',
									zoom: 2,
									transform: index < 47 ? 'scale(1.1)' : 'none',
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 0,
										top: 0,
										width: '100%',
										height: '100%',
										zoom: index % 2 === 1 ? 1 : 0.5,
										backgroundImage: 'radial-gradient(#863ce8, teal)',
									}}
								/>
							</div>
						) : cancelZoom ? (
							<div
								style={{
									position: 'absolute',
									top: 0,
									left: 0,
									width: index === 43 ? 76 : 152,
									height: index === 43 ? 68 : 136,
									zoom: index === 43 ? 1 : 0.5,
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : index >= 35 && !nested ? (
							<div
								ref={(node) => {
									if (!node?.parentElement) return;
									node.parentElement.scrollTop = 0.5;
									// On a 2x display this cancels half a CSS pixel. At 1x Chromium rounds to one.
									node.style.top =
										(index === 37 || index === 38
											? -8
											: node.parentElement.scrollTop) + 'px';
								}}
								style={{
									position: 'absolute',
									left: 0,
									width: 152,
									height: 140,
									overflow: index >= 41 ? 'hidden' : undefined,
									transform: index >= 41 ? 'scale(1.1)' : undefined,
									transformOrigin: '0 0',
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : index === 33 || index === 34 ? (
							<video
								muted
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									width: 152,
									height: 136,
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : index >= 29 && index <= 32 ? (
							<div
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									width: 152,
									height: 136,
									transform:
										index >= 31
											? 'perspective(400px) rotateY(25deg)'
											: 'translateZ(1px)',
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : index === 27 || index === 28 ? (
							<svg
								width={152.5}
								height={136.5}
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : index === 25 || index === 26 ? (
							<div
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									width: 76,
									height: 68,
									zoom: 2,
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : nested ? (
							<div
								style={{
									position: 'absolute',
									left: index === 15 || index === 39 ? 16 : 16.375,
									top: index === 15 || index === 39 ? 17 : 16.625,
									width: 88,
									height: 80,
									overflow: index >= 39 ? 'visible' : 'hidden',
									border: '4px solid white',
									transform: 'scale(1.25)',
								}}
							>
								<AbsoluteFill
									style={{
										backgroundImage: 'radial-gradient(#863ce8, teal)',
										maskImage: 'linear-gradient(black, black)',
									}}
								/>
							</div>
						) : frame >= 12 ? (
							<canvas
								width={152}
								height={136}
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									backgroundImage: 'radial-gradient(#863ce8, teal)',
								}}
							/>
						) : frame >= 10 ? (
							<AbsoluteFill
								style={{
									backgroundImage: 'radial-gradient(#863ce8, teal)',
									maskImage: motion
										? undefined
										: 'linear-gradient(black,black)',
									offsetPath: motion ? 'path("M 0 0 L 16 0")' : undefined,
									offsetAnchor: motion ? '0 0' : undefined,
									offsetRotate: motion ? '0deg' : undefined,
									offsetDistance: index >= 23 ? '25%' : undefined,
									overflow: scaledMask ? 'hidden' : undefined,
									transform: scaledMask ? 'scale(1.25)' : undefined,
									transformOrigin: scaledMask ? '0 0' : undefined,
								}}
							/>
						) : frame === 4 || frame === 6 || frame === 7 ? (
							<Img
								src={image}
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									width: frame === 7 ? 160 : 152,
									height: 136,
								}}
							/>
						) : frame === 3 || frame === 5 || frame >= 8 ? (
							<div
								style={{
									position: 'absolute',
									left: 0,
									top: 0,
									overflow: index === 14 ? 'hidden' : undefined,
									width: frame >= 5 ? 152 : 152.5,
									height: frame >= 8 ? 152 : frame === 5 ? 136 : 136.5,
									transform:
										frame === 8
											? 'rotate(90deg)'
											: frame === 5
												? 'scaleX(-1)'
												: undefined,
									backgroundImage:
										frame === 9
											? 'linear-gradient(180deg, #863ce8 80px, teal 80px)'
											: 'linear-gradient(90deg, #863ce8 80px, teal 80px)',
								}}
							/>
						) : (
							<AbsoluteFill style={{backgroundColor: '#863ce8'}} />
						)}
					</div>
				</AbsoluteFill>
			</AbsoluteFill>
		</AbsoluteFill>
	);
};

export const scaledBorder = {
	id: 'scaled-border',
	width: 320,
	height: 240,
	fps: 30,
	durationInFrames: 49,
	component: Panel,
} as const;
