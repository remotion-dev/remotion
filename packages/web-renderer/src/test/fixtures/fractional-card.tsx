import {useCurrentFrame} from 'remotion';

export const fractionalCard = (
	mode: 'perspective' | 'orthographic' | 'translated' | 'nested',
) => {
	const Card = () => {
		const offset = [0, 0.375, -0.5, 0.5][useCurrentFrame()];
		return (
			<div style={{position: 'absolute', inset: 0, backgroundColor: '#ed9043'}}>
				<div
					style={{
						position: 'absolute',
						left: 30 + offset,
						top: 36 + offset,
						width: 220,
						height: 88,
						borderRadius: 16,
						backgroundColor: '#172034',
						color: 'white',
						font: 'bold 28px/88px Arial',
						textAlign: 'center',
						translate: mode === 'translated' ? '0.25px 0.5px' : undefined,
						transform:
							mode === 'orthographic' || mode === 'nested'
								? 'rotateX(25deg)'
								: 'perspective(450px) rotateY(25deg)',
					}}
				>
					{mode === 'perspective' ? (
						'Title card'
					) : (
						<div
							style={{
								position: 'absolute',
								left: 30,
								top: 20,
								width: 160,
								height: 48,
								backgroundColor: 'white',
								transform: mode === 'nested' ? 'rotateX(25deg)' : undefined,
							}}
						/>
					)}
				</div>
			</div>
		);
	};

	return {
		id: 'fractional-card-' + mode,
		width: 280,
		height: 160,
		fps: 30,
		durationInFrames: 4,
		component: Card,
	};
};
