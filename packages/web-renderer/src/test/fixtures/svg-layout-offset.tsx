import {AbsoluteFill, useCurrentFrame} from 'remotion';

const SvgLayoutOffset = () => {
	const frame = useCurrentFrame();
	const offset = [0.125, 0.375, 0.5, 0.75][frame];
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			{['direct', 'parent', 'nested', 'scale(2)', 'rotate(90deg)'].map(
				(placement, i) => {
					const direct = placement === 'direct';
					const nested = placement === 'nested';
					return (
						<div
							key={placement}
							style={{
								position: 'absolute',
								left: 18 + i * 56 + (direct ? 0 : offset),
								top: 16 + (direct ? 0 : 1 - offset),
								width: 18,
								height: 20,
								transform: i >= 3 ? placement : 'none',
							}}
						>
							<svg
								width={16}
								height={16}
								viewBox="0 0 16 16"
								style={{
									position: 'absolute',
									display: 'block',
									left: 1 + (direct ? offset : nested ? 0.375 : 0),
									top: 2 + (direct ? 1 - offset : nested ? 0.375 : 0),
								}}
							>
								<path
									d="M2 0H14V2H2Z M0 4H3V16H0Z M5 5H15V9H5Z M5 11H13V14H5Z"
									fill="#ffa500"
								/>
							</svg>
						</div>
					);
				},
			)}
		</AbsoluteFill>
	);
};

export const svgLayoutOffset = {
	component: SvgLayoutOffset,
	id: 'svg-layout-offset',
	width: 280,
	height: 52,
	fps: 30,
	durationInFrames: 4,
} as const;
