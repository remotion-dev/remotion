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

export type MapRegionFeature = {
	type: 'Feature';
	properties: {name: string; source: string};
	geometry: {type: 'Polygon'; coordinates: number[][][]};
};

type MapRegionProps = InteractiveBaseProps &
	Pick<InteractivePremountProps, 'premountFor' | 'postmountFor'> & {
		readonly controls?: SequenceControls;
		readonly feature: MapRegionFeature;
		readonly fill?: number;
		readonly fillColor: string;
		readonly glow?: number;
		readonly id: string;
		readonly progress?: number;
		readonly strokeColor?: string;
		readonly strokeWidth?: number;
	};

const mapRegionSchema = {
	...Interactive.baseSchema,
	fill: {
		type: 'number',
		min: 0,
		max: 1,
		step: 0.01,
		default: 0,
		description: 'Fill opacity',
		hiddenFromList: false,
	},
	fillColor: {
		type: 'color',
		default: '#d52b1e',
		description: 'Fill color',
		keyframable: true,
	},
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
		description: 'Outline drawing progress',
		hiddenFromList: false,
	},
	strokeColor: {
		type: 'color',
		default: '#8f1712',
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

const MapRegionBounds: FC<{readonly feature: MapRegionFeature}> = ({
	feature,
}) => {
	const {map} = useContext(MapTilerContext);

	if (!map) {
		return <div />;
	}

	const points = feature.geometry.coordinates
		.flat()
		.map(([longitude, latitude]) => map.project([longitude, latitude]));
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

const MapRegionInner: FC<MapRegionProps> = ({
	feature,
	fill = 0,
	fillColor,
	glow = 0.72,
	id,
	progress = 1,
	strokeColor = '#8f1712',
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
						fill={fill}
						fillColor={fillColor}
						glow={glow}
						id={id}
						progress={progress}
						strokeColor={strokeColor}
						strokeWidth={strokeWidth}
					/>
					<MapRegionBounds feature={feature} />
				</>
			</Sequence>
		</Freeze>
	);
};

export const MapRegion = Interactive.withSchema({
	Component: MapRegionInner,
	componentName: '<MapRegion>',
	schema: mapRegionSchema,
	supportsEffects: false,
});
