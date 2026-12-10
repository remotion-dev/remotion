import React from 'react';
import {Easing, Img, Interactive, interpolate, useCurrentFrame} from 'remotion';

const PictureInPictureTransitionInner: React.FC = () => {
	const frame = useCurrentFrame();

	return (
		<>
			<Interactive.Div
				name="Landscape"
				style={{
					display: 'flex',
					inset: 0,
					position: 'absolute',
				}}
			>
				<Img
					alt=""
					name="Landscape background"
					src="https://remotion.media/transitions/pink-landscape-e8c0d42d20bf.jpg"
					style={{
						height: '100%',
						objectFit: 'cover',
						position: 'absolute',
						width: '100%',
					}}
				/>
			</Interactive.Div>

			<Interactive.Div
				cropBottom={interpolate(frame, [15, 50], [0, 0.06], {
					easing: [
						Easing.spring({
							damping: 200,
							mass: 1,
							stiffness: 100,
							allowTail: true,
							durationRestThreshold: 0.02,
							overshootClamping: false,
						}),
					],
					extrapolateLeft: 'clamp',
					extrapolateRight: 'clamp',
				})}
				cropLeft={interpolate(frame, [15, 50], [0, 0.302], {
					easing: [
						Easing.spring({
							damping: 200,
							mass: 1,
							stiffness: 100,
							allowTail: true,
							durationRestThreshold: 0.02,
							overshootClamping: false,
						}),
					],
					extrapolateLeft: 'clamp',
					extrapolateRight: 'clamp',
				})}
				cropRight={interpolate(frame, [15, 50], [0, 0.302], {
					easing: [
						Easing.spring({
							damping: 200,
							mass: 1,
							stiffness: 100,
							allowTail: true,
							durationRestThreshold: 0.02,
							overshootClamping: false,
						}),
					],
					extrapolateLeft: 'clamp',
					extrapolateRight: 'clamp',
				})}
				cropTop={interpolate(frame, [15, 50], [0, 0.06], {
					easing: [
						Easing.spring({
							damping: 200,
							mass: 1,
							stiffness: 100,
							allowTail: true,
							durationRestThreshold: 0.02,
							overshootClamping: false,
						}),
					],
					extrapolateLeft: 'clamp',
					extrapolateRight: 'clamp',
				})}
				name="Building"
				style={{
					borderRadius: interpolate(frame, [15, 50], [0, 48], {
						easing: [
							Easing.spring({
								damping: 200,
								mass: 1,
								stiffness: 100,
								allowTail: true,
								durationRestThreshold: 0.02,
								overshootClamping: false,
							}),
						],
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					}),
					display: 'flex',
					height: '100%',
					overflow: 'hidden',
					position: 'absolute',
					scale: interpolate(frame, [15, 50], [1, 0.38], {
						easing: [
							Easing.spring({
								damping: 200,
								mass: 1,
								stiffness: 100,
								allowTail: true,
								durationRestThreshold: 0.02,
								overshootClamping: false,
							}),
						],
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					}),
					transformOrigin: 'top left',
					translate: interpolate(frame, [15, 50], ['0px 0px', '1363px 23px'], {
						easing: [
							Easing.spring({
								damping: 200,
								mass: 1,
								stiffness: 100,
								allowTail: true,
								durationRestThreshold: 0.02,
								overshootClamping: false,
							}),
						],
						extrapolateLeft: 'clamp',
						extrapolateRight: 'clamp',
					}),
					width: '100%',
					willChange: 'transform',
				}}
			>
				<Img
					alt=""
					name="Building background"
					src="https://remotion.media/transitions/blue-building-e770c8714b1c.jpg"
					style={{
						height: '100%',
						objectFit: 'cover',
						position: 'absolute',
						width: '100%',
					}}
				/>
			</Interactive.Div>
		</>
	);
};

export const PictureInPictureTransition = Interactive.create({
	Component: PictureInPictureTransitionInner,
	layout: 'absolute-fill',
});
