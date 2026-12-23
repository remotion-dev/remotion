import {useMemo} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const GradientLayers = () => {
	const frame = useCurrentFrame();
	const stripes = useMemo(() => {
		const canvas = document.createElement('canvas');
		canvas.width = 160;
		canvas.height = 90;
		const ctx = canvas.getContext('2d')!;
		ctx.fillStyle = '#123075';
		ctx.fillRect(0, 0, 160, 90);
		ctx.fillStyle = '#0ca799';
		for (let i = 0; i < 160; i += 16) ctx.fillRect(i, 0, 8, 90);
		return canvas.toDataURL();
	}, []);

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
					backgroundImage: `conic-gradient(at ${x}% 50%, #ffba35 35%, #162651 0deg)`,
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
	durationInFrames: 2,
} as const;
