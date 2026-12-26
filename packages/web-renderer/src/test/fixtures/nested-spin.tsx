import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Panel = () => {
	const frame = useCurrentFrame();
	// A neutral grandchild forces the middle filter to capture its foreground.
	if (frame >= 18) {
		const offset = frame === 18 ? 10.25 : 10.75;
		return (
			<div style={{position: 'absolute', inset: 0, background: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: offset,
						top: offset,
						width: 40,
						height: 40,
						transform: 'rotate(90deg)',
						background: 'red',
						backdropFilter: 'brightness(1)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: 5,
							backdropFilter: 'brightness(0.5)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: 5,
								backdropFilter: 'brightness(1)',
							}}
						/>
					</div>
				</div>
			</div>
		);
	}

	if (frame >= 15)
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: frame === 17 ? 60.25 : 60,
						top: frame === 15 ? 48.25 : 48.75,
						width: 144,
						height: 84,
						transform: 'rotate(90deg)',
					}}
				>
					<div
						style={{
							position: 'absolute',
							top: frame === 15 ? 12.25 : 12.5,
							left: 0,
							width: 144,
							height: 60,
							font: '16px/21.5px monospace',
							...(frame === 17
								? {translate: '0.5px 0.5px', textAlign: 'center' as const}
								: {}),
							color: 'black',
							backdropFilter: 'brightness(1)',
						}}
					>
						Caption
						<div
							style={{
								position: 'absolute',
								inset: 0,
								backdropFilter: 'brightness(1)',
							}}
						/>
					</div>
				</div>
			</AbsoluteFill>
		);
	// Quarter turns exercise fractional sampling and offscreen layout
	// that rotates back into view.
	const step = frame >= 11 ? 0 : frame % 8;
	const caption = frame >= 13;
	const left =
		frame === 11 || caption
			? 60.625
			: frame === 12
				? -24
				: step < 3
					? 60
					: 60 + step * 0.375;
	const angle = [90, -90, 180, 30, -15, 7, -30, 15][step];
	return (
		<AbsoluteFill style={{backgroundColor: '#102544'}}>
			<div
				style={{
					position: 'absolute',
					left: 108,
					width: 36,
					top: 0,
					bottom: 0,
					background: 'white',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 0,
					right: 0,
					top: 80,
					height: 36,
					background: '#f45',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left,
					top: caption ? (frame === 13 ? 48.25 : 48.625) : 48,
					width: 144,
					height: 84,
					transform: 'rotate(' + angle + 'deg)',
					backdropFilter: frame < 8 ? 'blur(8px)' : 'brightness(1)',
					backgroundColor: '#15234455',
					font: '16px monospace',
					lineHeight: '21.5px',
					color: 'white',
				}}
			>
				{caption ? 'Hello' : null}
				<div
					style={{position: 'absolute', inset: 12, backdropFilter: 'invert(1)'}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const nestedSpin = {
	id: 'NestedSpin',
	width: 264,
	height: 180,
	durationInFrames: 20,
	fps: 30,
	component: Panel,
} as const;
