import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const cases: {style: CSSProperties; text: React.ReactNode}[] = [
	{
		style: {transform: 'scale(1.25)', width: 377.5, paddingLeft: 3},
		text: 'New York City',
	},
	{style: {transform: 'rotate(-5deg)'}, text: 'Remotion'},
	{style: {transform: 'translateX(0.5px)'}, text: 'New York City'},
	{style: {transform: 'rotate(-5deg)'}, text: 'New York City'},
	{style: {left: 0.25, scale: '2', transform: 'scale(0.5)'}, text: 'Remotion'},
	{style: {}, text: <span style={{paddingLeft: 14.25}}>New York City</span>},
	{style: {textRendering: 'geometricPrecision'}, text: 'New York City'},
	{
		style: {
			left: 0.25,
			width: 420,
			transform: 'rotate(-5deg)',
			WebkitTextStroke: '6px #abcdef',
		},
		text: 'MIX V 2026',
	},
	{
		style: {
			left: 0.25,
			top: 0.25,
			rotate: '45deg',
			transform: 'translateX(10%) rotate(-45deg)',
		},
		text: 'Remotion',
	},
	{
		style: {
			font: 'bold 36px/55px Arial',
			transform: 'scale(1.1)',
			width: 377.5,
			paddingLeft: 3,
		},
		text: 'Yes, we can!',
	},
	{
		style: {font: 'bold 46px/55px Arial', transform: 'scale(1.25)'},
		text: '€25.00',
	},
	{
		style: {
			width: 204.5,
			paddingLeft: 3,
			font: 'bold 32px/42px Arial',
			transform: 'scale(1.25)',
		},
		text: 'I want to see this now!',
	},
	{
		style: {font: '32px/42px monospace'},
		text: (
			<>
				שלום <span>!?</span> עולם
			</>
		),
	},
	{
		style: {
			left: 0.5,
			top: 0.5,
			font: 'bold 32px/42px Arial',
			transform: 'scale(2)',
			transformOrigin: '0 0',
			textAlign: 'left',
		},
		text: 'Remotion',
	},
	{
		style: {
			left: 0.25,
			top: 0.25,
			width: 240,
			transform: 'translateX(10%) rotate(4deg) rotate(-4deg)',
		},
		text: 'Remotion',
	},
];
const Caption = () => {
	const frame = useCurrentFrame();
	if (frame >= cases.length) {
		const scaled = frame === cases.length;
		return (
			<AbsoluteFill style={{backgroundColor: '#345672'}}>
				<div
					style={{
						position: 'relative',
						width: 100,
						left: scaled ? 0.4 : 0.25,
						transform: scaled ? 'scale(2)' : 'translateX(10%) rotateY(0deg)',
						transformOrigin: '0 0',
					}}
				>
					<div
						style={{
							position: 'relative',
							width: 240,
							top: 0.5,
							translate: scaled ? '0 0.4px' : 'none',
							font: 'bold 32px/36px Arial',
							color: 'white',
						}}
					>
						Remotion
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	const {style, text} = cases[frame];
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#345672',
				justifyContent: 'center',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					transform: frame === 2 ? 'rotate(4deg)' : 'none',
					padding: frame === 2 || frame === 3 ? 8.25 : 0,
					translate: frame === 3 ? '0.25px 0' : 'none',
					...(frame === 13
						? {position: 'absolute', inset: 0, translate: '0.4px 0.4px'}
						: {}),
				}}
			>
				<div
					style={{
						position: 'relative',
						color: 'white',
						font: 'bold 48px/55px Arial',
						textAlign: 'center',
						...style,
					}}
				>
					{text}
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const transformedCaption = {
	component: Caption,
	id: 'transformed-caption',
	width: 500,
	height: 180,
	fps: 30,
	durationInFrames: cases.length + 2,
} as const;
