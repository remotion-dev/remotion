import {useContext, type FC} from 'react';
import {
	Interactive,
	Freeze,
	Sequence,
	Internals,
	type InteractiveBaseProps,
	type InteractivePremountProps,
	type InteractivitySchema,
	type SequenceControls,
} from 'remotion';
import {MapLineDrawing} from './MapLineDrawing';
import {MapTilerContext} from './MapTilerContext';

export type MapRouteFeature = {
	type: 'Feature';
	properties: {name: string; source: string};
	geometry: {type: 'LineString'; coordinates: number[][]};
};

type MapRouteProps = InteractiveBaseProps &
	Pick<InteractivePremountProps, 'premountFor' | 'postmountFor'> & {
		readonly controls?: SequenceControls;
		readonly feature: MapRouteFeature;
		readonly glow?: number;
		readonly id: string;
		readonly progress?: number;
		readonly strokeColor?: string;
		readonly strokeWidth?: number;
	};

const mapRouteSchema = {
	...Interactive.baseSchema,
	glow: {
		type: 'number',
		min: 0,
		max: 1,
		step: 0.01,
		default: 0.72,
		description: 'Glow intensity',
		hiddenFromList: false,
		keyframable: true,
	},
	progress: {
		type: 'number',
		min: 0,
		max: 1,
		step: 0.01,
		default: 1,
		description: 'Route drawing progress',
		hiddenFromList: false,
	},
	strokeColor: {
		type: 'color',
		default: '#006cff',
		description: 'Stroke color',
	},
	strokeWidth: {
		type: 'number',
		min: 0,
		max: 50,
		step: 1,
		default: 9,
		description: 'Stroke width',
		hiddenFromList: false,
	},
} as const satisfies InteractivitySchema;

const MapRouteBounds: FC<{readonly feature: MapRouteFeature}> = ({feature}) => {
	const {map} = useContext(MapTilerContext);

	if (!map) {
		return <div />;
	}

	const points = feature.geometry.coordinates.map(([longitude, latitude]) =>
		map.project([longitude, latitude]),
	);
	const left = Math.min(...points.map((point) => point.x));
	const right = Math.max(...points.map((point) => point.x));
	const top = Math.min(...points.map((point) => point.y));
	const bottom = Math.max(...points.map((point) => point.y));

	return (
		<div
			style={{
				height: bottom - top,
				left,
				opacity: 0,
				pointerEvents: 'none',
				position: 'absolute',
				top,
				width: right - left,
				zIndex: 1,
			}}
		/>
	);
};

const MapRouteInner: FC<MapRouteProps> = ({
	feature,
	glow = 0.72,
	id,
	progress = 1,
	strokeColor = '#006cff',
	strokeWidth = 9,
	durationInFrames,
	from,
	premountFor,
	postmountFor,
	trimBefore,
	playbackRate,
	loop,
	loopBehavior,
	freeze,
	hidden,
	name,
	showInTimeline,
	controls,
}) => {
	const {
		effectivePremountFor,
		effectivePostmountFor,
		freezeFrame,
		isPremountingOrPostmounting,
		premountingActive,
		postmountingActive,
	} = Internals.usePremounting({
		from: from ?? 0,
		durationInFrames: Internals.resolveSequenceDuration({
			durationInFrames,
			playbackRate,
			loop,
		}),
		premountFor: premountFor ?? null,
		postmountFor: postmountFor ?? null,
		style: null,
		styleWhilePremounted: null,
		styleWhilePostmounted: null,
		hideWhilePremounted: 'opacity',
	});
	return (
		<Freeze frame={freezeFrame} active={isPremountingOrPostmounting}>
			<Sequence
				layout="none"
				from={from ?? 0}
				trimBefore={trimBefore}
				playbackRate={playbackRate}
				loop={loop}
				loopBehavior={loopBehavior}
				durationInFrames={durationInFrames ?? Infinity}
				freeze={freeze}
				hidden={hidden}
				name={name ?? `<${feature.properties.name}>`}
				showInTimeline={showInTimeline ?? true}
				controls={controls}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
			>
				<>
					<MapLineDrawing
						feature={feature}
						fill={null}
						fillColor={null}
						glow={glow}
						id={id}
						progress={progress}
						strokeColor={strokeColor}
						strokeWidth={strokeWidth}
					/>
					<MapRouteBounds feature={feature} />
				</>
			</Sequence>
		</Freeze>
	);
};

export const MapRoute = Interactive.withSchema({
	Component: MapRouteInner,
	componentName: '<MapRoute>',
	schema: mapRouteSchema,
	supportsEffects: false,
});
