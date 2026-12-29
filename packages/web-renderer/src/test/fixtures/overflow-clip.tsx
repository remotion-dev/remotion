import {AbsoluteFill, useCurrentFrame} from 'remotion';

const OverflowClip: React.FC = () => {
	const frame = useCurrentFrame();
	if (frame === 32) {
		return (
			<AbsoluteFill style={{backgroundColor: '#14213a'}}>
				{(['clip hidden', 'hidden clip'] as const).map((overflow, i) => (
					<div
						key={overflow}
						style={{
							position: 'absolute',
							left: 14 + i * 156,
							top: 30,
							width: 96,
							height: 72,
							border: '4px solid white',
							overflow,
							overflowClipMargin: '12px',
						}}
					>
						<div style={{width: 136, height: 44, backgroundColor: '#efb817'}} />
						<div style={{width: 136, height: 76, backgroundColor: '#22aadd'}} />
					</div>
				))}
			</AbsoluteFill>
		);
	}

	if (frame >= 29) {
		return (
			<AbsoluteFill style={{backgroundColor: '#14213a'}}>
				<div
					ref={(node) => {
						if (node) {
							node.scrollLeft = 24;
							node.scrollTop = 32;
						}
					}}
					style={{
						position: 'absolute',
						left: 56,
						top: 34,
						width: 180,
						height: 100,
						overflow:
							frame === 29 ? 'auto' : frame === 30 ? 'scroll' : 'hidden auto',
						scrollbarWidth: 'none',
						border: '4px solid white',
					}}
				>
					<div style={{width: 260, height: 70, backgroundColor: '#efb817'}} />
					<div style={{width: 260, height: 120, backgroundColor: '#22aadd'}} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 19 && frame <= 26) {
		const painted = frame >= 23;
		const outside = (
			<div
				style={{
					position: frame % 2 ? 'absolute' : 'fixed',
					left: 10,
					top: 5,
					width: 30,
					height: 30,
				}}
			>
				<div style={{width: 30, height: 30, backgroundColor: 'red'}} />
			</div>
		);
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						marginLeft: 80,
						marginTop: 30,
						width: 120,
						height: 90,
						overflowX: frame === 21 || frame === 25 ? 'visible' : 'clip',
						overflowY: frame === 22 || frame === 24 ? 'visible' : 'clip',
						overflowClipMargin: frame === 20 ? '8px' : undefined,
					}}
				>
					{frame === 19 ? outside : null}
					<div
						style={{
							display: frame === 21 ? 'contents' : 'block',
							marginLeft: painted ? -20 : 0,
							width: painted ? 160 : undefined,
							height: painted ? 130 : undefined,
							backgroundColor: painted ? 'orange' : undefined,
							border: frame === 24 ? '6px solid black' : undefined,
							boxShadow: frame === 25 ? '10px 0 green' : undefined,
							overflow: frame === 26 ? 'clip' : undefined,
						}}
					>
						<div
							style={{
								position: 'relative',
								left: painted ? 30 : -20,
								top: painted ? 10 : -20,
								width: painted ? 100 : 160,
								height: painted ? 30 : 130,
								backgroundColor: painted ? 'purple' : 'orange',
								opacity: frame === 22 ? 0.5 : 1,
							}}
						/>
						{frame !== 19 ? outside : null}
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 17 || frame === 18) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 100,
						top: 50,
						width: 120,
						height: 80,
						filter: 'blur(4px)',
					}}
				>
					<div
						style={{
							position: 'relative',
							width: 120,
							height: 80,
							overflow: 'clip',
						}}
					>
						<div
							style={{
								width: frame === 17 ? 120 : 240,
								height: frame === 17 ? 80 : 160,
								backgroundColor: 'orange',
							}}
						/>
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 12) {
		const query = frame === 12 || frame === 13;
		const rounded = frame === 16;
		const fills = frame === 14;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: query ? 'static' : 'relative',
						containerType: query ? 'inline-size' : undefined,
						marginLeft: 100,
						marginTop: 50,
						width: 120,
						height: 80,
						boxSizing: 'border-box',
						overflowX: frame === 28 ? 'visible' : 'clip',
						overflowY: frame === 27 ? 'visible' : 'clip',
						filter: !query && !rounded ? 'blur(4px)' : undefined,
						border: rounded ? '5px solid transparent' : undefined,
						borderRadius: rounded ? 1 : 0,
						overflowClipMargin: rounded ? '40px' : undefined,
					}}
				>
					<div
						style={{
							position: frame === 12 ? 'fixed' : 'absolute',
							left: fills ? 0 : -40,
							top: fills ? 0 : -40,
							width: fills ? 120 : 200,
							height: fills ? 80 : 160,
							backgroundColor: 'orange',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	const horizontal = frame === 1 || frame === 7;
	const vertical = frame === 2 || frame === 8;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: frame === 9 || frame === 10 ? 'static' : 'relative',
					marginLeft: 80,
					marginTop: 40,
					width: 120,
					height: 90,
					boxSizing: 'border-box',
					backgroundColor: '#176bdd',
					overflowX: vertical ? 'visible' : 'clip',
					overflowY: horizontal ? 'visible' : 'clip',
					border: frame === 3 || frame === 6 ? '5px solid black' : undefined,
					padding: frame === 5 ? 10 : 0,
					overflowClipMargin:
						frame === 4
							? '8px'
							: frame === 5
								? 'content-box'
								: frame === 6
									? 'border-box'
									: undefined,
					transform: frame === 7 || frame === 8 ? 'rotate(90deg)' : undefined,
				}}
			>
				<div
					style={{
						position:
							frame === 10 ? 'relative' : frame === 11 ? 'fixed' : 'absolute',
						left: -20,
						top: -20,
						width: 160,
						height: 130,
						backgroundColor: '#f39c20',
					}}
				/>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 250,
					top: 135,
					width: 40,
					height: 16,
					backgroundColor: '#176bdd',
				}}
			/>
		</AbsoluteFill>
	);
};

export const overflowClip = {
	component: OverflowClip,
	id: 'overflow-clip',
	width: 320,
	height: 180,
	durationInFrames: 33,
	fps: 30,
} as const;

const ScaledOverflow: React.FC = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					left: 48,
					top: 27,
					width: 224,
					height: 126,
					transform:
						'scale(' + (frame === 4 ? 1.18 : 1 + (frame % 4) * 0.09) + ')',
					overflow: frame % 2 ? 'hidden' : 'clip',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: frame < 4 ? -10 : 0,
						backgroundColor: frame < 8 ? '#2255ae' : '#2255ae88',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: -224,
						...(frame === 4
							? {
									offsetPath: "path('M 0 15 L 288 15')",
									offsetDistance: '100%',
									offsetAnchor: '0 0',
									offsetRotate: '0deg',
								}
							: {}),
						top: 0,
						width: frame === 4 ? 32 : 224,
						height: frame === 4 ? 32 : 126,
						backgroundColor: '#fd3067',
					}}
				/>
			</div>
			{frame === 0 || frame === 8 ? (
				// Exercise translation and downscaling above the 1x control.
				<div
					style={{
						position: 'absolute',
						left: 48,
						top: 4,
						width: 224,
						height: 18,
						transform:
							frame === 0 ? 'translate(0.25px, 0.75px)' : 'scale(0.87)',
						overflow: frame === 0 ? 'hidden' : 'clip',
					}}
				>
					<div
						style={{
							position: 'absolute',
							inset: -6,
							backgroundColor: frame === 0 ? '#2255ae' : '#2255ae88',
						}}
					/>
				</div>
			) : null}
		</AbsoluteFill>
	);
};

export const scaledOverflow = {
	id: 'scaled-overflow',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 12,
	component: ScaledOverflow,
};

const PaintContainment = () => {
	const frame = useCurrentFrame();
	const contain = [
		'layout',
		'paint',
		'content',
		'strict',
		'layout paint',
		'paint',
		'none',
		'paint',
		'paint',
	][frame];
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#243b5e',
				perspective: frame === 8 ? 600 : undefined,
			}}
		>
			<div
				style={{
					position: 'absolute',
					inset: '18px 32px',
					border: '4px solid white',
					backgroundColor: '#ff5588',
					contain,
					transformStyle: frame === 8 ? 'preserve-3d' : undefined,
					contentVisibility: frame === 6 ? 'auto' : undefined,
					overflowClipMargin: frame === 5 ? '3px' : undefined,
					transform: frame === 7 ? 'translateX(12px)' : undefined,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 12,
						backgroundColor: '#162040',
						color: 'white',
						font: 'bold 24px/28px Arial',
						textAlign: 'right',
						contain,
						contentVisibility: frame === 6 ? 'auto' : undefined,
					}}
				>
					Hello world
				</div>
				<div
					style={{
						position: frame === 4 || frame === 6 ? 'fixed' : 'absolute',
						transform: frame === 8 ? 'translateZ(120px)' : undefined,
						left: -24,
						top: -12,
						width: 56,
						height: 92,
						backgroundColor: '#ffca23',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const paintContainment = {
	component: PaintContainment,
	id: 'paint-containment',
	width: 192,
	height: 108,
	durationInFrames: 9,
	fps: 30,
} as const;
