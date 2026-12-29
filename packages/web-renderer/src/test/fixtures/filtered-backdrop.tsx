import {useCurrentFrame} from 'remotion';

const FilteredBackdrop = () => {
	const frame = useCurrentFrame();
	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				filter: 'brightness(0.8)',
				background: 'red',
			}}
		>
			<div
				style={{position: 'absolute', inset: '0 34px', background: 'blue'}}
			/>
			<div
				style={{
					position: 'absolute',
					inset: 10,
					backdropFilter: frame === 0 ? 'blur(4px)' : 'invert(1)',
				}}
			/>
		</div>
	);
};

export const filteredBackdrop = {
	id: 'FilteredBackdrop',
	width: 110,
	height: 80,
	fps: 30,
	durationInFrames: 2,
	component: FilteredBackdrop,
};
