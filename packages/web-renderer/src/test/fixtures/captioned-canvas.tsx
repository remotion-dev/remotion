import {useMemo} from 'react';
import {AbsoluteFill, Img, useCurrentFrame, useVideoConfig} from 'remotion';

const pathRotation = {
	offsetPath: 'path("M 210 120 H 300")',
	offsetRotate: '180deg',
};
const CaptionedCanvas = () => {
	const index = useCurrentFrame();
	const needsImage = index === 114 || index === 115;
	const tile = useMemo(() => {
		if (!needsImage) return null;
		const c = document.createElement('canvas');
		c.width = 100;
		c.height = 20;
		const ctx = c.getContext('2d')!;
		ctx.fillStyle = 'red';
		ctx.fillRect(0, 0, 100, 20);
		return c.toDataURL();
	}, [needsImage]);
	// Reuse the underlying canvas, fit and tint of each control.
	const frame =
		[
			25, 52, 52, 84, 30, 30, 82, 82, 82, 82, 82, 82, 82, 82, 82, 12, 12, 12,
			12, 12, 25, 25, 25, 28, 82, 82, 25, 25, 25, 25, 25, 25, 25, 25, 12, 12,
			12, 12, 25, 25,
		][index - 86] ?? index;
	const config = useVideoConfig();
	// Removing 300 × 200 keeps each edge at the same subpixel offset at 118%.
	const compact = config.width === 200;
	const width = compact ? 148 : 448;
	const height = compact ? 52 : 252;
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#152344',
				...(frame === 32 || frame === 33
					? {width: 320, overflow: 'hidden'}
					: {}),
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: (config.width - width) / 2,
					top: (config.height - height) / 2,
					width,
					height,
					overflow:
						index >= 114 ||
						(frame >= 38 &&
							frame < 78 &&
							(frame < 60 || frame === 62 || frame === 63 || frame >= 68))
							? 'visible'
							: 'hidden',
					backgroundColor: frame === 4 ? '#a03' : undefined,
					transform: `scale(${frame < 4 ? 1 + frame * 0.09 : 1.18})`,
				}}
			>
				<canvas
					ref={(el) => {
						if (!el) return;
						const ctx = el.getContext('2d')!;
						ctx.fillStyle = '#ffc150';
						ctx.fillRect(0, 0, width, height);
						ctx.fillStyle = '#00aaaa';
						ctx.fillRect(
							compact ? 20 : 60,
							compact ? 10 : 45,
							compact ? 100 : 300,
							compact ? 30 : 150,
						);
					}}
					width={width}
					height={height}
					style={{
						display: 'block',
						objectFit:
							frame >= 8 &&
							frame < 78 &&
							(frame < 64 || frame >= 68) &&
							(frame < 25 || frame >= 28) &&
							frame !== 18
								? 'fill'
								: 'cover',
					}}
				/>
				{index === 118 || index === 119 ? (
					<svg
						width="32"
						height="32"
						style={{position: 'absolute', left: 20, top: 10}}
					>
						{index === 119 ? (
							<g opacity="0">
								<rect width="32" height="32" />
							</g>
						) : null}
					</svg>
				) : null}
				{index === 120 || index === 121 ? (
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 10,
							width: 80,
							height: 30,
							clipPath: 'polygon(0 0,0 0,0 0)',
						}}
					>
						{index === 121 ? 'Hidden' : null}
					</div>
				) : null}
				{index === 122 || index === 123 ? (
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 10,
							width: 80,
							height: 30,
							color: 'transparent',
							backgroundImage:
								'linear-gradient(transparent,transparent),linear-gradient(red,red)',
							backgroundClip: 'text,border-box',
						}}
					>
						{index === 123 ? 'Hidden' : null}
					</div>
				) : null}
				{index === 124 || index === 125 ? (
					<>
						<svg width="0" height="0">
							<defs>
								<filter id="canvas-flood">
									<feFlood floodColor="red" />
								</filter>
							</defs>
						</svg>
						<div
							style={{
								position: 'absolute',
								left: 20,
								top: 10,
								width: 80,
								height: 30,
								background: index === 124 ? 'red' : 'transparent',
								filter: 'url(#canvas-flood)',
							}}
						/>
					</>
				) : null}
				{tile ? (
					<Img
						src={tile}
						style={{
							position: 'absolute',
							top: 16,
							left: width + (index === 114 ? 2 : -78),
							width: index === 114 ? 20 : 100,
							height: 20,
							objectFit: 'none',
							objectPosition: 'right top',
							overflow: 'visible',
						}}
					/>
				) : null}
				{index === 116 ? (
					<div
						style={{
							position: 'absolute',
							top: 22,
							left: width - 92,
							width: 8,
							height: 8,
							background: 'black',
						}}
					/>
				) : null}
				{index === 116 || index === 117 ? (
					<svg
						width={20}
						height={20}
						style={{
							position: 'absolute',
							top: 16,
							left: width + 2,
							filter: 'drop-shadow(-100px 0 0 black)',
						}}
					>
						<rect width={20} height={20} fill="red" />
					</svg>
				) : null}
				{index === 112 || index === 113 ? (
					<div
						style={{
							position: 'absolute',
							left: 24,
							top: 20,
							width: index === 112 ? 0 : 32,
							height: 0,
							background: 'red',
							filter: 'blur(4px)',
						}}
					/>
				) : null}
				{(frame >= 5 && frame < 8) ||
				(frame >= 12 &&
					frame < 78 &&
					(frame < 60 || frame === 62 || frame === 63 || frame >= 68) &&
					(frame < 25 || frame >= 28) &&
					frame !== 18) ? (
					<AbsoluteFill style={{backgroundColor: '#16264b55'}} />
				) : null}
				{frame >= 10 && frame <= 11 ? (
					<canvas
						ref={(node) => {
							if (!node) return;
							node.setAttribute('content', 'drawable');
							node.firstElementChild?.setAttribute('drawable', '');
							(
								node as HTMLCanvasElement & {layoutSubtree?: boolean}
							).layoutSubtree = true;
						}}
						style={{position: 'absolute', visibility: 'hidden'}}
					>
						<div style={{visibility: 'visible'}}>
							{frame === 11 ? 'Source only' : null}
						</div>
					</canvas>
				) : null}
				{(frame >= 22 && frame < 25) || frame === 34 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 100,
							height: 40,
							clipPath:
								frame === 34
									? 'inset(50% round 4px)'
									: ['inset(50%)', 'circle(0px)', 'ellipse(0px 50%)'][
											frame - 22
										],
						}}
					>
						<span>Reveal</span>
					</div>
				) : null}
				{frame === 28 ? (
					<div
						style={{
							position: 'absolute',
							top: 0,
							left: 0,
							width: 100,
							height: 40,
							maskImage:
								index === 109
									? 'linear-gradient(black, black)'
									: 'linear-gradient(transparent, transparent)',
							maskMode: index === 109 ? 'luminance' : undefined,
						}}
					>
						Masked
					</div>
				) : null}
				{frame >= 35 && frame < 38 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 100,
							height: 80,
							paddingTop: 40,
							overflow: 'clip',
							overflowClipMargin:
								frame === 35
									? 'content-box'
									: frame === 36
										? 'content-box 40px'
										: 'padding-box',
						}}
					>
						<span
							style={{
								position: 'absolute',
								left: 0,
								top: 2,
								font: '14px Arial',
							}}
						>
							Clipped
						</span>
					</div>
				) : null}
				{frame === 29 ? (
					<div
						style={{
							position: 'absolute',
							top: 0,
							left: 0,
							width: 100,
							height: 40,
							overflow: 'hidden',
							borderTop: '40px solid transparent',
						}}
					>
						<span
							style={{
								position: 'absolute',
								top: -38,
								left: 0,
								font: '14px Arial',
							}}
						>
							Behind border
						</span>
					</div>
				) : null}
				{index === 86 ? (
					<div
						style={{
							position: 'absolute',
							left: 12,
							top: 6,
							width: 0,
							height: 0,
							padding: 20,
							background: 'red',
							backgroundClip: 'content-box',
						}}
					/>
				) : null}
				{frame >= 25 && frame < 28 ? (
					<div
						ref={(node) => {
							if (node && frame === 26 && !node.hasChildNodes())
								node.appendChild(document.createComment('hidden'));
						}}
					>
						{frame === 27 ? (
							<span style={{display: 'none'}}>Hidden</span>
						) : null}
					</div>
				) : null}
				{frame === 30 ? (
					<span
						style={{
							position: 'absolute',
							top: 20,
							left: 20,
							filter:
								index === 90
									? 'opacity(0) blur(1px)'
									: index === 91
										? 'blur(1px) opacity(0)'
										: 'opacity(0)',
						}}
					>
						Hidden
					</span>
				) : null}
				{frame === 31 ? (
					<div
						style={{
							position: 'absolute',
							top: 20,
							left: 20,
							filter: 'blur(1px) opacity(0%)',
						}}
					>
						<span>Hidden</span>
					</div>
				) : null}
				{frame === 49 ? (
					<div
						style={{
							position: 'absolute',
							left: 100,
							top: 40,
							width: 40,
							height: 40,
							transform: 'rotate(90deg)',
							overflowX: 'clip',
							overflowY: 'visible',
						}}
					>
						<span style={{position: 'absolute', left: 60}}>Hidden</span>
					</div>
				) : null}
				{frame === 63 ? (
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 18,
							width: 100,
							height: 40,
							clipPath: 'inset(0 0 0 80px)',
						}}
					>
						<span style={{position: 'absolute', left: 4, font: '14px Arial'}}>
							Title
						</span>
					</div>
				) : null}
				{frame === 66 || frame === 67 ? (
					<AbsoluteFill
						style={{boxShadow: frame === 67 ? '0 0 0 transparent' : 'none'}}
					/>
				) : null}
				{frame === 72 || frame === 73 ? (
					<span
						style={{
							position: 'absolute',
							left: 50,
							top: frame === 72 ? 20 : -80,
							font: '20px/24px Arial',
							color: 'transparent',
							textDecoration: 'underline red 3px',
							textUnderlineOffset: frame === 72 ? 0 : 100,
						}}
					>
						Title
					</span>
				) : null}
				{index === 97 ? (
					<AbsoluteFill
						style={{background: 'linear-gradient(transparent, transparent)'}}
					/>
				) : null}
				{index === 101 ? (
					<div
						style={{
							position: 'absolute',
							left: 80,
							top: 60,
							width: 100,
							height: 100,
							transform: 'rotate(45deg)',
							overflow: 'hidden',
						}}
					>
						<span
							style={{
								position: 'absolute',
								left: 120,
								top: 50,
								font: '10px/10px Arial',
							}}
						>
							M
						</span>
					</div>
				) : null}
				{index === 105 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							filter: 'drop-shadow(-150px 0 0 black)',
						}}
					>
						<div
							style={{
								position: 'relative',
								width: 100,
								height: 50,
								overflow: 'hidden',
							}}
						>
							<span style={{position: 'absolute', top: 5, left: 150}}>
								Title
							</span>
						</div>
					</div>
				) : null}
				{index === 107 ? (
					<svg
						width={100}
						height={60}
						style={{position: 'absolute', inset: 0}}
					/>
				) : null}
				{index === 106 || index === 108 ? (
					<div
						style={{
							position: 'absolute',
							inset: 0,
							boxShadow: index === 106 ? '0 0 0 0 black' : 'inset 0 0 0 black',
						}}
					/>
				) : null}
				{index === 102 ? (
					<div
						style={{
							position: 'absolute',
							left: 10,
							top: 10,
							width: 100,
							height: 0,
							overflow: 'visible',
							background: 'red',
							backgroundClip: 'text',
							color: 'transparent',
						}}
					>
						Title
					</div>
				) : null}
				{index === 103 || index === 104 ? (
					<>
						<div
							style={{
								position: 'absolute',
								left: 520,
								top: 12,
								filter: 'drop-shadow(-500px 0 0 black)',
							}}
						>
							<span>Title</span>
						</div>
						{index === 104 ? (
							<span
								style={{
									position: 'absolute',
									left: 100,
									top: 12,
									font: '10px Arial',
								}}
							>
								M
							</span>
						) : null}
						<div
							style={{
								position: 'absolute',
								left: 90,
								top: 5,
								width: 35,
								height: 30,
								background: 'black',
							}}
						/>
					</>
				) : null}
				{index === 98 || index === 99 || index === 100 ? (
					<>
						<div
							style={{
								position: 'absolute',
								top: 42,
								left: width + 50,
								width: 50,
								height: 50,
								background: index === 100 ? undefined : 'black',
								filter: 'drop-shadow(-100px 0 0 black)',
							}}
						>
							{index === 100 ? (
								<AbsoluteFill style={{background: 'black'}} />
							) : null}
						</div>
						{index === 99 ? (
							<div
								style={{
									position: 'absolute',
									top: 52,
									left: width - 40,
									width: 20,
									height: 20,
									background: 'black',
								}}
							/>
						) : null}
					</>
				) : null}
				{index === 92 ||
				index === 93 ||
				index === 95 ||
				index === 96 ||
				index === 110 ||
				index === 111 ? (
					<svg
						visibility={index === 92 || index >= 110 ? 'visible' : 'hidden'}
						width={50}
						height={50}
						style={{position: 'absolute', top: 26, left: 74}}
					>
						{index >= 95 ? (
							<>
								<defs>
									<rect
										id="zoom-tile"
										visibility={index === 111 ? undefined : 'visible'}
										fill="red"
										width={50}
										height={50}
									/>
								</defs>
								{index === 96 || index >= 110 ? (
									<use
										href="#zoom-tile"
										visibility={index === 96 ? 'visible' : 'hidden'}
									/>
								) : null}
							</>
						) : (
							<rect visibility="visible" fill="red" width={50} height={50} />
						)}
					</svg>
				) : null}
				{index === 94 ? (
					<div
						style={{
							display: 'flex',
							position: 'absolute',
							top: -24,
							left: 74,
							width: 50,
							height: 10,
							maxHeight: 10,
						}}
					>
						<div
							style={{
								position: 'absolute',
								top: 50,
								left: 0,
								width: 50,
								height: 50,
								background: 'red',
							}}
						/>
					</div>
				) : null}
				{frame >= 82 ? (
					<div
						style={{
							position: 'absolute',
							top: 26,
							left: 74,
							width: 50,
							height: 50,
							visibility: index === 89 ? 'hidden' : undefined,
							background: frame === 85 ? 'red' : undefined,
						}}
					>
						{frame <= 84 ? (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									display: frame === 82 ? 'none' : 'block',
									visibility: 'visible',
									background: frame === 83 ? 'transparent' : 'red',
								}}
							/>
						) : null}
					</div>
				) : null}
				{frame === 79 ? (
					<div
						style={{position: 'absolute', inset: 0, outline: '0px solid red'}}
					/>
				) : null}
				{frame === 80 || frame === 81 ? (
					<div
						style={{
							position: 'absolute',
							left: width + (frame === 80 ? 5 : -5),
							top: frame === 80 ? 40 : 30,
							width: frame === 80 ? 40 : 60,
							height: frame === 80 ? 40 : 60,
							outline: '10px solid red',
							outlineOffset: frame === 80 ? 0 : -10,
						}}
					/>
				) : null}
				{frame >= 74 && frame <= 77 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 120,
							height: 80,
							...(frame >= 76 ? pathRotation : {}),
						}}
					>
						<div
							style={{
								position: 'absolute',
								left: 0,
								top: 0,
								width: 120,
								height: 80,
								boxSizing: 'border-box',
								borderTop: '40px solid transparent',
								overflow: 'hidden',
								...(frame < 76 ? pathRotation : {}),
							}}
						>
							{frame % 2 ? (
								<span
									style={{
										position: 'absolute',
										top: -35,
										left: 4,
										font: '16px Arial',
									}}
								>
									Hidden
								</span>
							) : null}
						</div>
					</div>
				) : null}
				{frame === 68 || frame === 69 ? (
					<div
						style={{
							position: 'absolute',
							left: 100,
							top: 40,
							width: 100,
							height: 60,
							overflow: 'hidden',
						}}
					>
						{/* Trailing spacing moves the range into the clip without moving the glyph. */}
						<span
							style={{
								position: 'absolute',
								left: -13,
								top: 10,
								font: '20px monospace',
								letterSpacing: frame === 69 ? 3 : 0,
								WebkitTextStroke: '16px red',
								color: 'transparent',
							}}
						>
							X
						</span>
					</div>
				) : null}
				{frame === 70 || frame === 71 ? (
					<span
						style={{
							position: 'absolute',
							left: 100,
							top: 40,
							color: frame === 70 ? 'transparent' : 'oklch(0.7 0.15 240 / 0)',
						}}
					>
						Hidden
					</span>
				) : null}
				{frame === 64 || frame === 65 ? (
					<div
						style={{
							position: 'absolute',
							left: frame === 64 ? 500 : 250,
							top: frame === 64 ? 40 : 20,
							width: frame === 64 ? 40 : 20,
							height: frame === 64 ? 40 : 20,
							zoom: frame === 64 ? 1 : 2,
							boxShadow: frame === 64 ? '-300px 0 black' : '-150px 0 black',
						}}
					/>
				) : null}
				{frame === 62 ? (
					<span
						style={{
							position: 'absolute',
							top: 20,
							left: 24,
							color: 'transparent',
							textDecoration: 'underline',
						}}
					>
						Hidden
					</span>
				) : null}
				{frame === 59 ? (
					<div
						style={{
							position: 'absolute',
							top: 20,
							left: 28,
							width: 160,
							height: 160,
							overflow: 'hidden',
							borderRadius: '50%',
						}}
					>
						<span
							style={{
								position: 'absolute',
								left: 1,
								top: 1,
								font: '10px Arial',
							}}
						>
							X
						</span>
					</div>
				) : null}
				{frame === 60 || frame === 61 ? (
					<div
						style={{
							position: 'absolute',
							left: 10,
							top: 10,
							width: 100,
							height: 40,
							background: frame === 60 ? 'red' : 'linear-gradient(red,blue)',
							backgroundClip: 'text',
						}}
					/>
				) : null}
				{frame >= 56 && frame < 59 ? (
					<div
						style={{
							display: 'contents',
							transform: frame === 56 ? 'rotate(180deg)' : 'none',
						}}
					>
						<div
							style={{
								position: 'absolute',
								left: 0,
								top: 0,
								width: 100,
								height: 80,
								boxSizing: 'border-box',
								borderTop: '40px solid transparent',
								overflow: frame === 57 ? 'visible' : 'hidden',
								zoom: frame === 56 ? 1 : 2,
							}}
						>
							<span
								style={{
									position: 'absolute',
									top: frame === 56 ? -36 : 4,
									left: 2,
									font: '16px Arial',
								}}
							>
								Hi
							</span>
						</div>
					</div>
				) : null}
				{frame >= 52 && frame < 56 ? (
					<div
						style={{
							position: 'absolute',
							fontFamily: index >= 87 ? 'monospace' : undefined,
							left: frame === 55 ? 624 : 124,
							top: 24,
							color: 'transparent',
							textDecoration: frame <= 53 ? 'underline red' : 'none',
							textShadow:
								frame >= 54
									? frame === 55
										? '-500px 0 red'
										: '0 0 red'
									: 'none',
						}}
					>
						{index === 88 ? (
							<span>{'\u00a0'.repeat(5)}</span>
						) : frame === 53 ? (
							<span>Title</span>
						) : (
							'Title'
						)}
					</div>
				) : null}
				{frame >= 50 && frame < 52 ? (
					<div
						style={{
							display: 'contents',
							clipPath: frame === 51 ? 'inset(50%)' : 'none',
						}}
					>
						<span style={{position: 'absolute', top: 20, left: 24}}>Title</span>
					</div>
				) : null}
				{frame >= 46 && frame <= 48 ? (
					<div
						style={{
							position: 'absolute',
							left: 24,
							top: 20,
							font: '24px Arial',
							color: 'transparent',
							backgroundImage:
								frame === 48 ? 'none' : 'linear-gradient(red,blue)',
							backgroundClip: 'text',
						}}
					>
						{frame === 46 ? 'Title' : <span>Title</span>}
					</div>
				) : null}
				{frame >= 44 && frame < 46 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 120,
							height: 80,
							boxSizing: 'border-box',
							overflow: 'hidden',
							borderTop: '40px solid transparent',
							transform: 'rotate(180deg)',
						}}
					>
						{frame === 45 ? (
							<span
								style={{
									position: 'absolute',
									top: -36,
									left: 10,
									font: '16px Arial',
								}}
							>
								Clipped
							</span>
						) : null}
					</div>
				) : null}
				{frame === 39 ? (
					<span style={{position: 'absolute', top: 10, left: 515}}>
						Offstage
					</span>
				) : null}
				{frame >= 40 && frame < 44 ? (
					<div
						style={{
							position: frame >= 42 ? 'relative' : 'static',
							overflow: frame === 40 ? 'visible' : 'clip',
							width: 1,
							height: 1,
						}}
					>
						{frame !== 43 ? (
							<span style={{position: 'absolute', top: 24, left: 20}}>
								Title
							</span>
						) : null}
					</div>
				) : null}
				{frame === 33 ? (
					<span style={{position: 'absolute', top: 20, left: 300}}>
						Clipped
					</span>
				) : null}
				{frame === 20 ? (
					<span style={{position: 'absolute', top: height + 50}}>Outside</span>
				) : null}
				{frame === 21 ? (
					<div
						style={{
							position: 'absolute',
							left: 0,
							top: 0,
							width: 100,
							height: 40,
							transform: 'rotateY(180deg)',
							backfaceVisibility: 'hidden',
						}}
					>
						<span>Back</span>
					</div>
				) : null}
				{frame === 19 ? (
					<span style={{position: 'absolute', fontSize: 0}}>Hidden</span>
				) : null}
				{frame === 18 ? (
					<AbsoluteFill style={{visibility: 'hidden'}}>
						<AbsoluteFill
							style={{visibility: 'visible', backgroundColor: '#16264b55'}}
						/>
					</AbsoluteFill>
				) : null}
				{frame === 16 || frame === 17 ? (
					<span
						style={{
							position: 'absolute',
							...(frame === 16
								? {color: 'transparent'}
								: {WebkitTextFillColor: 'transparent'}),
						}}
					>
						Transparent
					</span>
				) : null}
				{frame === 15 ? (
					<span style={{position: 'absolute', visibility: 'collapse'}}>
						Hidden
					</span>
				) : null}
				{frame === 13 ? <span style={{opacity: 0}}>Hidden</span> : null}
				{frame === 14 ? (
					<div style={{opacity: 0}}>
						<span>Hidden</span>
					</div>
				) : null}
				{frame === 9 ? <span style={{display: 'none'}}>Hidden</span> : null}
				{frame !== 5 && frame < 8 ? (
					<div
						style={{
							display: frame === 6 ? 'none' : undefined,
							visibility: frame === 7 ? 'hidden' : undefined,
							position: 'absolute',
							left: 12,
							top: 12,
							color: 'white',
							font: '24px Arial',
						}}
					>
						Title
					</div>
				) : null}
			</div>
		</AbsoluteFill>
	);
};

export const captionedCanvas = {
	id: 'captioned-canvas',
	width: 640,
	height: 360,
	fps: 30,
	durationInFrames: 126,
	component: CaptionedCanvas,
} as const;
