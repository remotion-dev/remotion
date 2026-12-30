import type {GeoJSONSource, SourceSpecification} from '@maptiler/sdk';
import {useContext, useLayoutEffect, useRef, type ReactNode} from 'react';
import {
	Freeze,
	Sequence,
	Internals,
	useDelayRender,
	type InteractiveBaseProps,
	type InteractivePremountProps,
} from 'remotion';
import {delayMapRender} from './delay-map-render';
import {isMapActive, MapTilerContext} from './MapTilerContext';

export type MapSourceProps = InteractiveBaseProps &
	Pick<InteractivePremountProps, 'premountFor' | 'postmountFor'> & {
		readonly children?: ReactNode;
		readonly id: string;
		readonly source: SourceSpecification;
	};

const MapSourceContent = ({children, id, source}: MapSourceProps) => {
	const {map, styleRevision} = useContext(MapTilerContext);
	const sourceRef = useRef(source);
	const {continueRender, delayRender} = useDelayRender();
	sourceRef.current = source;

	useLayoutEffect(() => {
		if (!isMapActive(map)) {
			return;
		}

		if (!map.getSource(id)) {
			map.addSource(id, sourceRef.current);
		}

		const finish = delayMapRender({
			continueRender,
			delayRender,
			label: `Loading MapTiler source ${id}`,
			map,
		});

		return () => {
			finish();

			if (!isMapActive(map)) {
				return;
			}

			for (const layer of map.getStyle()?.layers ?? []) {
				if (
					'source' in layer &&
					layer.source === id &&
					map.getLayer(layer.id)
				) {
					map.removeLayer(layer.id);
				}
			}

			if (map.getSource(id)) {
				map.removeSource(id);
			}

			delayMapRender({
				continueRender,
				delayRender,
				label: `Removing MapTiler source ${id}`,
				map,
			});
		};
	}, [continueRender, delayRender, id, map, styleRevision]);

	useLayoutEffect(() => {
		if (!isMapActive(map) || source.type !== 'geojson') {
			return;
		}

		const existingSource = map.getSource<GeoJSONSource>(id);
		if (!existingSource) {
			return;
		}

		existingSource.setData(source.data);
		return delayMapRender({
			continueRender,
			delayRender,
			label: `Updating MapTiler source ${id}`,
			map,
		});
	}, [continueRender, delayRender, id, map, source]);

	return children;
};

export const MapSource = ({
	from,
	durationInFrames,
	trimBefore,
	playbackRate,
	loop,
	loopBehavior,
	freeze,
	hidden,
	name,
	showInTimeline,
	premountFor,
	postmountFor,
	...props
}: MapSourceProps) => {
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
				from={from}
				durationInFrames={durationInFrames}
				trimBefore={trimBefore}
				playbackRate={playbackRate}
				loop={loop}
				loopBehavior={loopBehavior}
				freeze={freeze}
				hidden={hidden}
				showInTimeline={showInTimeline ?? false}
				name={name ?? '<MapSource>'}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
			>
				<MapSourceContent {...props} />
			</Sequence>
		</Freeze>
	);
};
