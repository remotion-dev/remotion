import {AbsoluteFill, useCurrentFrame} from 'remotion';

const box = {
	position: 'absolute',
	width: 80,
	height: 80,
	top: 8,
	backgroundColor: 'red',
} as const;

const VisibilityScene = () => {
	const hidden = useCurrentFrame() === 0 ? 'hide-plane' : '';
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.hide-plane { visibility: hidden !important } .reveal-plane { visibility: visible }'
				}
			</style>
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 96,
					height: 96,
					transformStyle: 'preserve-3d',
				}}
			>
				<div
					className={hidden}
					style={{...box, left: 8, transform: 'translateZ(10px)'}}
				/>
			</div>
			<div
				className={hidden}
				style={{...box, left: 104, visibility: 'visible'}}
			/>
			<div className={hidden} style={{...box, left: 200}}>
				<div style={{height: 56, background: 'green'}}>
					<div
						className="reveal-plane"
						style={{width: 32, height: 32, background: 'blue'}}
					/>
				</div>
			</div>
			<svg
				className={hidden}
				style={{position: 'absolute', left: 296, top: 8}}
				width={80}
				height={80}
			>
				<rect width={80} height={80} fill="red" />
				<rect className="reveal-plane" width={36} height={36} fill="blue" />
			</svg>
			<div className="hide-plane" style={{...box, left: 392}}>
				Hidden text
			</div>
		</AbsoluteFill>
	);
};

export const stylesheetVisibility = {
	id: 'stylesheet-visibility',
	width: 480,
	height: 96,
	fps: 30,
	durationInFrames: 2,
	component: VisibilityScene,
} as const;

export const hiddenOpacityGroup = {
	id: 'hidden-opacity-group',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.hide-plane { visibility:hidden } .reveal-plane { visibility:visible }'
				}
			</style>
			<div className="hide-plane" style={{...box, left: 8, opacity: 0.4}}>
				<div style={{height: 56, background: 'green'}}>
					<div
						className="reveal-plane"
						style={{width: 32, height: 32, background: 'blue'}}
					/>
				</div>
			</div>
		</AbsoluteFill>
	),
} as const;
