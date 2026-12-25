import {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const WrappedGradient = ({
	backgroundImage,
	backgroundClip,
	clone,
	direction,
}: {
	readonly backgroundImage: string;
	readonly backgroundClip: 'border-box' | 'padding-box' | 'content-box';
	readonly clone: boolean;
	readonly direction: 'inline' | 'block' | null;
}) => {
	const compact = backgroundClip === 'border-box';
	const content = backgroundClip === 'content-box';
	return (
		<div
			style={{
				position: 'absolute',
				left: compact ? (clone ? 160 : 0) : 140,
				top: direction === 'block' ? 120 : compact ? 152 : 12,
				direction: direction === 'block' ? 'rtl' : undefined,
				width: compact ? 140 : 160,
				font: compact
					? '0px/8px Arial'
					: content
						? '16px/47px Arial'
						: '0px/48px Arial',
			}}
		>
			<span
				style={{
					padding: compact ? '2px 0' : content ? 0 : '10px 0',
					backgroundClip,
					direction: direction === 'inline' ? 'rtl' : undefined,
					boxDecorationBreak: clone ? 'clone' : undefined,
					backgroundImage,
				}}
			>
				{/* Wrap onto three unequal lines without relying on font metrics. */}
				{[80, 60, 100, 72].map((width) => (
					<span key={width} style={{display: 'inline-block', width}} />
				))}
			</span>
		</div>
	);
};

const conic = 'conic-gradient(black 50%, transparent 0deg)';
const transparent = 'conic-gradient(transparent, transparent)';
const GradientLayers = () => {
	const frame = useCurrentFrame();
	const tileWidth = frame === 3 ? 80 : 160;
	const stripes = useMemo(() => {
		const canvas = document.createElement('canvas');
		canvas.width = tileWidth;
		canvas.height = 90;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = '#123075';
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = '#0ca799';
		for (let i = 0; i < canvas.width; i += 16) ctx.fillRect(i, 0, 8, 90);
		return canvas.toDataURL();
	}, [tileWidth]);

	const url = 'url("' + stripes + '")';
	if (frame >= 27) {
		const framed = frame >= 31;
		const backgroundImage = framed
			? 'repeating-linear-gradient(90deg, black 0px 24px, blue 24px 48px)'
			: frame >= 29
				? conic
				: conic + ', ' + url;
		const frameStyle = framed
			? ({
					position: 'absolute',
					left: 8,
					top: 8,
					border: '8px solid green',
					outline: '4px solid red',
					boxSizing: 'content-box',
					width: 288,
					height: 148,
				} as const)
			: {};
		const paint = {...frameStyle, backgroundImage};
		return (
			<AbsoluteFill
				style={{
					backgroundColor: framed ? 'white' : undefined,
					backgroundImage:
						frame === 28 || frame === 30 ? backgroundImage : undefined,
				}}
			>
				<canvas
					ref={(canvas) => {
						if (!canvas) return;
						const ctx = canvas.getContext('2d')!;
						ctx.fillStyle = 'red';
						ctx.fillRect(120, 60, 80, 60);
					}}
					width={framed ? 288 : 320}
					height={framed ? 148 : 180}
					style={frame % 2 === 1 ? paint : frameStyle}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 25) {
		// The 128px control spells out four stripes and spans the entire 101px box.
		// Both layers then use the same sampling at the fractional right edge.
		const overlay =
			frame === 25
				? 'repeating-linear-gradient(90deg, #ffba35 0px 8px, transparent 8px 32px)'
				: 'repeating-linear-gradient(90deg, #ffba35 0px 8px, transparent 8px 32px, #ffba35 32px 40px, transparent 40px 64px, #ffba35 64px 72px, transparent 72px 96px, #ffba35 96px 104px, transparent 104px 128px)';
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						width: 101,
						height: 100,
						backgroundImage: overlay + ', ' + url,
					}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 19) {
		const overlay = [
			'repeating-linear-gradient(90deg, #ffba35 0px 8px, transparent 8px 32px)',
			'repeating-radial-gradient(circle, #ffba35 0px 8px, transparent 8px 32px)',
			'repeating-conic-gradient(#ffba35 0deg 8deg, transparent 8deg 30deg)',
		][(frame - 19) % 3];
		if (frame >= 22)
			return (
				<AbsoluteFill style={{backgroundImage: url}}>
					<AbsoluteFill style={{backgroundImage: overlay}} />
				</AbsoluteFill>
			);
		return <AbsoluteFill style={{backgroundImage: overlay + ', ' + url}} />;
	}

	if (frame === 17 || frame === 18) {
		const child = (
			<div
				style={{
					position: 'absolute',
					left: frame === 17 ? 20 : 56,
					top: frame === 17 ? 12 : 44,
					width: 96,
					height: 56,
					backgroundColor: 'red',
				}}
			/>
		);
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						inset: 24,
						border: '8px solid #13244a',
						borderLeftWidth: 12,
						borderRadius: 20,
						overflow: 'hidden',
						backgroundImage: 'conic-gradient(blue 50%, lime 0deg)',
						boxShadow: '4px 4px 0 black',
					}}
				>
					{frame === 17 ? child : null}
				</div>
				{frame === 18 ? child : null}
			</AbsoluteFill>
		);
	}

	if (frame === 15 || frame === 16) {
		const gradient = 'conic-gradient(black 50%, white 0deg)';
		return (
			<AbsoluteFill style={{background: '#123075'}}>
				{frame === 15 ? (
					<div
						style={{
							position: 'absolute',
							inset: 24,
							clipPath: 'inset(10px)',
							backgroundImage: gradient,
						}}
					/>
				) : (
					<div style={{position: 'absolute', inset: 34, overflow: 'hidden'}}>
						<div
							style={{
								position: 'absolute',
								inset: -10,
								backgroundImage: gradient,
							}}
						/>
					</div>
				)}
			</AbsoluteFill>
		);
	}

	const probeWidth: Record<number, number> = {
		7: 101,
		8: 102,
		11: 100.5,
		12: 102,
		13: 3840,
		14: 320,
	};
	if (probeWidth[frame])
		return (
			<AbsoluteFill style={{background: '#13244a'}}>
				{/* Only the left 50px are opaque. Changing the transparent width preserves the visible fill. */}
				<div
					style={{
						width: probeWidth[frame],
						height: frame >= 13 ? 2160 : 100,
						flexShrink: 0,
						background:
							'conic-gradient(at 50px center, transparent 50%, black 0deg)',
						backgroundSize:
							frame === 11 || frame === 12 ? '100px 100px' : undefined,
						backgroundRepeat:
							frame === 11 || frame === 12 ? 'no-repeat' : undefined,
					}}
				/>
			</AbsoluteFill>
		);
	if (frame === 9 || frame === 10)
		return (
			<AbsoluteFill style={{background: '#13244a'}}>
				{frame === 9 ? (
					<WrappedGradient
						backgroundClip="padding-box"
						backgroundImage={conic}
						direction={null}
						clone={false}
					/>
				) : (
					<>
						<div
							style={{
								position: 'absolute',
								left: 156,
								top: 74,
								width: 84,
								height: 20,
								background: 'black',
							}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 140,
								top: 122,
								width: 72,
								height: 20,
								background: 'black',
							}}
						/>
					</>
				)}
			</AbsoluteFill>
		);
	if (frame >= 4)
		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#13244a',
					display: 'grid',
					gridTemplateColumns: '1fr 1fr',
					gridTemplateRows: '1fr 1fr',
				}}
			>
				{(['padding-box', 'content-box'] as const).map((backgroundClip) => (
					<section
						key={backgroundClip}
						style={{
							backgroundClip,
							padding: 12,
							backgroundImage: 'conic-gradient(#ffba35 25%, cyan 0deg)',
						}}
					/>
				))}
				<div
					style={{
						gridColumn: '1 / 3',
						backgroundImage: `conic-gradient(at ${frame === 6 ? 50 : 25}% center, #ffba35 25%, transparent 0deg), radial-gradient(circle at 75% center, pink 25%, transparent 25%), url("${stripes}")`,
					}}
				/>
			</AbsoluteFill>
		);
	if (frame === 3)
		return (
			<AbsoluteFill style={{backgroundColor: '#13244a'}}>
				<div
					style={{
						position: 'absolute',
						left: 10.25,
						top: 20,
						width: 100.5,
						height: 90,
						backgroundImage: `conic-gradient(at 40px center, #ffba35 50%, transparent 0deg), url("${stripes}")`,
					}}
				/>
				<WrappedGradient
					backgroundClip="content-box"
					backgroundImage={'none, ' + conic}
					direction={null}
					clone={false}
				/>
				<WrappedGradient
					backgroundClip="border-box"
					backgroundImage={transparent + ', ' + url}
					direction={'inline'}
					clone={false}
				/>
				<WrappedGradient
					backgroundClip="border-box"
					backgroundImage={url + ', ' + transparent}
					direction={'block'}
					clone={false}
				/>
			</AbsoluteFill>
		);
	if (frame === 2)
		return (
			<AbsoluteFill style={{backgroundColor: '#13244a'}}>
				<div
					style={{
						position: 'absolute',
						left: 180,
						top: 144,
						width: 100,
						height: 20,
						boxShadow: '3px 3px 0 #f24',
						color: 'red',
						backgroundImage:
							'conic-gradient(currentColor 50%, transparent 0deg)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 170,
						top: 32,
						width: 100,
						height: 12,
						backdropFilter: 'blur(2px)',
						backgroundImage: 'conic-gradient(lime 50%, blue 0deg)',
					}}
				/>
				{[8, 24].map((left) => (
					<div
						key={left}
						style={{
							position: 'absolute',
							left,
							transformOrigin: 'top left',
							transform: left === 8 ? 'none' : 'rotate(90deg)',
							top: 32,
							width: 100,
							font: '0px/8px Arial',
						}}
					>
						<span
							style={{
								padding: '2px 0',
								boxShadow: left === 8 ? '0 0 0 transparent' : 'none',
								backgroundImage: 'conic-gradient(blue 50%,red 0deg)',
							}}
						>
							<span style={{display: 'inline-block', width: 80}} />
							<span style={{display: 'inline-block', width: 60}} />
						</span>
					</div>
				))}
				{[
					{
						backgroundImage: 'conic-gradient(#ffba35 50%, #162651 0deg)',
						filter: 'drop-shadow(3px 3px 0 #f24)',
					},
					{
						backgroundImage:
							'repeating-radial-gradient(circle, cyan 0 4px, #162651 4px 8px)',
						boxShadow: '3px 3px 0 #f24',
					},
					{
						backgroundImage: 'conic-gradient(#ffba35 50%, cyan 0deg)',
						clipPath: 'polygon(0 0,100% 0,100% 50%,75% 50%,75% 100%,0 100%)',
					},
				].map((style, i) => (
					<div
						key={style.backgroundImage}
						style={{
							...style,
							position: 'absolute',
							left: 12 + 100 * i,
							top: 4,
							width: 80,
							height: 20,
						}}
					/>
				))}
				<div
					style={{
						position: 'absolute',
						left: 128,
						top: 40,
						width: 34,
						height: 44,
						boxSizing: 'border-box',
						border: '3px dashed white',
						backgroundImage: 'conic-gradient(#ffba35 50%, cyan 0deg)',
					}}
				>
					<span
						style={{
							position: 'absolute',
							left: 6,
							top: 10,
							width: 16,
							height: 4,
							backgroundColor: '#13244a',
						}}
					/>
				</div>
				<div
					style={{
						position: 'absolute',
						left: 128,
						top: 92,
						width: 34,
						height: 44,
						boxSizing: 'border-box',
						borderBottom: '4px solid #ffffff80',
						boxShadow: '3px 3px 0 #f24',
						backgroundImage:
							'repeating-radial-gradient(circle, cyan 0 4px, #162651 4px 8px)',
					}}
				/>
				<section
					style={{
						width: 120,
						height: 80,
						position: 'absolute',
						left: 20,
						top: 50,
						transform: 'rotate(90deg)',
						backgroundImage: 'conic-gradient(#ffba35 25%, #162651 0deg)',
					}}
				/>
				<p
					style={{
						width: 120,
						height: 80,
						position: 'absolute',
						left: 170,
						margin: 0,
						top: 50,
						boxShadow: '8px 8px 0px #f24',
						backgroundImage: 'conic-gradient(#ffba35 25%, #162651 0deg)',
					}}
				/>
				<WrappedGradient
					backgroundClip="border-box"
					backgroundImage={
						transparent +
						', linear-gradient(90deg, red 50%, transparent 50%), ' +
						url
					}
					direction={null}
					clone={false}
				/>
				<WrappedGradient
					backgroundClip="border-box"
					backgroundImage={transparent + ', ' + url}
					direction={null}
					clone
				/>
			</AbsoluteFill>
		);
	const x = 30 + 40 * frame;
	return (
		<AbsoluteFill
			style={{
				display: 'grid',
				gridTemplateColumns: '1fr 1fr',
				gridTemplateRows: '1fr 1fr',
				backgroundColor: '#13244a',
			}}
		>
			<div
				style={{
					backgroundImage: `radial-gradient(circle at ${x}% 70%, #ffa644cc, transparent 50%), radial-gradient(ellipse at 65% 24%, #c10fa4, transparent 65%), linear-gradient(140deg, #123075, #110830)`,
				}}
			/>
			<div
				style={{
					backgroundColor:
						frame === 0 ? 'oklch(0.6 0.2 20)' : 'color(srgb 0.2 0.4 0.6)',
					backgroundImage: `conic-gradient(at ${x}% 50%, #ffba35 35%, ${frame === 0 ? '#162651' : 'transparent'} 0deg)`,
				}}
			/>
			<div
				style={{
					backgroundImage:
						frame === 0
							? 'conic-gradient(#ff2981, #1f88ff, #11ddcc, #ff2981)'
							: `conic-gradient(transparent, cyan), url("${stripes}")`,
				}}
			/>
			<div
				style={{
					backgroundImage: `radial-gradient(circle at ${x}% 50%, #ffba35 30%, transparent 30%), none, url("${stripes}")`,
				}}
			/>
		</AbsoluteFill>
	);
};

export const gradientLayers = {
	id: 'gradient-layers',
	component: GradientLayers,
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 32,
} as const;
