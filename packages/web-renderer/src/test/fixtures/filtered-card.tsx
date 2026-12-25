import {AbsoluteFill, useCurrentFrame} from 'remotion';

const FilteredCard = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{background: '#152344', color: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 20 + frame * 2.375,
					top: 30,
					width: 208,
					height: 108,
					borderRadius: 26,
					background: '#136ac5',
					filter: 'drop-shadow(4px 6px red)',
					font: 'bold 26px/108px Arial',
					textAlign: 'center',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 70,
						top: 20,
						width: 68,
						height: 5,
						background: '#ff7654',
					}}
				/>
				New season
			</div>
		</AbsoluteFill>
	);
};

export const filteredCard = {
	id: 'FilteredCard',
	component: FilteredCard,
	width: 264,
	height: 180,
	durationInFrames: 8,
	fps: 30,
} as const;
