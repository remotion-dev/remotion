import {AbsoluteFill, useCurrentFrame} from 'remotion';

const AncestorSelector = () => {
	const frame = useCurrentFrame();
	if (frame >= 3) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`
					.measured-card { width: 130px; height: 90px; background: #242424; }
					.measured-card.at-rest {transform: translateY(0px)}
					.measured-card[style] { width: 48px; background: #b51a31; }
					.measured-label { width: 120px; height: 64px; background: #169564; }
					.measured-label[style*="scale:"],
					.measured-label[style*="rotate:"],
					.measured-label[style*="translate:"],
					.measured-label[style*="transition"],
					.measured-label[style*="mask-image"] { width: 48px; background: #b51a31; }
				`}</style>
				<div
					key="measured"
					className={frame === 5 ? 'measured-card at-rest' : 'measured-card'}
				>
					<div
						className="measured-label"
						style={frame === 4 ? {transform: 'translateX(3px)'} : undefined}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{`
				.card-shell[style] .card-label { width: 48px; background: #b51a31; }
				.card-shell[style*="transition"] .card-label { width: 120px; background: #456af5; }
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
	durationInFrames: 6,
	component: AncestorSelector,
} as const;
