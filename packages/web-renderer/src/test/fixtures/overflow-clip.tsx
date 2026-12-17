import {AbsoluteFill, useCurrentFrame} from 'remotion';

const OverflowClip: React.FC = () => {
	const frame = useCurrentFrame();
	const horizontal = frame === 1 || frame === 7;
	const vertical = frame === 2 || frame === 8;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: frame === 9 || frame === 10 ? 'static' : 'relative',
					marginLeft: 80,
					marginTop: 40,
					width: 120,
					height: 90,
					boxSizing: 'border-box',
					backgroundColor: '#176bdd',
					overflowX: vertical ? 'visible' : 'clip',
					overflowY: horizontal ? 'visible' : 'clip',
					border: frame === 3 || frame === 6 ? '5px solid black' : undefined,
					padding: frame === 5 ? 10 : 0,
					overflowClipMargin:
						frame === 4
							? '8px'
							: frame === 5
								? 'content-box'
								: frame === 6
									? 'border-box'
									: undefined,
					transform: frame === 7 || frame === 8 ? 'rotate(90deg)' : undefined,
				}}
			>
				<div
					style={{
						position:
							frame === 10 ? 'relative' : frame === 11 ? 'fixed' : 'absolute',
						left: -20,
						top: -20,
						width: 160,
						height: 130,
						backgroundColor: '#f39c20',
					}}
				/>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 250,
					top: 135,
					width: 40,
					height: 16,
					backgroundColor: '#176bdd',
				}}
			/>
		</AbsoluteFill>
	);
};

export const overflowClip = {
	component: OverflowClip,
	id: 'overflow-clip',
	width: 320,
	height: 180,
	durationInFrames: 12,
	fps: 30,
} as const;
