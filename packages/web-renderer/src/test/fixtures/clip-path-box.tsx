import {AbsoluteFill, useCurrentFrame} from 'remotion';

export const wipe =
	'shape(from 0 0, hline to 50%, vline to 100%, hline to 0, close) content-box';
const Crops = () => {
	const second = useCurrentFrame() === 1;
	return (
		<AbsoluteFill style={{backgroundColor: '#142339', flexDirection: 'row'}}>
			{[
				second ? 'padding-box' : 'content-box',
				second ? wipe : 'polygon(0 0, 100% 0, 100% 50%, 0 50%) padding-box',
			].map((clipPath, i) => (
				<div
					key={clipPath}
					style={{
						position: 'relative',
						width: 160,
						height: 160,
						boxSizing: 'border-box',
						border: '8px solid #e86161',
						padding: '12px 24px 20px 8px',
						clipPath,
					}}
				>
					<AbsoluteFill style={{backgroundColor: i ? '#ffbb40' : '#37daba'}} />
				</div>
			))}
		</AbsoluteFill>
	);
};

export const clipPathBox = {
	component: Crops,
	id: 'clip-path-box',
	width: 320,
	height: 160,
	fps: 30,
	durationInFrames: 2,
} as const;
