import {useCurrentFrame} from 'remotion';
import {rasterMask} from './mask-image-url-sizing';

const gradient = 'linear-gradient(to right,black 50%,transparent 50%)';
const boxes: React.CSSProperties = {
	boxSizing: 'border-box',
	border: '6px solid lime',
	padding: 8,
};
const cases: React.CSSProperties[] = [
	{},
	{outline: '0px solid transparent'},
	{...boxes, maskClip: 'padding-box'},
	{...boxes, maskClip: 'content-box'},
	{maskImage: 'url("' + rasterMask + '")', maskSize: '160px 80px'},
	{
		maskImage: gradient + ',linear-gradient(transparent,transparent)',
		maskClip: 'content-box, border-box',
	},
	{maskClip: 'no-clip'},
];

const TiltedMask = () => {
	const frame = useCurrentFrame();
	// Each triplet ends with a control without the distant child.
	const variant = cases[Math.floor(frame / 3)];
	return (
		<div
			style={{
				position: 'relative',
				width: 320,
				height: 180,
				background: 'white',
				perspective: 600,
				perspectiveOrigin: '0 0',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 24,
					top: 16,
					width: frame === 4 ? 0 : 160,
					height: frame === 3 ? 'auto' : 80,
					display: frame === 5 ? 'none' : 'block',
					background: 'navy',
					transformOrigin: '0 0',
					transform: 'translateZ(150px) rotateY(28deg)',
					maskImage: gradient,
					...variant,
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 16,
						top: 16,
						width: 32,
						height: 32,
						backgroundColor: 'red',
					}}
				/>
				{variant.maskClip === 'no-clip' ? (
					<div
						style={{
							position: 'absolute',
							left: 166,
							top: 16,
							width: 32,
							height: 32,
							backgroundColor: 'lime',
						}}
					/>
				) : null}
				{frame % 3 === 2 ? null : (
					<div
						style={{
							position: 'absolute',
							left: frame % 3 === 1 ? -17920 : 17920,
							top: 0,
							width: 32,
							height: 32,
							backgroundColor: 'orange',
						}}
					/>
				)}
			</div>
		</div>
	);
};

export const tiltedMask = {
	id: 'tilted-mask',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: cases.length * 3,
	component: TiltedMask,
} as const;
