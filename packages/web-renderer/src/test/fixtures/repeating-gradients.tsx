import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component = ({
	opacityControl,
}: {
	readonly opacityControl: boolean | null;
}) => {
	const frame = useCurrentFrame();
	if (frame === 24 || frame === 25 || frame === 26) {
		const styles =
			frame === 26
				? [
						{boxShadow: '8px 12px red', filter: 'invert(1)'},
						{boxShadow: '-10px 14px 0 6px black', filter: 'opacity(0.5)'},
						{
							boxShadow: '6px 6px lime,12px 12px blue',
							filter: 'brightness(0.7)',
						},
					]
				: frame === 25
					? [
							{
								outline: '5px solid orange',
								outlineOffset: 7,
								filter: 'invert(1)',
							},
							{
								outline: '4px dashed lime',
								outlineOffset: -2,
								filter: 'drop-shadow(-5px 8px 2px blue)',
							},
							{
								outline: '8px double red',
								borderRadius: 12,
								filter: 'blur(3px)',
							},
						]
					: [
							{padding: '6px 12px 15px 9px', filter: 'invert(1)'},
							{
								border: '8px solid lime',
								filter: 'drop-shadow(-10px 6px 3px red)',
							},
							{
								border: '6px solid orange',
								borderRadius: 20,
								filter: 'blur(2px)',
							},
						];
		return (
			<AbsoluteFill
				style={{
					backgroundColor: frame !== 24 ? '#858585' : 'white',
					display: 'grid',
					gridTemplateColumns: 'repeat(3,120px)',
					placeItems: 'center',
				}}
			>
				{styles.map((style) => (
					<svg
						key={style.filter}
						width={frame !== 24 ? 84 : 96}
						height={140}
						style={{
							...style,
							boxSizing: 'border-box',
							backgroundImage:
								'repeating-conic-gradient(red 0deg 45deg,blue 45deg 90deg)',
						}}
					>
						<rect x={10} y={20} width={48} height={50} fill="lime" />
						<text x={10} y={100} fontSize={22}>
							Title
						</text>
					</svg>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 22 || frame === 23) {
		const filters =
			frame === 22
				? ['blur(0.5px)', 'blur(2px) brightness(0.8)', 'blur(8px)']
				: [
						'drop-shadow(12px 15px red)',
						'drop-shadow(-12px 8px 4px rgba(30,80,10,0.7))',
						'drop-shadow(8px 10px 2px red) drop-shadow(-6px -8px 2px green)',
					];
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{filters.map((filter, i) => (
					<svg
						key={filter}
						style={{
							position: 'absolute',
							top: 50,
							left: i * 120 + 24,
							filter,
							backgroundImage:
								'repeating-conic-gradient(red 0deg 45deg,blue 45deg 90deg)',
						}}
						width={72}
						height={140}
					>
						<rect x={12} y={20} width={48} height={50} fill="lime" />
					</svg>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 21) {
		const filters = [
			'brightness(0.75)',
			'invert(1)',
			'opacity(0.5)',
			'brightness(0.5) contrast(1.2)',
			'saturate(0.8)',
			'hue-rotate(90deg)',
		];
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					display: 'grid',
					gridTemplateColumns: 'repeat(3,120px)',
				}}
			>
				{filters.map((filter) => (
					<svg
						key={filter}
						width={120}
						height={120}
						style={{
							filter,
							backgroundImage:
								'repeating-conic-gradient(red 0deg 45deg, blue 45deg 90deg)',
						}}
					>
						<text x={10} y={35} fontSize={16} fill="lime">
							Caption
						</text>
						<rect x={20} y={50} width={80} height={50} fill="lime" />
					</svg>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 20)
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<div
					style={{
						width: 260,
						height: 130,
						border: '10px solid transparent',
						padding: 16,
						borderRadius: 36,
						backgroundImage:
							'repeating-linear-gradient(90deg,red 0 20px, transparent 20px 40px), radial-gradient(blue, lime)',
						backgroundClip: 'content-box, border-box',
					}}
				/>
			</AbsoluteFill>
		);
	if (frame >= 12) {
		const gradients: Partial<Record<number, string>> = {
			12: 'repeating-conic-gradient(red 0deg 45deg,blue 45deg 90deg)',
			17: 'repeating-linear-gradient(90deg,currentColor 0 20px,blue 20px 40px)',
			18: 'repeating-linear-gradient(90deg,transparent 0 20px,blue 20px 40px)',
		};
		const gradient =
			gradients[frame] ??
			'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)';
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>
					{
						'.filtered-gradient-root { filter: opacity(0.5); background-image: repeating-conic-gradient(red 0deg 45deg, blue 45deg 90deg); }'
					}
				</style>
				{frame === 19 && opacityControl === null ? (
					<style>{'.filtered-gradient-root {filter: brightness(1)}'}</style>
				) : null}
				<svg
					width={360}
					height={240}
					className="filtered-gradient-root"
					fill="lime"
					color="lime"
					style={
						frame === 14 || frame === 19
							? undefined
							: {
									backgroundColor: frame === 18 ? 'currentColor' : undefined,
									backgroundImage: gradient,
								}
					}
				>
					<style>
						{frame >= 15
							? 'svg[style*="filter:"] { fill: red; color: red; }'
							: frame === 14
								? 'svg[style] rect { fill: red; }'
								: 'svg[style*="filter:"] rect { fill: red; }'}
					</style>
					{frame === 19 ? (
						<>
							{opacityControl !== true && (
								<style>{'svg[style] text { font-size:40px }'}</style>
							)}
							<text x={40} y={100} fontSize={16}>
								Caption
							</text>
						</>
					) : null}
					<rect
						x={40}
						y={frame === 19 ? 120 : 40}
						width={280}
						height={160}
						fill={
							frame === 16 ? 'currentColor' : frame === 15 ? undefined : 'lime'
						}
					/>
				</svg>
			</AbsoluteFill>
		);
	}

	if (frame >= 10) {
		const backgroundImage =
			'repeating-linear-gradient(90deg,currentColor 0 20px,blue 20px 40px)';
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					color: frame === 10 ? 'red' : 'lime',
					flexDirection: 'row',
				}}
			>
				<svg width={180} height={240} style={{backgroundImage}} />
				<div
					style={{width: 180, height: 240, backgroundImage, borderRadius: 24}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 9) {
		// Chromium paints the foreignObject only on the original tile. The SVG markers
		// verify both use instances still render and inherit separate foreground colors.
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<svg
					width={360}
					height={240}
					style={{
						backgroundImage:
							'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)',
					}}
				>
					<rect width={360} height={240} fill="black" />
					<g id="tile" style={{background: 'inherit'}}>
						<foreignObject
							x={10}
							y={20}
							width={100}
							height={200}
							style={{background: 'inherit'}}
						>
							<div
								style={{background: 'inherit', width: '100%', height: '100%'}}
							/>
						</foreignObject>
						<rect width={100} height={16} x={10} fill="currentColor" />
					</g>
					<use
						href="#tile"
						x={120}
						style={{background: 'lime', color: 'lime'}}
					/>
					<use
						href="#tile"
						x={240}
						style={{background: 'yellow', color: 'yellow'}}
					/>
				</svg>
			</AbsoluteFill>
		);
	}

	if (frame === 7 || frame === 8) {
		return (
			<AbsoluteFill
				style={{
					display: 'grid',
					gridTemplateColumns: '1fr 1fr',
					gridTemplateRows: '1fr 1fr',
					gap: 12,
					padding: 12,
					backgroundColor: '#172538',
				}}
			>
				{[
					'conic-gradient(from 45deg,#50dec9 0deg 90deg,#6454fe 90deg 225deg,#f05 225deg 360deg)',
					'radial-gradient(circle,#50dec9 0 32px,transparent 32px),linear-gradient(90deg,#6454fe 50%,#f05 50%)',
					'linear-gradient(90deg,transparent 50%,#50dec9 50%),conic-gradient(red 0 180deg,blue 180deg)',
					'repeating-linear-gradient(90deg,red 0 16px,blue 16px 32px)',
				].map((backgroundImage, i) => (
					<div
						key={backgroundImage}
						style={{
							backgroundImage,
							borderRadius: frame === 7 ? 0 : i === 0 ? '50%' : '40px 8px',
							padding: 8,
							backgroundClip: i === 3 ? 'content-box' : 'border-box',
						}}
					/>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 6) {
		const backgroundImage =
			'repeating-linear-gradient(90deg,red 0 20px,blue 20px 40px)';
		return (
			<AbsoluteFill style={{backgroundColor: 'white', flexDirection: 'row'}}>
				<svg width={180} height={240} style={{backgroundImage}}>
					<rect width={180} height={240} fill="black" />
					<foreignObject
						x={20}
						y={20}
						width={140}
						height={200}
						style={{background: 'inherit'}}
					>
						<div
							style={{background: 'inherit', width: '100%', height: '100%'}}
						/>
					</foreignObject>
				</svg>
				<svg width={180} height={240} style={{backgroundImage}}>
					<style>{'svg[style*="repeating-"] .marker {fill: lime}'}</style>
					<rect
						className="marker"
						x={20}
						y={20}
						width={140}
						height={200}
						fill="black"
					/>
				</svg>
			</AbsoluteFill>
		);
	}

	if (frame === 5) {
		return (
			<AbsoluteFill
				style={
					{
						backgroundColor: 'white',
						flexDirection: 'row',
						'--tint': 'rgba(255,0,0,0.5)',
					} as React.CSSProperties
				}
			>
				{[
					'radial-gradient(circle,var(--tint) 0 32px,blue 32px)',
					'repeating-radial-gradient(circle,var(--tint, green) 0 12px,transparent 12px 24px)',
				].map((backgroundImage) => (
					<svg
						key={backgroundImage}
						width={180}
						height={240}
						style={{
							boxSizing: 'border-box',
							border: '8px solid transparent',
							backgroundImage,
						}}
					>
						<rect x={70} y={98} width={24} height={24} fill="black" />
					</svg>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 4) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>
					{
						'.repeating-gradient-rings {background-image:repeating-radial-gradient(circle,rgba(255,0,0,0.5) 0 12px,transparent 12px 24px)}'
					}
				</style>
				<svg width={360} height={240} className="repeating-gradient-rings" />
			</AbsoluteFill>
		);
	}

	if (frame === 3) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', flexDirection: 'row'}}>
				{[
					'repeating-radial-gradient(circle,rgba(255,0,0,0.5) 0 12px,transparent 12px 24px)',
					'repeating-conic-gradient(rgba(0,0,255,0.5) 0deg 30deg,transparent 30deg 60deg)',
				].map((backgroundImage) => (
					<svg
						key={backgroundImage}
						width={180}
						height={240}
						style={{backgroundImage}}
					>
						<rect x={65} y={95} width={50} height={50} fill="black" />
					</svg>
				))}
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#172538',
				padding: 12,
				display: 'grid',
				gridTemplateColumns: '1fr 1fr',
				gap: 12,
			}}
		>
			<div
				style={{
					backgroundImage:
						'repeating-linear-gradient(35deg, #f05 0 9px, #48e 9px 18px)',
					backgroundPositionX: frame === 0 ? 0 : 5,
					backgroundRepeat: frame === 2 ? 'repeat' : 'no-repeat',
				}}
			/>
			<div
				style={{
					backgroundImage:
						'repeating-radial-gradient(circle at 30% 50%, #50dec9 0 6px, transparent 6px 12px)',
				}}
			/>
			<div
				style={{
					backgroundImage:
						'repeating-conic-gradient(from 20deg, #ffbc54 0deg 15deg, #f15554 15deg 30deg)',
				}}
			/>
			<div
				style={{
					backgroundColor: '#263c61',
					backgroundImage:
						'repeating-linear-gradient(90deg, #fff 0 3px, transparent 3px 12px), repeating-linear-gradient(0deg, #fff 0 3px, transparent 3px 12px)',
					backgroundSize: '54px 54px',
					backgroundPosition: '5px 2px',
					backgroundRepeat: 'space',
				}}
			/>
		</AbsoluteFill>
	);
};

export const repeatingGradients = {
	id: 'repeating-gradients',
	component: () => <Component opacityControl={null} />,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 27,
} as const;

export const filteredCaption = (control: boolean) => ({
	...repeatingGradients,
	component: () => <Component opacityControl={control} />,
});
