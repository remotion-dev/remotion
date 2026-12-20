import {AbsoluteFill} from 'remotion';

export const roundedInsets = {
	id: 'rounded-insets',
	width: 480,
	height: 360,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{[
				'inset(8px round 24px)',
				'inset(8px round 25%)',
				'inset(8px round 16px / 8px)',
				'inset(8px round 4px 8px 12px 16px)',
				'inset(8px round 999px)',
				'inset(8px round 12px 4px)',
				'inset(8px round 8px)',
				'inset(8px round 25% 25%)',
				'inset(8px round 32px)',
			].map((clipPath, index) => (
				<div
					key={clipPath}
					style={{
						position: 'absolute',
						left: (index % 3) * 160 + 16,
						top: Math.floor(index / 3) * 120 + 20,
						width: 128,
						height: 80,
						clipPath,
						backgroundColor: index >= 5 ? 'transparent' : '#264ee7',
					}}
				>
					{index === 5 ? (
						<AbsoluteFill style={{backgroundColor: 'blue'}} />
					) : null}
					{index === 6 ? (
						<AbsoluteFill style={{backgroundColor: '#264ee7'}} />
					) : null}
					{index === 7 ? (
						<AbsoluteFill style={{backgroundColor: 'rgba(0,0,255,0.5)'}} />
					) : null}
					{index === 8 ? (
						<>
							<AbsoluteFill style={{backgroundColor: 'red'}} />
							<AbsoluteFill style={{backgroundColor: 'blue', left: 64}} />
						</>
					) : null}
				</div>
			))}
		</AbsoluteFill>
	),
} as const;

export const flattenedInset = {
	id: 'flattened-inset',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<AbsoluteFill
				style={{
					transformStyle: 'preserve-3d',
					clipPath: 'inset(8px round 16px)',
				}}
			>
				<AbsoluteFill
					style={{backgroundColor: 'red', transform: 'translateZ(20px)'}}
				/>
				<AbsoluteFill
					style={{backgroundColor: 'blue', transform: 'translateZ(0px)'}}
				/>
			</AbsoluteFill>
		</AbsoluteFill>
	),
} as const;

export const layeredInset = {
	id: 'layered-inset',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{'.rounded-inset-hidden {visibility: hidden}'}</style>
			<div
				style={{
					position: 'absolute',
					left: 16,
					top: 40,
					width: 128,
					height: 80,
					clipPath: 'inset(8px round 25%)',
				}}
			>
				<AbsoluteFill
					style={{
						backgroundImage:
							'linear-gradient(orange, transparent), radial-gradient(blue, green)',
					}}
				/>
				<AbsoluteFill
					style={{
						backgroundColor: '#264ee7',
						translate: '64px',
						mixBlendMode: 'multiply',
						filter: 'invert(1)',
						maskImage: 'linear-gradient(transparent, black)',
					}}
				/>
				<AbsoluteFill
					className="rounded-inset-hidden"
					style={{backgroundColor: 'red'}}
				/>
			</div>
		</AbsoluteFill>
	),
} as const;

export const transformedInset = {
	id: 'transformed-inset',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 16,
					top: 40,
					width: 128,
					height: 80,
					clipPath: 'inset(8px round 25%)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						left: 3.25,
						top: -1.75,
						backgroundColor: '#264ee7',
						transformOrigin: '19% 61%',
						transform: 'translate(10%, 5%) skew(25deg)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						left: 3.25,
						top: -1.75,
						backgroundColor: 'orange',
						transformOrigin: '0 0',
						rotate: '45deg',
						scale: '0.75',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
} as const;

export const hiddenInsetBackface = {
	id: 'hidden-inset-backface',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<AbsoluteFill style={{clipPath: 'inset(8px round 25%)'}}>
				<AbsoluteFill
					style={{
						backgroundColor: 'red',
						transform: 'rotateY(180deg)',
						backfaceVisibility: 'hidden',
					}}
				/>
			</AbsoluteFill>
		</AbsoluteFill>
	),
} as const;

export const nestedInset = {
	id: 'nested-inset',
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 16,
					top: 40,
					width: 128,
					height: 80,
					clipPath: 'inset(8px round 25%)',
				}}
			>
				<div
					style={{position: 'absolute', inset: 0, backgroundColor: '#264ee7'}}
				>
					<div style={{height: 20, backgroundColor: 'orange'}} />
					<div
						style={{
							fontFamily: 'Inset Bangers',
							fontSize: 24,
							color: 'white',
							textAlign: 'center',
						}}
					>
						Hello
					</div>
				</div>
			</div>
		</AbsoluteFill>
	),
} as const;

export const projectedInsets = [
	{
		id: 'projected-circular-inset',
		clipPath: 'inset(8px round 8px)',
		transform: 'translate3d(-4px,5px,20px) rotateY(55deg)',
	},
	{
		id: 'projected-elliptical-inset',
		clipPath: 'inset(8px round 25%)',
		transform: 'rotateY(33deg)',
	},
].map(({id, clipPath, transform}) => ({
	id,
	width: 160,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 16,
					top: 40,
					width: 128,
					height: 80,
					clipPath,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						left: 3.25,
						top: -1.75,
						backgroundColor: '#264ee7',
						transform,
					}}
				/>
			</div>
		</AbsoluteFill>
	),
}));
