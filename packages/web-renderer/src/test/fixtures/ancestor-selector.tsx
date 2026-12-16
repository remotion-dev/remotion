import {AbsoluteFill, useCurrentFrame} from 'remotion';

const AncestorSelector = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{`
				.card-shell[style] .card-label { width: 48px; background: #b51a31; }
				.card-shell .card-label { width: 120px; height: 64px; background: #169564; }
			`}</style>
			<div
				className="card-shell"
				style={frame === 2 ? {transform: 'translateX(8px)'} : undefined}
			>
				<div
					className="card-label"
					style={{position: 'absolute', top: 40, left: 16 + frame * 2}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const ancestorSelector = {
	id: 'ancestor-selector',
	width: 200,
	height: 144,
	fps: 30,
	durationInFrames: 3,
	component: AncestorSelector,
} as const;
