import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
				backgroundColor: 'white',
			}}
		>
			<div
				style={{
					fontSize: 8,
					fontFamily: 'Arial',
					color: 'black',
					padding: 5,
					backgroundColor: '#f0f0f0',
					borderRadius: 3,
					transform: 'translateZ(1px) rotateY(45deg) rotateX(45deg)',
				}}
			>
				Precompose Test
			</div>
		</AbsoluteFill>
	);
};

export const scalePrecomposeFixture = {
	component: Component,
	id: 'scale-precompose-test',
	width: 80,
	height: 80,
	fps: 30,
	durationInFrames: 1,
} as const;

const ScaledFade = ({
	integral,
	translate,
	inherited,
	direct,
}: {
	readonly integral: boolean;
	readonly direct: boolean;
	readonly inherited: boolean;
	readonly translate: string;
}) => {
	const frame = useCurrentFrame();
	const offset = [0, 0.25, 0.5, 0.75][frame % 4];
	const position = integral ? Math.round(offset) : offset;
	const caption = (
		<div
			style={{
				position: 'absolute',
				left: 28 + (frame < 4 ? position : 0),
				top: 16 + (frame < 4 ? 0 : position),
				width: 48,
				height: 24,
				opacity: 0.8,
				transform: 'scale(2)',
				translate: inherited || direct ? 'none' : translate,
				font: 'bold 20px/24px Arial',
				color: 'white',
			}}
		>
			<span>Hi</span>
		</div>
	);
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			{direct ? (
				<AbsoluteFill style={{translate}}>{caption}</AbsoluteFill>
			) : inherited ? (
				<AbsoluteFill style={{translate}}>
					<AbsoluteFill style={{opacity: 0.8}}>{caption}</AbsoluteFill>
				</AbsoluteFill>
			) : (
				caption
			)}
		</AbsoluteFill>
	);
};

export const scaledFade = {
	component: ScaledFade,
	defaultProps: {
		integral: false,
		translate: 'none',
		inherited: false,
		direct: false,
	},
	id: 'scaled-fade',
	width: 104,
	height: 56,
	fps: 30,
	durationInFrames: 8,
} as const;
