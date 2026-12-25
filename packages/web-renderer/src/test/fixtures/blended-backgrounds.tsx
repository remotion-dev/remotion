import {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

// Generate a lossless backdrop so JPEG decoding doesn't affect the comparison.
const makeBackdrop = () => {
	const canvas = document.createElement('canvas');
	canvas.width = 320;
	canvas.height = 240;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Missing 2D context');
	const gradient = ctx.createLinearGradient(0, 0, 0, 240);
	gradient.addColorStop(0, '#192844');
	gradient.addColorStop(1, '#f08c50');
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, 320, 240);
	ctx.fillStyle = '#fff1bd';
	ctx.beginPath();
	ctx.arc(160, 120, 72, 0, Math.PI * 2);
	ctx.fill();
	ctx.fillStyle = '#162341';
	for (let y = 144; y < 240; y += 12) ctx.fillRect(0, y, 320, (y - 132) / 12);
	return `url("${canvas.toDataURL()}")`;
};

const tint = 'linear-gradient(to right, cyan 50%, magenta 50%)';

const BlendedBackgrounds: React.FC = () => {
	const backdrop = useMemo(makeBackdrop, []);
	const frame = useCurrentFrame();
	if (frame === 3 || frame === 4) {
		const fill = {
			width: 200,
			height: 120,
			backgroundImage: 'radial-gradient(circle, red, blue)',
			backgroundColor: 'cyan',
			backgroundBlendMode: 'multiply',
		} as const;
		const edge = {outline: '8px solid lime', outlineOffset: -8};
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>
					{
						'.blend-inset::before{content:"";display:block;width:100px;height:120px;background:red}'
					}
				</style>
				{frame === 3 ? (
					<div className="blend-inset" style={{...fill, ...edge}} />
				) : (
					<>
						<div style={fill} />
						<div
							style={{
								position: 'absolute',
								width: 100,
								height: 120,
								backgroundColor: 'red',
							}}
						/>
						<div
							style={{position: 'absolute', width: 200, height: 120, ...edge}}
						/>
					</>
				)}
			</AbsoluteFill>
		);
	}

	if (frame > 0) {
		const pattern =
			frame === 1
				? 'repeating-linear-gradient(90deg, cyan 0px 80px, magenta 80px 160px)'
				: 'linear-gradient(90deg, cyan 25%, magenta 25% 50%, cyan 50% 75%, magenta 75%)';
		return (
			<AbsoluteFill style={{flexDirection: 'row', flexWrap: 'wrap'}}>
				{['multiply', 'screen', 'overlay', 'darken'].map((mode) => (
					<div
						key={mode}
						style={{
							width: 320,
							height: 240,
							backgroundImage: pattern + ', ' + backdrop,
							backgroundBlendMode: mode + ', normal',
						}}
					/>
				))}
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{flexDirection: 'row', backgroundColor: 'orange'}}>
			{[
				{
					backgroundImage: tint + ', ' + backdrop,
					backgroundBlendMode: 'multiply, normal',
					backgroundPosition: 'center',
				},
				{
					backgroundImage: 'none, ' + tint + ', ' + backdrop,
					backgroundBlendMode: 'multiply, screen',
					backgroundColor: 'cyan',
					backgroundPosition: 'center',
				},
			].map((style) => (
				<div
					key={style.backgroundImage}
					style={{
						...style,
						width: 320,
						height: 240,
						backgroundRepeat: 'no-repeat',
					}}
				>
					<div style={{width: 24, height: 24, backgroundColor: 'white'}} />
				</div>
			))}
			<div
				style={{
					position: 'absolute',
					top: 240,
					width: 640,
					display: 'flex',
					flexWrap: 'wrap',
				}}
			>
				{[
					{backgroundClip: 'content-box, border-box'},
					{backgroundClip: 'padding-box, content-box'},
					{backgroundClip: 'border-box, padding-box'},
					{backgroundClip: 'content-box, padding-box, border-box'},
					{backgroundClip: 'content-box, padding-box', rounded: true},
					{backgroundClip: 'padding-box, content-box', rounded: true},
					{
						backgroundClip: 'padding-box, content-box, border-box',
						rounded: true,
						mode: 'screen',
					},
					{
						backgroundClip: 'content-box, padding-box, border-box',
						rounded: true,
						mode: 'screen',
					},
				].map(({backgroundClip, rounded = false, mode = 'multiply'}) => (
					<div
						key={backgroundClip + rounded}
						style={{
							width: 160,
							height: 80,
							borderRadius: rounded ? 12 : 0,
							boxSizing: 'border-box',
							border: '4px solid transparent',
							padding: '8px 14px 12px 10px',
							backgroundImage:
								tint +
								', ' +
								backdrop +
								(backgroundClip.split(',').length === 3 ? ', none' : ''),
							backgroundClip,
							backgroundOrigin: 'border-box',
							backgroundBlendMode: mode + ', normal',
							backgroundRepeat: 'no-repeat',
							backgroundPosition: 'center',
							backgroundColor: rounded ? 'transparent' : 'white',
						}}
					/>
				))}
			</div>
			<div style={{position: 'absolute', top: 400, display: 'flex'}}>
				{[
					['radial-gradient(circle, cyan 34px, magenta 34px)', 'multiply'],
					[
						'conic-gradient(red 90deg, cyan 90deg 180deg, blue 180deg 270deg, lime 270deg)',
						'screen',
					],
					['radial-gradient(ellipse, transparent 50%, black 50%)', 'overlay'],
					['conic-gradient(red 50%, blue 50%)', 'darken'],
				].map(([gradient, mode]) => (
					<div
						key={mode}
						style={{
							width: 160,
							height: 80,
							backgroundImage: gradient + ', ' + backdrop,
							backgroundPosition: 'center',
							backgroundBlendMode: mode + ', normal',
						}}
					/>
				))}
			</div>
		</AbsoluteFill>
	);
};

export const blendedBackgrounds = {
	component: BlendedBackgrounds,
	id: 'blended-backgrounds',
	width: 640,
	height: 480,
	fps: 30,
	durationInFrames: 5,
} as const;

export const gradientTitle = {
	id: 'gradient-title',
	width: 240,
	height: 64,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<h2
				style={{
					margin: 0,
					width: 240,
					height: 64,
					font: 'bold 48px/64px Arial',
					color: 'transparent',
					backgroundClip: 'text',
					backgroundImage: 'conic-gradient(red 50%, cyan 50%)',
				}}
			>
				Gradient
			</h2>
		</AbsoluteFill>
	),
} as const;
