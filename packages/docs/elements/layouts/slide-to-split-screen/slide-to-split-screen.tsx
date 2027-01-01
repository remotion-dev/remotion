import React from 'react';
import {
	Easing,
	Img,
	Interactive,
	interpolate,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';

const DIVIDER_WIDTH = 15;

const SlideToSplitScreenInner: React.FC = () => {
	const frame = useCurrentFrame();
	const {height, width} = useVideoConfig();
	const landscapePanelWidth = width * 0.4;
	const buildingPanelWidth = width - landscapePanelWidth - DIVIDER_WIDTH;
	const buildingShift = (width - buildingPanelWidth) / 2;
	const splitProgress = interpolate(frame, [20, 52, 98, 130], [0, 1, 1, 0], {
		easing: [
			Easing.bezier(0.65, 0, 0.35, 1),
			Easing.linear,
			Easing.bezier(0.65, 0, 0.35, 1),
		],
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	return (
		<>
			<div
				style={{
					height,
					left: 0,
					overflow: 'hidden',
					position: 'absolute',
					top: 0,
					width: interpolate(
						splitProgress,
						[0, 1],
						[width, buildingPanelWidth],
					),
				}}
			>
				<Interactive.Div
					name="Building"
					style={{
						display: 'flex',
						height,
						position: 'absolute',
						translate: `${-buildingShift * splitProgress}px 0px`,
						width,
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
			</div>

			<div
				style={{
					display: 'flex',
					height,
					position: 'absolute',
					right: 0,
					top: 0,
					translate: `${(1 - splitProgress) * (landscapePanelWidth + DIVIDER_WIDTH)}px 0px`,
					width: landscapePanelWidth + DIVIDER_WIDTH,
					willChange: 'transform',
				}}
			>
				<Interactive.Div
					name="Divider"
					style={{
						backgroundColor: '#ffffff',
						flex: `0 0 ${DIVIDER_WIDTH}px`,
						height: '100%',
					}}
				/>
				<Interactive.Div
					name="Landscape"
					style={{
						display: 'flex',
						height,
						position: 'relative',
						width: landscapePanelWidth,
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
			</div>
		</>
	);
};

export const SlideToSplitScreen = Interactive.create({
	Component: SlideToSplitScreenInner,
	layout: 'absolute-fill',
});
