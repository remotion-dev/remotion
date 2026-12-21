import {useCurrentFrame} from 'remotion';

export const fractionalCard = (
	mode:
		| 'isolated-gradient'
		| 'isolated-text'
		| 'isolated-span'
		| 'perspective'
		| 'orthographic'
		| 'translated'
		| 'nested'
		| 'nested-zoom'
		| 'nested-shear-transform'
		| 'nested-shear-translate'
		| 'viewport-zoom'
		| 'viewport-zoom-y'
		| 'nested-span'
		| 'nested-crossing'
		| 'nested-translucent'
		| 'nested-opacity-transform'
		| 'nested-perspective'
		| 'nested-opacity'
		| 'nested-translate'
		| 'nested-transform'
		| 'nested-opacity-parent'
		| 'nested-opacity-child'
		| 'nested-edge-span'
		| 'nested-edge-translate'
		| 'nested-edge-transform',
) => {
	const Card = () => {
		const vertical = mode === 'viewport-zoom-y';
		const offset = [0, 0.375, -0.5, 0.5][useCurrentFrame()];
		if (mode.startsWith('viewport-zoom'))
			return (
				<div
					style={{
						position: 'absolute',
						left: -30 + offset,
						top: -30 + offset,
						width: 221,
						height: 221,
						transform: vertical
							? 'matrix3d(1.5,0,0,0,0,1.5,0.5,0,0,0,1,0,0,0,0,1)'
							: 'matrix3d(1.5,0,0.5,0,0,1.5,0,0,0,0,1,0,0,0,0,1)',
						transformOrigin: '0 0',
						backgroundImage: vertical
							? 'linear-gradient(red 20%,blue 20%)'
							: 'linear-gradient(90deg,red 20%,blue 20%)',
					}}
				/>
			);
		if (mode.startsWith('isolated-'))
			return (
				<div
					style={{
						position: 'absolute',
						left: 30 + offset,
						top: 36 + offset,
						width: 100,
						height: 100,
						opacity: 0.8,
						backgroundImage: 'linear-gradient(orange,blue)',
						transform: 'perspective(450px) rotateY(25deg)',
					}}
				>
					{mode === 'isolated-text' ? (
						'Title'
					) : mode === 'isolated-span' ? (
						<span>Title</span>
					) : null}
				</div>
			);
		const edge = mode.startsWith('nested-edge');
		const edgeSpan = mode === 'nested-edge-span';
		const Child = edgeSpan || mode === 'nested-span' ? 'span' : 'div';

		// The first frame uses the snapped child position as a control. A steep
		// tilt and parent scale expose the remaining sliver at the viewport edge.
		const child = (
			<Child
				style={{
					position: 'absolute',
					left: edgeSpan ? (offset === 0 ? 30 : 29.5) : edge ? 29 : 30,
					top: 20,
					width: edgeSpan ? 40 : edge ? 4 : 160,
					translate: mode === 'nested-opacity-child' ? '0 0.25px' : undefined,
					transformOrigin: edge ? 'left center' : undefined,
					height: 48,
					backgroundColor: 'white',
					backgroundImage:
						mode === 'nested-zoom'
							? 'linear-gradient(90deg, red 50%, blue 50%)'
							: undefined,
					transform:
						mode === 'nested-zoom'
							? 'matrix3d(1.5,0,0.5,0,0,1.5,0,0,0,0,1,0,0,0,0,1)'
							: edge
								? edgeSpan
									? 'perspective(360px) rotateY(89.3deg)'
									: 'rotateY(80deg)'
								: mode === 'nested-perspective' || mode === 'nested-span'
									? 'perspective(360px) rotateY(25deg)'
									: mode.startsWith('nested')
										? 'rotateX(25deg)'
										: undefined,
				}}
			/>
		);

		return (
			<div style={{position: 'absolute', inset: 0, backgroundColor: '#ed9043'}}>
				<div
					style={{
						position: 'absolute',
						left: edgeSpan ? -30 + offset : edge ? -29.625 : 30 + offset,
						top: 36 + offset,
						width: 220,
						height: 88,
						borderRadius: 16,
						backgroundColor: '#172034',
						color: 'white',
						font: 'bold 28px/88px Arial',
						textAlign: 'center',
						translate:
							mode === 'nested-edge-translate'
								? '0.375px 0'
								: mode === 'nested-translate'
									? '0px 0.5px'
									: mode === 'translated'
										? '0.25px 0.5px'
										: undefined,
						transform:
							mode === 'nested-edge-transform'
								? 'translateX(0.375px) rotateX(25deg)'
								: mode === 'nested-transform'
									? 'translateY(0.5px) rotateX(25deg)'
									: mode === 'orthographic' ||
										  (mode.startsWith('nested') &&
												mode !== 'nested-perspective' &&
												mode !== 'nested-span')
										? 'rotateX(25deg)'
										: 'perspective(450px) rotateY(25deg)',
					}}
				>
					{mode === 'nested-shear-transform' ||
					mode === 'nested-shear-translate' ? (
						<div
							style={{
								position: 'absolute',
								left: 30,
								top: 20,
								width: 160,
								height: 48,
								backgroundColor: 'rgba(255,255,255,0.5)',
								translate:
									mode === 'nested-shear-translate' ? '0.5px 0' : undefined,
								transform:
									(mode === 'nested-shear-transform'
										? 'translateX(0.5px) '
										: '') + 'matrix3d(1,0,0.5,0,0,1,0,0,0,0,1,0,0,0,0,1)',
							}}
						/>
					) : edgeSpan ? (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								transform: 'scaleX(4)',
								transformOrigin: '30px 0',
								transformStyle: 'preserve-3d',
							}}
						>
							{child}
						</div>
					) : mode === 'perspective' ? (
						'Title card'
					) : mode === 'nested-crossing' || mode === 'nested-translucent' ? (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								transformStyle: 'preserve-3d',
								translate: '0.75px 0',
							}}
						>
							{[-30, 30].map((angle) => (
								<div
									key={angle}
									style={{
										position: 'absolute',
										left: 30,
										top: 20,
										width: 80,
										height: 48,
										transform: 'rotateY(' + angle + 'deg)',
										backgroundColor: angle > 0 ? 'red' : 'blue',
										opacity:
											angle > 0 && mode === 'nested-translucent' ? 0.5 : 1,
									}}
								/>
							))}
						</div>
					) : mode.startsWith('nested-opacity') ? (
						<div
							style={{
								position: 'absolute',
								inset: 0,
								opacity: 0.8,
								transform:
									mode === 'nested-opacity-transform'
										? 'translateY(0.25px)'
										: undefined,
								translate:
									mode === 'nested-opacity-parent' ? '0 0.25px' : undefined,
							}}
						>
							{child}
						</div>
					) : (
						child
					)}
				</div>
			</div>
		);
	};

	return {
		id: 'fractional-card-' + mode,
		width: mode.startsWith('viewport-zoom') ? 100 : 280,
		height: mode.startsWith('viewport-zoom') ? 100 : 160,
		fps: 30,
		durationInFrames: 4,
		component: Card,
	};
};

export const flattenedSolid = (
	vertical: boolean,
	size: number,
	offset: number,
	paint: 'white' | 'black' | 'filtered',
) => ({
	id: `flattened-${vertical ? 'column' : 'row'}-${size}-${offset * 8}`,
	width: 100,
	height: 100,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				backgroundColor: '#172034',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 20 + offset,
					top: 20 + offset,
					width: 120,
					height: 120,
					filter: paint === 'white' ? undefined : 'brightness(0)',
					translate:
						offset === 0 ? undefined : vertical ? '0.375px 0' : '0 0.375px',
					transform: vertical ? 'rotateX(25deg)' : 'rotateY(25deg)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 30,
						top: 30,
						width: vertical ? size : 48,
						height: vertical ? 48 : size,
						backgroundColor: paint === 'black' ? 'black' : 'white',
						transformOrigin: 'left top',
						transform: vertical ? 'rotateY(80deg)' : 'rotateX(80deg)',
					}}
				/>
			</div>
		</div>
	),
});
