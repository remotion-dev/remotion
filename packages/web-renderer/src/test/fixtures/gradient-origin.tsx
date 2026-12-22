import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
	if (frame >= 35 && frame <= 38) {
		const repeats = [
			'space',
			'space no-repeat',
			'no-repeat space',
			'space repeat',
			'repeat space',
			'space space',
		];
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{repeats.map((repeat, i) => (
					<div
						key={repeat}
						style={{
							position: 'absolute',
							left: 10 + (i % 3) * 120,
							top: 10 + Math.floor(i / 3) * 120,
							width: 100,
							height: 100,
							backgroundImage:
								frame === 35
									? 'linear-gradient(red,red)'
									: 'linear-gradient(90deg,red 50%,blue 50%)',
							backgroundSize:
								i === 5
									? '60px 60px'
									: frame === 35
										? '50px 50px'
										: i === 0 || frame >= 37
											? '24px 24px'
											: '30px 30px',
							backgroundRepeat: repeat,
							backgroundPosition:
								frame === 38
									? [
											'50% 50%',
											'0 140px',
											'-80px 0',
											'0 -4px',
											'-4px 0',
											'-20px 50%',
										][i]
									: i === 0
										? '0% 0%'
										: '50% 50%',
						}}
					/>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 33 || frame === 34) {
		const angles = frame === 33 ? [60, 60, 15, 240] : [75, 80, 105, 330];
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{angles.map((angle, index) => (
					<div
						key={`${angle}-${index % 2}`}
						style={{
							position: 'absolute',
							top: index % 2 === 0 ? 10.2 : 120.7,
							left: index < 2 ? 10 : 190,
							width: 160,
							height: 100.75,
							boxSizing: 'border-box',
							border: '10px solid transparent',
							backgroundImage: `linear-gradient(${angle}deg, red, yellow, red, yellow, red)`,
						}}
					/>
				))}
			</AbsoluteFill>
		);
	}

	// Transparent borders expose the adjacent tile. The tall case also
	// crosses Chromium's picture tile area limit at 2×.
	if (frame >= 27) {
		const vertical = frame === 28;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						boxSizing: 'border-box',
						left: vertical ? 40 : -2824,
						top: vertical ? -2884 : 40,
						width: vertical ? 280 : 6008,
						height: vertical ? 6008 : 160,
						border: '4px solid transparent',
						backgroundImage: vertical
							? 'linear-gradient(180deg,red 50%,blue 50%)'
							: 'linear-gradient(90deg,red 50%,blue 50%)',
						backgroundRepeat:
							frame === 29 || frame === 31
								? 'no-repeat'
								: frame === 32
									? 'repeat-x'
									: 'repeat',
						backgroundPosition: frame >= 30 ? '2990px 0' : '0 0',
					}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 26) {
		// Turning off an overlay keeps its slot in the background lists.
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<div
					style={{
						position: 'absolute',
						left: 30,
						top: 20,
						width: 240,
						height: 160,
						padding: 20,
						backgroundImage: 'none, linear-gradient(90deg, red 50%, blue 50%)',
						backgroundClip: 'border-box, content-box',
						backgroundOrigin: 'padding-box, content-box',
						backgroundSize: '100% 100%, 80px 60px',
						backgroundRepeat: 'repeat, no-repeat',
						backgroundPosition: 'left top, right bottom',
						backgroundColor: 'yellow',
					}}
				/>
				{/* A 17px tile puts every premultiplied channel on an integer. */}
				<div
					style={{
						position: 'absolute',
						left: 10,
						top: 224,
						width: 340,
						height: 16,
						backgroundColor: 'black',
						backgroundImage: 'linear-gradient(90deg, #ff0000cc, #0000ff66)',
						backgroundSize: '17px 100%',
					}}
				>
					<div style={{width: 8, height: 8, backgroundColor: 'lime'}} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 20 && frame <= 22) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{['visible', 'hidden'].map((overflow, i) => (
					<div
						key={overflow}
						style={{
							position: 'absolute',
							left: 30,
							top: 20 + 110 * i,
							width: 60,
							height: 24,
							filter: 'brightness(1)',
							overflow,
							backgroundImage:
								'linear-gradient(yellow,yellow),linear-gradient(yellow,yellow)',
						}}
					>
						<div
							style={{
								width: 60,
								height: 24,
								backgroundColor: 'blue',
								transform: 'scale(3)',
								transformOrigin: 'top left',
								...(frame === 20
									? {boxShadow: '30px 0 black'}
									: frame === 21
										? {outline: '6px solid black'}
										: {boxShadow: 'inset 12px 0 black'}),
							}}
						/>
					</div>
				))}
			</AbsoluteFill>
		);
	}

	if ((frame >= 15 && frame <= 18) || frame >= 23) {
		const fractionalGradient =
			frame >= 18
				? 'linear-gradient(90deg, red 50%, blue 50%)'
				: 'linear-gradient(yellow,yellow)';
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<AbsoluteFill
					style={{
						translate: frame === 24 ? '0.25px -0.5px' : undefined,
					}}
				>
					{Array.from({length: 16}, (_, i) => (
						<div
							key={i}
							style={{
								position: 'absolute',
								left: 10 + 90 * (i % 4) + (i % 4) * 0.25,
								top: 10 + 60 * Math.floor(i / 4) + Math.floor(i / 4) * 0.25,
								translate:
									frame === 23
										? '0.25px'
										: frame === 25
											? 'calc(50% - 30px) 0.5px'
											: undefined,
								width: 60.375,
								height: 35.625,
								backgroundImage:
									frame === 16 || frame >= 23
										? fractionalGradient
										: 'linear-gradient(transparent,transparent),' +
											fractionalGradient,
								filter: frame === 17 ? 'brightness(1)' : undefined,
							}}
						/>
					))}
				</AbsoluteFill>
			</AbsoluteFill>
		);
	}

	if (frame === 14 || frame === 19) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				{['visible', 'hidden'].map((overflow, i) => (
					<div
						key={overflow}
						style={{
							position: 'absolute',
							left: 60 + 150 * i,
							top: 40,
							font: 'italic 64px/1 serif',
							backgroundImage:
								frame === 14
									? 'linear-gradient(transparent,transparent),linear-gradient(transparent,transparent)'
									: 'linear-gradient(transparent,transparent),linear-gradient(yellow,yellow)',
							filter: 'brightness(1)',
							overflow,
						}}
					>
						j
					</div>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 13) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', font: 'bold 40px Arial'}}>
				{['transparent', 'red'].map((backgroundColor) => (
					<div
						key={backgroundColor}
						style={{
							backgroundImage:
								'linear-gradient(transparent, transparent), none',
							backgroundClip: 'text',
							color: 'transparent',
							backgroundColor,
						}}
					>
						HELLO
					</div>
				))}
				<div
					style={{
						backgroundImage: 'linear-gradient(blue, blue), none',
						backgroundClip: 'text',
						color: 'transparent',
					}}
				>
					HELLO
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 12) {
		const red = 'linear-gradient(red, red)';
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					display: 'grid',
					gridTemplateColumns: '1fr 1fr',
					gap: 12,
					padding: 12,
				}}
			>
				{[
					red,
					red + ', ' + red,
					'linear-gradient(90deg,blue 50%,transparent 50%), ' + red,
					'linear-gradient(90deg,blue 50%,red 50%)',
				].map((backgroundImage) => (
					<div
						key={backgroundImage}
						style={{borderRadius: 32, backgroundImage}}
					/>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 11) {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					flexDirection: 'row',
					alignItems: 'center',
					justifyContent: 'space-around',
				}}
			>
				{(['visible', 'hidden'] as const).map((overflow) => (
					<div
						key={overflow}
						style={{
							width: 100,
							height: 100,
							overflow,
							filter: 'brightness(1)',
							backgroundImage:
								'linear-gradient(blue,blue),linear-gradient(green,green)',
						}}
					>
						<div
							style={{
								width: 100,
								height: 100,
								backgroundColor: 'red',
								filter: 'blur(10px)',
							}}
						/>
					</div>
				))}
			</AbsoluteFill>
		);
	}

	if (frame === 10) {
		const red = 'linear-gradient(red,red)';
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'black',
					display: 'grid',
					gridTemplateColumns: '1fr 1fr',
				}}
			>
				{[
					'opacity(0.5)',
					'opacity(25%)',
					'opacity(75%)',
					'brightness(0)',
					'invert(1)',
				].map((filter) => (
					<div
						key={filter}
						style={{backgroundImage: red + ', ' + red, filter}}
					/>
				))}
				<div style={{backgroundImage: red + ', ' + red, opacity: 0.5}} />
			</AbsoluteFill>
		);
	}

	if (frame >= 7) {
		const transparent = 'linear-gradient(transparent,transparent)';
		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#172538',
					padding: 12,
					gap: 12,
					display: 'grid',
					gridTemplateColumns: '1fr 1fr',
					gridTemplateRows: '1fr 1fr',
				}}
			>
				{[
					'border-box, padding-box',
					'padding-box, border-box',
					'content-box, padding-box',
					'border-box, content-box',
				].map((backgroundClip) => (
					<div
						key={backgroundClip}
						style={{
							backgroundClip,
							backgroundColor: '#f05',
							border: '8px solid transparent',
							padding: 10,
							position: 'relative',
							overflow: frame === 8 ? 'hidden' : 'visible',
							backgroundImage:
								frame === 9
									? 'linear-gradient(90deg,#50dec9 0 28px,transparent 28px),linear-gradient(0deg,#ffbc54 0 22px,#48e 22px)'
									: transparent + ', ' + transparent,
							backgroundOrigin: 'content-box, border-box',
							backgroundSize: '56px 100%,100% 44px',
							backgroundRepeat: 'repeat-x, repeat-y',
						}}
					>
						{frame === 8 ? (
							<div
								style={{
									position: 'absolute',
									inset: -20,
									backgroundColor: '#48e',
								}}
							/>
						) : null}
					</div>
				))}
			</AbsoluteFill>
		);
	}

	const gradient =
		'linear-gradient(90deg, #ff705c 0 36px, #47d4bd 36px 70%, #6682ff 70%)';
	return (
		<AbsoluteFill
			style={{
				padding: 12,
				display: 'grid',
				gridTemplateColumns: '1fr 1fr',
				gap: 12,
				backgroundColor: '#111c34',
			}}
		>
			{(['content-box', 'padding-box', 'border-box', 'text'] as const).map(
				(clip) => (
					<div
						key={clip}
						style={{
							border: '8px solid transparent',
							padding: '12px 16px',
							backgroundImage:
								frame >= 4
									? gradient + ', linear-gradient(transparent, transparent)'
									: gradient,
							backgroundRepeat: [
								'repeat',
								'no-repeat',
								'repeat-x',
								'repeat-y',
								'repeat-x, no-repeat',
								'repeat, no-repeat',
								'no-repeat, repeat',
							][frame],
							backgroundClip: frame === 6 ? clip + ', padding-box' : clip,
							backgroundOrigin:
								frame === 5
									? 'border-box, padding-box'
									: frame === 6
										? 'border-box, border-box'
										: clip === 'padding-box'
											? 'border-box'
											: clip === 'border-box'
												? 'content-box'
												: 'padding-box',
							font: 'bold 36px Arial',
							color: 'transparent',
							display: 'flex',
							alignItems: 'center',
						}}
					>
						{clip === 'text' ? 'HELLO' : null}
					</div>
				),
			)}
		</AbsoluteFill>
	);
};

export const gradientOrigin = {
	id: 'gradient-origin',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 39,
} as const;
