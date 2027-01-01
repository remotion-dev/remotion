import {AbsoluteFill} from 'remotion';
import {clipPathCircle} from './clip-path-circle';
import {clipPathEllipse} from './clip-path-ellipse';
import {clipPathInset} from './clip-path-inset';
import {clipPathPath} from './clip-path-path';
import {clipPathPolygon} from './clip-path-polygon';
import {
	clipPathRectangleUnion,
	clipPathRectangleUnionSvgTarget,
} from './clip-path-rectangle-union';
import {clipPathReference} from './clip-path-reference';
import {clipPathShapeReference} from './clip-path-shape-reference';

const shapes = [
	clipPathPolygon,
	clipPathPath,
	clipPathCircle,
	clipPathInset,
	clipPathEllipse,
];
export const clipPathShapes = {
	id: 'clip-path-shapes',
	width: 1000,
	height: 200,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{flexDirection: 'row'}}>
			{shapes.map(({component: Component, id, width, height}) => (
				<div
					key={id}
					style={{position: 'relative', width, height, flexShrink: 0}}
				>
					<Component />
				</div>
			))}
		</AbsoluteFill>
	),
};

const references = [
	clipPathReference,
	clipPathShapeReference,
	clipPathRectangleUnion,
	clipPathRectangleUnionSvgTarget,
];
export const clipPathReferences = {
	id: 'clip-path-references',
	width: Math.max(...references.map(({width}) => width)),
	height: references.reduce((sum, {height}) => sum + height, 0),
	fps: 30,
	durationInFrames: 2,
	component: () => (
		<AbsoluteFill>
			{references.map(({component: Component, id, width, height}) => (
				<div
					key={id}
					style={{position: 'relative', width, height, flexShrink: 0}}
				>
					<Component />
				</div>
			))}
		</AbsoluteFill>
	),
};

const clipShapes = {
	circle: <circle cx="72" cy="44" r="38" />,
	ellipse: <ellipse cx="72" cy="44" rx="58" ry="36" />,
	rounded: <rect x="12" y="6" width="120" height="76" rx="20" />,
	asymmetric: <rect x="12" y="6" width="120" height="76" rx="30" ry="12" />,
	combined: (
		<>
			<rect x="8" y="12" width="70" height="64" />
			<circle cx="94" cy="44" r="37" />
		</>
	),
	circles: (
		<>
			<circle cx="52" cy="44" r="38" />
			<circle cx="92" cy="44" r="38" />
		</>
	),
	polygonPath: (
		<>
			<polygon points="8,76 46,8 84,76" />
			<path d="M60 16H134V72H60Z" />
		</>
	),
	roundedEllipse: (
		<>
			<rect x="8" y="12" width="74" height="64" rx="18" />
			<ellipse cx="96" cy="44" rx="44" ry="28" />
		</>
	),
	boxCircle: <circle cx=".5" cy=".5" r=".4" />,
	boxEllipse: <ellipse cx=".5" cy=".5" rx=".3" ry=".45" />,
	boxRounded: <rect x=".1" y=".1" width=".8" height=".8" rx=".15" />,
	boxUnion: (
		<>
			<circle cx=".28" cy=".5" r=".25" />
			<rect x=".4" y=".15" width=".55" height=".7" />
		</>
	),
	translated: <circle cx="60" cy="36" r="33" transform="translate(12 8)" />,
	rotated: (
		<ellipse cx="72" cy="44" rx="52" ry="28" transform="rotate(20 72 44)" />
	),
	evenodd: (
		<>
			<path clipRule="evenodd" d="M8 8H136V80H8Z M20 20H124V68H20Z" />
			<circle cx="72" cy="44" r="32" />
		</>
	),
	reflected: (
		<>
			<rect x="12" y="12" width="120" height="64" />
			<polygon points="44,4 44,84 100,84 100,4" />
		</>
	),
};

export const mixedClipShapes = {
	id: 'mixed-clip-shapes',
	width: 720,
	height: 480,
	durationInFrames: 1,
	fps: 30,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{Object.entries(clipShapes).map(([name, shape], i) => (
				<div
					key={name}
					style={{
						position: 'absolute',
						left: (i % 4) * 180 + 18,
						top: Math.floor(i / 4) * 120 + 16,
						width: 144,
						height: 88,
					}}
				>
					<svg width={144} height={88} style={{position: 'absolute'}}>
						<defs>
							<clipPath
								id={'mixed-clip-' + name}
								clipPathUnits={
									name.startsWith('box')
										? 'objectBoundingBox'
										: 'userSpaceOnUse'
								}
							>
								{shape}
							</clipPath>
						</defs>
					</svg>
					<AbsoluteFill
						style={{
							backgroundColor: '#2857e7',
							clipPath: 'url(#mixed-clip-' + name + ')',
						}}
					/>
				</div>
			))}
		</AbsoluteFill>
	),
};
