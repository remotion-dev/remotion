import {AbsoluteFill, useCurrentFrame} from 'remotion';

export const eagerSource = (frame: number, id: string) =>
	(frame === 0
		? '/nonzero-viewbox.svg'
		: '/mask-linear-gradient(red,blue).png') +
	'?slow-eager-image=' +
	id;

const Component = ({id}: {readonly id: string}) => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#ffbb40',
				alignItems: 'center',
				justifyContent: 'center',
			}}
		>
			<img
				alt=""
				width={frame === 0 ? 100 : 240}
				height={120}
				src={eagerSource(frame, id)}
			/>
		</AbsoluteFill>
	);
};

export const eagerImage = {
	component: Component,
	id: 'eager-image',
	width: 320,
	height: 160,
	durationInFrames: 2,
	fps: 30,
	defaultProps: {id: 'studio'},
} as const;
