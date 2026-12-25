import React, {useLayoutEffect, useRef} from 'react';
import {AbsoluteFill, Img, Internals, useCurrentFrame} from 'remotion';
import type {ObjectFit} from '../../drawing/calculate-object-fit';

const svg =
	'data:image/svg+xml,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="80" height="40"><path fill="red" d="M0 0h40v20H0z"/><path fill="blue" d="M40 0h40v20H40z"/><path fill="lime" d="M0 20h40v20H0z"/><path fill="yellow" d="M40 20h40v20H40z"/></svg>',
	);
export const objectPositionPng =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAAAoCAYAAABpYH0BAAAAdElEQVR4nO3QsQ3AMADDsPz/dPpBOxXWQBjaDZ57zi0XuPDe/gFAgOUCFwACLLd/ABBgucAFgADL7R8ABFgucAEgwHL7BwABlgtcAPj3xfRuPIAAAQIEGN4aCCDAdgABAgQIMLw1EECA7QACBAgQYHhroK8eVPkFhWjpRZMAAAAASUVORK5CYII=';
const cases = [
	['contain', 'left top'],
	['contain', 'right bottom'],
	['cover', '0% 100%'],
	['cover', '100% 0%'],
	['none', '10px -5px'],
	['scale-down', 'right 5px bottom 10px'],
	['fill', '10px 10px'],
	['contain', 'calc(100% - 5px) calc(50% + 10px)'],
] as const;

const Canvas: React.FC<{
	readonly style: React.CSSProperties;
	readonly alpha: number;
}> = ({style, alpha}) => {
	const ref = useRef<HTMLCanvasElement>(null);
	useLayoutEffect(() => {
		const ctx = ref.current!.getContext('2d')!;
		ctx.clearRect(0, 0, 80, 40);
		ctx.globalAlpha = alpha;
		for (const [i, color] of ['red', 'blue', 'lime', 'yellow'].entries()) {
			ctx.fillStyle = color;
			ctx.fillRect((i % 2) * 40, Math.floor(i / 2) * 20, 40, 20);
		}
	}, [alpha]);
	return <canvas ref={ref} width={80} height={40} style={style} />;
};

const Component: React.FC<{
	readonly padded: boolean;
	readonly positionCases: readonly (readonly [ObjectFit, string])[];
}> = ({positionCases, padded}) => {
	const frame = useCurrentFrame();
	if (padded && frame >= 2) {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: 'white',
					display: 'grid',
					gridTemplateColumns: 'repeat(4,120px)',
					gridTemplateRows: '240px',
				}}
			>
				{(['fill', 'cover', 'none', 'contain'] as const).map((objectFit, i) => {
					const style: React.CSSProperties = {
						width: 20,
						height: 20,
						padding:
							frame === 7 && i < 2
								? '9.5px 10.5px 10.5px 9.5px'
								: frame === 8 && i < 2
									? '10.5px 9.5px 9.5px 10.5px'
									: 10,
						border: frame >= 5 ? '4px solid rebeccapurple' : undefined,
						...(frame === 6 ? {borderWidth: '2px 4px 6px 8px'} : {}),
						backgroundClip: frame === 3 ? 'content-box' : 'border-box',
						...(frame === 4
							? {
									backgroundImage: 'url(' + objectPositionPng + ')',
									backgroundSize: '100% 100%',
									imageRendering: 'pixelated',
									backgroundRepeat: 'no-repeat',
									backgroundOrigin: 'content-box',
								}
							: {}),
						boxSizing: 'content-box',
						objectFit,
						objectPosition: i < 2 ? 'right bottom' : 'left 4px top 2px',
						zoom: [0.5, 1, 2, 4][i],
						backgroundColor: '#ddd',
					};
					return (
						<div
							key={objectFit}
							style={{
								zoom: i % 2 === 1 ? 0.5 : 1,
								display: 'flex',
								flexDirection: 'column',
								alignItems: 'flex-start',
							}}
						>
							<Img
								src={objectFit === 'fill' ? svg : objectPositionPng}
								style={style}
							/>
							<Canvas style={style} alpha={1} />
						</div>
					);
				})}
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				display: 'grid',
				gridTemplateColumns: 'repeat(8, 60px)',
				gridTemplateRows: 'repeat(3, 80px)',
			}}
		>
			{['svg', 'png', 'canvas'].flatMap((kind) =>
				positionCases.map(([objectFit, position]) => {
					const style: React.CSSProperties = {
						display: 'block',
						...(padded
							? {
									boxSizing: 'border-box' as const,
									border: '2px solid #222',
									padding: '16px 6px 20px 10px',
								}
							: {}),
						width: 60,
						height: 80,
						objectFit,
						objectPosition: position,
						backgroundColor: '#ddd',
						transform: `translate(${frame * 2}px, ${-frame}px)`,
					};
					return kind === 'canvas' ? (
						<Canvas key={kind + objectFit + position} style={style} alpha={1} />
					) : (
						<Img
							key={kind + objectFit + position}
							src={kind === 'svg' ? svg : objectPositionPng}
							style={style}
						/>
					);
				}),
			)}
		</AbsoluteFill>
	);
};

export const objectPosition = {
	component: () => <Component positionCases={cases} padded={false} />,
	id: 'object-position',
	width: 480,
	height: 240,
	fps: 25,
	durationInFrames: 2,
} as const;

export const objectPositionPadded = {
	...objectPosition,
	component: () => <Component positionCases={cases} padded />,
	id: 'object-position-padded',
	durationInFrames: 9,
};

const mathCases = [
	['contain', '50% calc(50% + min(10px, 10%))'],
	['contain', '50% clamp(5px, 50%, 40px)'],
	['cover', 'calc(50% + min(10px, 10%)) 50%'],
	['cover', 'calc(50% - max(2px, 10%)) 50%'],
	['none', 'min(10px, 10%) max(2px, 10%)'],
	['scale-down', 'calc(100% - 0.000001px) calc(100% - 0.000001px)'],
	['contain', 'calc(100% - 1e-6px) 50%'],
	['none', '1e+6px 1e-6px'],
] as const;
export const objectPositionMath = {
	...objectPosition,
	id: 'object-position-math',
	component: () => <Component positionCases={mathCases} padded={false} />,
} as const;

const PortraitCanvas = ({
	width,
	height,
	left,
	objectFit,
	objectPosition: position,
}: {
	readonly width: number | null;
	readonly height: number | null;
	readonly left: number;
	readonly objectFit: ObjectFit;
	readonly objectPosition: string | null;
}) => {
	const ref = useRef<HTMLCanvasElement>(null);
	useLayoutEffect(() => {
		const ctx = ref.current!.getContext('2d')!;
		ctx.fillStyle = 'blue';
		ctx.fillRect(0, 0, 90, 160);
		ctx.fillStyle = 'red';
		ctx.fillRect(0, 0, 90, 32);
		ctx.fillStyle = 'green';
		ctx.fillRect(0, 128, 90, 32);
		ctx.fillStyle = 'white';
		ctx.fillRect(15, 50, 60, 60);
	}, []);
	return (
		<canvas
			ref={ref}
			width={90}
			height={160}
			style={{
				position: 'absolute',
				left,
				width: width ?? 160,
				height: height ?? 200,
				objectFit,
				objectPosition: position ?? '50% 50%',
			}}
		/>
	);
};

const PortraitGrid = () => {
	const frame = useCurrentFrame();
	if (frame === 1)
		return (
			<AbsoluteFill style={{backgroundColor: 'black'}}>
				<PortraitCanvas
					objectFit="scale-down"
					left={0}
					width={79}
					height={119}
					objectPosition={null}
				/>
				<PortraitCanvas
					objectFit="scale-down"
					objectPosition="right"
					left={160}
					width={79}
					height={119}
				/>
				<PortraitCanvas
					objectFit="scale-down"
					objectPosition="bottom"
					left={320}
					width={69}
					height={151}
				/>
				<PortraitCanvas
					objectFit="scale-down"
					left={480}
					width={null}
					height={null}
					objectPosition={null}
				/>
				<PortraitCanvas
					objectFit="scale-down"
					left={640.5}
					width={79}
					height={119}
					objectPosition={null}
				/>
			</AbsoluteFill>
		);
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<PortraitCanvas
				objectFit="cover"
				left={0}
				width={null}
				height={null}
				objectPosition={null}
			/>
			<PortraitCanvas
				objectFit="cover"
				objectPosition="top"
				left={160}
				width={null}
				height={null}
			/>
			<PortraitCanvas
				objectFit="cover"
				objectPosition="bottom"
				left={320}
				width={null}
				height={null}
			/>
			<PortraitCanvas
				objectFit="contain"
				left={480}
				width={null}
				height={null}
				objectPosition={null}
			/>
			<PortraitCanvas
				objectFit="cover"
				left={640.5}
				width={null}
				height={null}
				objectPosition={null}
			/>
		</AbsoluteFill>
	);
};

export const portraitCanvasFit = {
	...objectPosition,
	id: 'portrait-canvas-fit',
	width: 802,
	height: 200,
	durationInFrames: 2,
	component: PortraitGrid,
} as const;

const HalfPixelGrid = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			{(['contain', 'cover', 'fill'] as const).map((fit, i) => (
				<Canvas
					key={fit}
					alpha={frame === 1 ? 0.5 : 1}
					style={{
						position: 'absolute',
						objectFit: fit,
						left: 9 + 96 * i,
						top: 11,
						width: 82,
						height: 82,
					}}
				/>
			))}
		</AbsoluteFill>
	);
};

export const halfPixelCanvasFit = {
	...portraitCanvasFit,
	component: HalfPixelGrid,
	id: 'half-pixel-canvas-fit',
	width: 288,
	height: 104,
	durationInFrames: 2,
} as const;

const LayeredCanvasGrid = () => {
	const offset = useCurrentFrame() ? 0 : 10;
	return (
		<AbsoluteFill style={{backgroundColor: 'black'}}>
			<div
				style={{
					opacity: 0.5,
					position: 'absolute',
					left: offset,
					top: offset,
					width: 200 - offset,
					height: 230 - offset,
				}}
			>
				<div
					style={{position: 'absolute', left: 11 - offset, top: 11 - offset}}
				>
					<PortraitCanvas
						objectFit="cover"
						left={0}
						width={null}
						height={null}
						objectPosition={null}
					/>
				</div>
			</div>
		</AbsoluteFill>
	);
};

export const layeredCanvasFit = {
	...portraitCanvasFit,
	id: 'layered-canvas-fit',
	width: 200,
	height: 230,
	component: LayeredCanvasGrid,
} as const;

// Use the same canvas class as @remotion/media without depending on a
// particular video decoder. Fine lines reveal the downsampling filter.
const ReducedVideoCanvas = () => {
	const frame = useCurrentFrame();
	const inFlow = frame === 2;
	const position = frame ? 'bottom' : 'center';
	const panels =
		frame >= 3
			? ([
					{objectFit: 'none', objectPosition: 'center'},
					{objectFit: 'none', objectPosition: '30% 70%'},
				] as const)
			: ([
					{objectFit: 'cover', objectPosition: position},
					{objectFit: 'fill', objectPosition: position},
				] as const);
	return (
		<AbsoluteFill style={{backgroundColor: 'black', flexDirection: 'row'}}>
			{/* The earlier overlay must stay above the in-flow video. */}
			{inFlow ? (
				<div
					style={{
						position: 'absolute',
						left: 0,
						width: 216,
						top: 0,
						height: 24,
						backgroundColor: 'white',
					}}
				/>
			) : null}
			{panels.map(({objectFit, objectPosition: panelPosition}, index) => (
				<canvas
					key={objectFit + panelPosition}
					ref={(node) => {
						if (!node) return;
						const context = node.getContext('2d')!;
						context.fillStyle = '#18293d';
						context.fillRect(0, 0, node.width, node.height);
						context.fillStyle = '#f7c744';
						for (let y = frame; y < node.height; y += 7)
							context.fillRect(0, y, node.width, 2);
					}}
					className={Internals.OBJECTFIT_CONTAIN_CLASS_NAME}
					width={1080}
					height={1920}
					style={{
						width: 216,
						height: 270,
						objectFit,
						objectPosition: panelPosition,
						position: inFlow && index === 0 ? 'static' : 'absolute',
						left: index * 216,
					}}
				/>
			))}
		</AbsoluteFill>
	);
};

export const reducedVideoCanvas = {
	id: 'reduced-video-canvas',
	width: 432,
	height: 270,
	fps: 30,
	durationInFrames: 5,
	component: ReducedVideoCanvas,
} as const;

const OffsetCanvas = () => {
	const frame = useCurrentFrame();
	if (frame === 6) {
		return (
			<div
				style={{
					position: 'absolute',
					inset: 0,
					padding: 17,
					background: 'white',
				}}
			>
				<canvas
					width={160}
					height={80}
					style={{
						display: 'block',
						width: 10.25,
						height: 55,
						background: 'blue',
						filter: 'drop-shadow(100px 0 0 red)',
					}}
				/>
			</div>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<canvas
				ref={(canvas) => {
					const context = canvas?.getContext('2d');
					if (!context) return;
					context.fillStyle = '#3267ac';
					context.fillRect(0, 0, 160, 80);
					context.fillStyle = '#b91d75';
					for (let x = 0; x < 160; x += 18) context.fillRect(x, 0, 9, 80);
				}}
				width={frame === 1 || frame === 3 ? 80 : 160}
				height={frame === 1 || frame === 3 ? 40 : 80}
				className={
					frame === 2 ? Internals.OBJECTFIT_CONTAIN_CLASS_NAME : undefined
				}
				style={{
					position: 'absolute',
					left: frame === 2 ? -17 : 17,
					objectFit: frame === 3 ? 'none' : frame === 2 ? 'fill' : undefined,
					top: 17,
					width: frame === 4 ? 254.25 : frame === 5 ? 254.75 : 160,
					height: frame === 4 ? 136.75 : frame === 5 ? 136.25 : 80,
					display: 'block',
				}}
			/>
		</AbsoluteFill>
	);
};

export const offsetCanvas = {
	id: 'offset-canvas',
	component: OffsetCanvas,
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 7,
};

const ObjectOverflow = () => (
	<AbsoluteFill style={{backgroundColor: 'white'}}>
		{['visible', 'visible clip', 'clip visible', 'clip'].map((overflow, i) => {
			const style: React.CSSProperties = {
				position: 'absolute',
				left: 0,
				opacity: i === 1 ? 0.8 : 1,
				width: 40,
				height: i === 0 ? 40 : 20,
				objectFit: i === 0 ? 'cover' : 'none',
				overflow,
			};
			return (
				<div
					key={overflow}
					style={{
						position: 'absolute',
						left: i * 88 + 24,
						top: i === 0 ? 0 : 10,
						width: 40,
						height: i === 0 ? 80 : 60,
						opacity: i === 2 ? 0.8 : 1,
					}}
				>
					<Img src={objectPositionPng} style={{...style, top: 0}} />
					<canvas
						ref={(node) => {
							const ctx = node?.getContext('2d');
							if (!ctx) return;
							ctx.fillStyle = '#1277cc';
							ctx.fillRect(0, 0, 80, 40);
						}}
						width={80}
						height={40}
						style={{...style, top: 40}}
					/>
				</div>
			);
		})}
	</AbsoluteFill>
);

export const objectOverflow = {
	id: 'object-overflow',
	component: ObjectOverflow,
	width: 352,
	height: 80,
	fps: 30,
	durationInFrames: 1,
};
