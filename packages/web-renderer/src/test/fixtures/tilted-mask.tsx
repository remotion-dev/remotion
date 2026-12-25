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
	{
		background: 'rgba(0,0,128,0.2)',
		borderRadius: 12,
		backdropFilter: 'blur(4px)',
	},
	{background: 'linear-gradient(to right,black 40px,white 40px)'},
	{background: 'linear-gradient(to right,black 40px,white 40px)'},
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
				background:
					frame >= 21
						? 'linear-gradient(to right,black 80px,white 80px)'
						: 'white',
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
						width: frame >= 27 ? 4500 : frame >= 24 ? 80 : 32,
						height: frame >= 24 ? 48 : 32,
						backgroundColor: frame >= 21 ? 'transparent' : 'red',
						borderRadius: frame >= 24 ? 8 : 0,
						backdropFilter: frame >= 24 ? 'blur(4px)' : 'none',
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
