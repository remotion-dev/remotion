import {AbsoluteFill} from 'remotion';

export const ClipMath = () => (
	<AbsoluteFill style={{backgroundColor: 'white'}}>
		{/* Math expressions can contain spaces and commas within one coordinate. */}
		{[
			'inset(calc(25% - 5px))',
			'inset(4px calc(50% - 20px))',
			'inset(calc(50% - 8px) 0 calc(50% - 8px))',
			'inset(calc(100% - 12px) 25% 0 0)',
			'inset(0 0 0 calc(100% - 40px))',
			'inset(min(25%, 12px) max(10px, 25%))',
			'inset(clamp(4px, 25%, 28px))',
			'inset(calc(25% + 2px) calc(25% + 1px) 0 0)',
			'polygon(0 0, calc(100% - 16px) 0, calc(100% - 16px) 100%, 0 100%)',
			'polygon(0 calc(50% - 6px), 100% calc(50% - 6px), 100% calc(50% + 6px), 0 calc(50% + 6px))',
			'polygon(0 0, min(75%, 60px) 0, min(75%, 60px) 100%, 0 100%)',
			'polygon(evenodd, 10px 10px, calc(100% - 10px) 10px, calc(100% - 10px) calc(100% - 10px), 10px calc(100% - 10px))',
		].map((clipPath, index) => (
			<div
				key={clipPath}
				style={{
					position: 'absolute',
					left: (index % 6) * 80 + 4,
					top: 4 + Math.floor(index / 6) * 44,
					width: 72,
					height: 36,
					backgroundColor: '#0055ee',
					clipPath,
				}}
			/>
		))}
	</AbsoluteFill>
);

export const insetClipAxes = {
	id: 'inset-clip-axes',
	width: 480,
	height: 448,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{[
				'inset(25%)',
				'inset(25% 25%)',
				'inset(10px 20px 30px)',
				'inset(100%)',
				'inset(0 60%)',
				'inset(50px 0 40px 0)',
				'inset(10%)',
				'inset(75% 0)',
				'inset(0 75% 0 30%)',
			].map((clipPath, index) => (
				<div
					key={clipPath}
					style={{
						position: 'absolute',
						left: (index % 3) * 160 + 16,
						top: Math.floor(index / 3) * 120 + 20,
						width: 128,
						height: 80,
						clipPath,
						backgroundColor: 'blue',
					}}
				>
					{index >= 7 ? (
						<AbsoluteFill style={{backgroundColor: 'red'}} />
					) : null}
				</div>
			))}
			<div style={{position: 'absolute', top: 360, width: 480, height: 88}}>
				<ClipMath />
			</div>
		</AbsoluteFill>
	),
} as const;
