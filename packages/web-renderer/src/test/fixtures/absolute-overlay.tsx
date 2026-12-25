import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Overlay = () => {
	const frame = useCurrentFrame();
	const className = 'generated-overlay-' + frame;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{`.${className}::${frame === 2 || frame === 5 ? 'after' : 'before'}{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
			<div
				className={className}
				style={{
					position: 'absolute',
					inset: 0,
					display: frame >= 4 ? 'flex' : 'block',
					flexDirection: frame === 5 ? 'column' : 'row',
					opacity: frame === 3 ? 0.4 : 1,
				}}
			>
				<div
					style={{
						width: 180,
						height: 200,
						backgroundColor: 'lime',
						position:
							frame === 1 || frame === 2 || frame === 4 || frame === 5
								? 'relative'
								: 'static',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const generatedOverlay = {
	id: 'generated-overlay',
	component: Overlay,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 6,
} as const;
