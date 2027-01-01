import {
	helpers,
	type GeoJSONSource,
	type PolygonLayerOptions,
} from '@maptiler/sdk';
import {useContext, useEffect, useMemo, useRef} from 'react';
import {
	Freeze,
	Sequence,
	Internals,
	type InteractiveBaseProps,
	type InteractivePremountProps,
	type SequenceControls,
	useDelayRender,
} from 'remotion';
import {delayMapRender} from './delay-map-render';
import {
	MapPolyline,
	type MapPolylineData,
	type MapPolylineFeature,
} from './MapPolyline';
import {isMapActive, MapTilerContext} from './MapTilerContext';
import {useMapPremounting} from './use-map-premounting';

export type MapPolygonFeature = {
	readonly geometry:
		| {readonly coordinates: number[][][]; readonly type: 'Polygon'}
		| {readonly coordinates: number[][][][]; readonly type: 'MultiPolygon'};
	readonly properties: Record<string, unknown> | null;
	readonly type: 'Feature';
};

export type MapPolygonData = MapPolygonFeature | PolygonLayerOptions['data'];

export type MapPolygonProps = InteractiveBaseProps &
	Pick<InteractivePremountProps, 'premountFor' | 'postmountFor'> &
	Omit<
		PolygonLayerOptions,
		'data' | 'fillOpacity' | 'layerId' | 'outlinePosition' | 'sourceId'
	> & {
		readonly controls?: SequenceControls;
		readonly data: MapPolygonData;
		readonly fillOpacity?: number | PolygonLayerOptions['fillOpacity'];
		readonly layerId: string;
		readonly outlinePosition?: PolygonLayerOptions['outlinePosition'];
		readonly progress?: number;
		readonly sourceId?: string;
	};

type MapPolygonLayerIds = {
	readonly polygonLayerId: string;
	readonly polygonOutlineLayerId: string;
	readonly polygonSourceId: string;
};

const normalizeData = (data: MapPolygonData): PolygonLayerOptions['data'] => {
	if (typeof data === 'string' || data.type === 'FeatureCollection') {
		return data;
	}

	return {features: [data], type: 'FeatureCollection'};
};

const getOutlineData = (data: MapPolygonData): MapPolylineData | null => {
	if (typeof data === 'string') {
		return null;
	}

	const normalizedData = normalizeData(data);
	if (typeof normalizedData === 'string') {
		return null;
	}

	const features: MapPolylineFeature[] = [];
	for (const feature of normalizedData.features) {
		if (feature.geometry.type === 'Polygon') {
			for (const coordinates of feature.geometry.coordinates) {
				features.push({
					geometry: {coordinates, type: 'LineString'},
					properties: feature.properties,
					type: 'Feature',
				});
			}
		}

		if (feature.geometry.type === 'MultiPolygon') {
			for (const polygon of feature.geometry.coordinates) {
				for (const coordinates of polygon) {
					features.push({
						geometry: {coordinates, type: 'LineString'},
						properties: feature.properties,
						type: 'Feature',
					});
				}
			}
		}
	}

	return {features, type: 'FeatureCollection'};
};

const MapPolygonDrawing = ({
	beforeId,
	data,
	fillColor,
	fillOpacity,
	layerId,
	maxzoom,
	minzoom,
	outline,
	outlineBlur,
	outlineCap,
	outlineColor,
	outlineDashArray,
	outlineJoin,
	outlineOpacity,
	outlinePosition,
	outlineWidth,
	pattern,
	progress,
	sourceId = `${layerId}-source`,
}: MapPolygonProps) => {
	const {map, styleRevision} = useContext(MapTilerContext);
	const {continueRender, delayRender} = useDelayRender();
	const logLevel = Internals.useLogLevel();
	const layerIdsRef = useRef<MapPolygonLayerIds | null>(null);
	const applyPremountVisibility = useMapPremounting(() =>
		Object.entries(layerIdsRef.current ?? {})
			.filter(([key]) => key.endsWith('LayerId'))
			.map(([, value]) => value),
	);
	const optionsRef = useRef<PolygonLayerOptions | null>(null);
	const fillColorIsDynamic = typeof fillColor === 'string';
	const fillOpacityIsDynamic = typeof fillOpacity === 'number';
	const outlineBlurIsDynamic = typeof outlineBlur === 'number';
	const outlineColorIsDynamic = typeof outlineColor === 'string';
	const outlineOpacityIsDynamic = typeof outlineOpacity === 'number';
	const outlineWidthIsDynamic = typeof outlineWidth === 'number';
	const shouldAnimateOutline = progress !== undefined;
	const outlineData = useMemo(
		() => (shouldAnimateOutline ? getOutlineData(data) : null),
		[data, shouldAnimateOutline],
	);
	const hasAnimatedOutline = outlineData !== null && outline !== false;
	const structuralKey = JSON.stringify({
		beforeId,
		data: typeof data === 'string' ? data : null,
		fillColor: fillColorIsDynamic ? null : fillColor,
		fillOpacity: fillOpacityIsDynamic ? null : fillOpacity,
		maxzoom,
		minzoom,
		outline,
		outlineBlur: outlineBlurIsDynamic ? null : outlineBlur,
		outlineCap,
		outlineColor: outlineColorIsDynamic ? null : outlineColor,
		outlineDashArray,
		outlineJoin,
		outlineOpacity: outlineOpacityIsDynamic ? null : outlineOpacity,
		outlinePosition,
		outlineWidth: outlineWidthIsDynamic ? null : outlineWidth,
		pattern,
		hasAnimatedOutline,
		sourceId,
	});

	optionsRef.current = {
		...(beforeId === undefined ? {} : {beforeId}),
		data: normalizeData(data),
		...(fillColor === undefined ? {} : {fillColor}),
		...(fillOpacity === undefined || typeof fillOpacity === 'number'
			? {}
			: {fillOpacity}),
		layerId,
		...(maxzoom === undefined ? {} : {maxzoom}),
		...(minzoom === undefined ? {} : {minzoom}),
		...(hasAnimatedOutline
			? {outline: false}
			: outline === undefined
				? {}
				: {outline}),
		...(outlineBlur === undefined ? {} : {outlineBlur}),
		...(outlineCap === undefined ? {} : {outlineCap}),
		...(outlineColor === undefined ? {} : {outlineColor}),
		...(outlineDashArray === undefined ? {} : {outlineDashArray}),
		...(outlineJoin === undefined ? {} : {outlineJoin}),
		...(outlineOpacity === undefined ? {} : {outlineOpacity}),
		outlinePosition: outlinePosition ?? 'center',
		...(outlineWidth === undefined ? {} : {outlineWidth}),
		sourceId,
	};

	useEffect(() => {
		if (!isMapActive(map) || !optionsRef.current) {
			return;
		}

		layerIdsRef.current = helpers.addPolygon(map, optionsRef.current);
		applyPremountVisibility();
		const finish = delayMapRender({
			continueRender,
			delayRender,
			label: `Loading MapTiler polygon ${layerId}`,
			map,
		});

		return () => {
			finish();
			const ids = layerIdsRef.current;
			layerIdsRef.current = null;
			if (!ids || !isMapActive(map)) {
				return;
			}

			for (const id of [ids.polygonOutlineLayerId, ids.polygonLayerId]) {
				if (id && map.getLayer(id)) {
					map.removeLayer(id);
				}
			}

			if (map.getSource(ids.polygonSourceId)) {
				map.removeSource(ids.polygonSourceId);
			}

			delayMapRender({
				continueRender,
				delayRender,
				label: `Removing MapTiler polygon ${layerId}`,
				map,
			});
		};
	}, [
		applyPremountVisibility,
		continueRender,
		delayRender,
		layerId,
		map,
		structuralKey,
		styleRevision,
	]);

	useEffect(() => {
		if (!isMapActive(map) || !pattern) {
			return;
		}

		const handle = delayRender(`Loading MapTiler pattern ${layerId}`);
		let finished = false;
		const finish = () => {
			if (!finished) {
				finished = true;
				continueRender(handle);
			}
		};

		const applyPattern = async () => {
			if (!map.hasImage(pattern)) {
				const image = await map.loadImage(pattern);
				if (finished || !isMapActive(map)) {
					finish();
					return;
				}

				if (!map.hasImage(pattern)) {
					map.addImage(pattern, image.data);
				}
			}

			map.setPaintProperty(layerId, 'fill-pattern', pattern);
			map.once('idle', finish);
			map.triggerRepaint();
		};

		applyPattern().catch((error) => {
			if (!finished) {
				Internals.Log.error(
					{logLevel, tag: null},
					`Could not load the pattern for ${layerId}`,
					error,
				);
				finish();
			}
		});

		return () => {
			map.off('idle', finish);
			finish();
		};
	}, [
		continueRender,
		delayRender,
		layerId,
		logLevel,
		map,
		pattern,
		structuralKey,
		styleRevision,
	]);

	useEffect(() => {
		if (!isMapActive(map) || typeof data === 'string') {
			return;
		}

		const ids = layerIdsRef.current;
		const source = ids
			? map.getSource<GeoJSONSource>(ids.polygonSourceId)
			: null;
		if (source) {
			source.setData(normalizeData(data));
			return delayMapRender({
				continueRender,
				delayRender,
				label: `Updating MapTiler polygon source ${layerId}`,
				map,
			});
		}
	}, [continueRender, data, delayRender, layerId, map]);

	useEffect(() => {
		if (!isMapActive(map)) {
			return;
		}

		const ids = layerIdsRef.current;
		if (!ids || !map.getLayer(ids.polygonLayerId)) {
			return;
		}

		if (fillColorIsDynamic) {
			map.setPaintProperty(ids.polygonLayerId, 'fill-color', fillColor);
		}

		if (fillOpacityIsDynamic) {
			map.setPaintProperty(ids.polygonLayerId, 'fill-opacity', fillOpacity);
		}

		if (ids.polygonOutlineLayerId && map.getLayer(ids.polygonOutlineLayerId)) {
			if (outlineBlurIsDynamic) {
				map.setPaintProperty(
					ids.polygonOutlineLayerId,
					'line-blur',
					outlineBlur,
				);
			}

			if (outlineColorIsDynamic) {
				map.setPaintProperty(
					ids.polygonOutlineLayerId,
					'line-color',
					outlineColor,
				);
			}

			if (outlineOpacityIsDynamic) {
				map.setPaintProperty(
					ids.polygonOutlineLayerId,
					'line-opacity',
					outlineOpacity,
				);
			}

			if (outlineWidthIsDynamic) {
				map.setPaintProperty(
					ids.polygonOutlineLayerId,
					'line-width',
					outlineWidth,
				);
			}
		}

		return delayMapRender({
			continueRender,
			delayRender,
			label: `Drawing MapTiler polygon ${layerId}`,
			map,
		});
	}, [
		continueRender,
		delayRender,
		fillColor,
		fillColorIsDynamic,
		fillOpacity,
		fillOpacityIsDynamic,
		layerId,
		map,
		outlineBlur,
		outlineBlurIsDynamic,
		outlineColor,
		outlineColorIsDynamic,
		outlineOpacity,
		outlineOpacityIsDynamic,
		outlineWidth,
		outlineWidthIsDynamic,
		structuralKey,
		styleRevision,
	]);

	if (!hasAnimatedOutline) {
		return null;
	}

	return (
		<MapPolyline
			beforeId={beforeId}
			data={outlineData}
			layerId={`${layerId}-outline`}
			lineBlur={outlineBlur}
			lineCap={outlineCap}
			lineColor={outlineColor ?? '#ffffff'}
			lineDashArray={outlineDashArray}
			lineJoin={outlineJoin}
			lineOpacity={outlineOpacity}
			lineWidth={outlineWidth}
			maxzoom={maxzoom}
			minzoom={minzoom}
			name="Map polygon outline"
			progress={progress}
			showInTimeline={false}
			sourceId={`${sourceId}-outline`}
		/>
	);
};

export const MapPolygon = (props: MapPolygonProps) => {
	const {
		controls,
		durationInFrames,
		freeze,
		from,
		premountFor,
		postmountFor,
		hidden,
		name,
		showInTimeline,
		trimBefore,
		playbackRate,
		loop,
		loopBehavior,
	} = props;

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
				name={name ?? '<MapPolygon>'}
				showInTimeline={showInTimeline ?? true}
				controls={controls}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
			>
				<MapPolygonDrawing {...props} />
			</Sequence>
		</Freeze>
	);
};
