import {AbsoluteFill, useCurrentFrame} from 'remotion';

// A 16 × 8 image: opaque black on the left, transparent black on the right. Using black also
// verifies that raster masks use alpha, rather than luminance.
export const rasterMask =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAICAYAAADwdn+XAAAAFUlEQVR4nGNgYGD4TwATBKMGDHkDAGFkP8G/9aiCAAAAAElFTkSuQmCC';

const styles: React.CSSProperties[] = [
	{maskSize: '40px 20px', maskRepeat: 'repeat'},
	{maskSize: '40px 20px', maskRepeat: 'repeat-x'},
	{maskSize: '40px 20px', maskRepeat: 'repeat-y'},
	{maskSize: '40px 20px', maskRepeat: 'no-repeat'},
	{maskSize: 'contain', maskRepeat: 'no-repeat'},
	{maskSize: 'cover', maskRepeat: 'no-repeat'},
	{maskSize: '50% auto', maskRepeat: 'repeat'},
	{maskSize: 'auto 20px', maskRepeat: 'repeat'},
];

const Component: React.FC = () => (
	<AbsoluteFill
		style={{
			backgroundColor: '#eee',
			padding: 20,
			display: 'grid',
			gridTemplateColumns: 'repeat(4, 100px)',
			gridTemplateRows: 'repeat(2, 60px)',
			gap: 20,
		}}
	>
		{styles.map((style) => (
			<div
				key={`${style.maskSize}:${style.maskRepeat}`}
				style={{
					...style,
					width: 100,
					height: 60,
					backgroundColor: '#e5484d',
					maskImage: `url("${rasterMask}")`,
					maskPosition: '0% 0%',
				}}
			/>
		))}
	</AbsoluteFill>
);

export const maskImageUrlSizing = {
	component: Component,
	durationInFrames: 1,
	fps: 25,
	height: 180,
	id: 'mask-image-url-sizing',
	width: 500,
} as const;

const repeats = [
	'round',
	'space',
	'round no-repeat',
	'no-repeat round',
	'space round',
	'round space',
	'repeat round',
	'space repeat',
	'repeat-x',
	'repeat-y',
];
const unevenSizes = ['auto', '20px 20px', '30% auto', 'auto 12px'];
const alignedSizes = ['auto', '16px 8px', '50% 16px', 'auto 16px'];

const RasterMaskTiles: React.FC = () => {
	const frame = useCurrentFrame();
	const layered = frame % 2 === 1;
	const aligned = frame >= 2;
	const sizes = aligned ? alignedSizes : unevenSizes;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{repeats.map((maskRepeat, row) =>
				sizes.map((size, column) => (
					<div
						key={maskRepeat + size}
						style={{
							position: 'absolute',
							left: column * 100 + 4,
							top: row * 40 + 2,
							width: aligned ? 96 : 87,
							height: aligned ? 32 : 35,
							backgroundColor: 'black',
							maskImage:
								'url("' +
								rasterMask +
								'")' +
								(layered
									? ', linear-gradient(90deg,black 50%,transparent 50%)'
									: ''),
							maskSize: layered ? size + ', 100% 100%' : size,
							maskRepeat: layered ? maskRepeat + ', no-repeat' : maskRepeat,
							maskPosition: 'center',
							maskComposite: layered ? 'intersect' : 'add',
						}}
					/>
				)),
			)}
		</AbsoluteFill>
	);
};

export const rasterMaskTiles = {
	id: 'raster-mask-tiles',
	width: 400,
	height: repeats.length * 40,
	durationInFrames: 4,
	fps: 30,
	component: RasterMaskTiles,
} as const;

const unclippedRepeats = [
	'repeat',
	'no-repeat',
	'repeat-x',
	'repeat-y',
	'round',
	'space',
];
const UnclippedRasterMask = () => {
	const frame = useCurrentFrame();
	const layered = frame >= unclippedRepeats.length;
	const url = 'url("' + rasterMask + '")';
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 32,
					top: 24,
					width: 64,
					height: 48,
					boxSizing: 'border-box',
					padding: 8,
					maskImage: layered ? url + ', ' + url : url,
					maskClip: layered ? 'content-box, no-clip' : 'no-clip',
					maskOrigin: layered ? 'content-box' : 'border-box',
					maskSize: '16px 8px',
					maskPosition: layered ? '0px 0px, -8px -4px' : '-8px -4px',
					maskRepeat: unclippedRepeats[frame % unclippedRepeats.length],
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: -16,
						top: -16,
						width: 96,
						height: 80,
						backgroundColor: 'royalblue',
					}}
				/>
				<AbsoluteFill style={{backgroundColor: 'tomato'}} />
			</div>
		</AbsoluteFill>
	);
};

export const unclippedRasterMask = {
	id: 'unclipped-raster-mask',
	width: 128,
	height: 96,
	fps: 30,
	durationInFrames: unclippedRepeats.length * 2,
	component: UnclippedRasterMask,
};

// Opaque white and black halves distinguish luminance from alpha.
const luminanceTile =
	'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAYAAAAMJL+VAAAAMUlEQVR4AbXBQQEAIACEMI7+ndUKPth2Hj5s44fEJCYxiUlMYhKTmMQkJjGJSUxiEruX3AQfbrM2xgAAAABJRU5ErkJggg==")';
const operations = ['add', 'intersect', 'subtract', 'exclude'] as const;
const MixedLuminanceMask = () => {
	const frame = useCurrentFrame();
	const gradient =
		frame < 8
			? 'linear-gradient(black 50%,white 50%)'
			: 'radial-gradient(circle, white 24px,black 24px)';
	const id = 'luminance-' + frame;
	const layers = [luminanceTile, frame >= 16 ? 'url("#' + id + '")' : gradient];
	if (frame % 8 >= 4) layers.reverse();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{frame >= 16 ? (
				<svg width={96} height={96} style={{position: 'absolute'}}>
					<defs>
						<mask
							id={id}
							maskUnits="userSpaceOnUse"
							x={0}
							y={0}
							width={96}
							height={96}
						>
							<rect width={64} height={64} fill="gray" />
						</mask>
					</defs>
				</svg>
			) : null}
			<AbsoluteFill
				style={{
					backgroundColor: 'black',
					maskMode: 'luminance',
					maskComposite: operations[frame % 4],
					maskImage: layers.join(', '),
				}}
			/>
		</AbsoluteFill>
	);
};

export const mixedLuminanceMask = {
	id: 'mixed-luminance-mask',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 24,
	component: MixedLuminanceMask,
};

const SingleMaskTile = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 80,
					top: 50,
					width: 160,
					height: 80,
					backgroundColor: 'black',
					maskImage: frame === 3 ? 'none' : 'url("' + rasterMask + '")',
					maskSize: frame % 2 === 0 ? '160px 80px' : '320px 160px',
					maskRepeat: frame === 2 ? 'no-repeat' : 'repeat',
				}}
			/>
		</AbsoluteFill>
	);
};

export const singleMaskTile = {
	id: 'single-mask-tile',
	width: 320,
	height: 180,
	fps: 30,
	durationInFrames: 4,
	component: SingleMaskTile,
} as const;
