import type {GeoJSONSource} from '@maptiler/sdk';
import {length as getLineLength, lineSliceAlong, lineString} from '@turf/turf';
import {useContext, useLayoutEffect, useMemo, useRef} from 'react';
import {useDelayRender} from 'remotion';
import {delayMapRender} from './delay-map-render';
import type {MapRegionFeature} from './MapRegion';
import type {MapRouteFeature} from './MapRoute';
import {isMapActive, MapTilerContext} from './MapTilerContext';
import {useMapPremounting} from './use-map-premounting';

type MapLineDrawingProps = {
	readonly id: string;
	readonly glow: number;
	readonly progress: number;
	readonly strokeColor: string;
	readonly strokeWidth: number;
} & (
	| {
			readonly feature: MapRouteFeature;
			readonly fill: null;
			readonly fillColor: null;
	  }
	| {
			readonly feature: MapRegionFeature;
			readonly fill: number;
			readonly fillColor: string;
	  }
);

export const MapLineDrawing = ({
	feature,
	fill,
	fillColor,
	glow,
	id,
	progress,
	strokeColor,
	strokeWidth,
}: MapLineDrawingProps) => {
	const {map, styleRevision} = useContext(MapTilerContext);
	const {continueRender, delayRender} = useDelayRender();
	const region = fill === null ? null : feature;
	const coordinates =
		feature.geometry.type === 'Polygon'
			? feature.geometry.coordinates[0]
			: feature.geometry.coordinates;
	const line = useMemo(() => lineString(coordinates), [coordinates]);
	const length = useMemo(() => getLineLength(line), [line]);
	const sourceId = fill === null ? `${id}-route` : `${id}-outline`;
	const fillId = fill === null ? null : `${id}-fill`;
	const ids = useRef<{line: string; glow: string; fill: string | null} | null>(
		null,
	);
	const applyPremountVisibility = useMapPremounting(() => {
		const {current} = ids;
		if (!current) {
			return [];
		}

		return [
			current.line,
			current.glow,
			...(current.fill ? [current.fill] : []),
		];
	});

	useLayoutEffect(() => {
		if (!isMapActive(map)) {
			return;
		}

		const getIds = (suffix: string) => ({
			line: sourceId + suffix,
			glow: sourceId + suffix + '-glow',
			fill: fillId ? fillId + suffix : null,
		});
		let current = getIds('');
		let index = 0;
		while (
			map.getSource(current.line) ||
			map.getLayer(current.line) ||
			map.getLayer(current.glow) ||
			(current.fill &&
				(map.getSource(current.fill) || map.getLayer(current.fill)))
		) {
			current = getIds(`-${++index}`);
		}

		ids.current = current;

		return () => {
			ids.current = null;
			if (!isMapActive(map)) {
				return;
			}

			for (const layer of [current.line, current.glow, current.fill]) {
				if (layer && map.getLayer(layer)) {
					map.removeLayer(layer);
				}
			}

			for (const source of [current.line, current.fill]) {
				if (source && map.getSource(source)) {
					map.removeSource(source);
				}
			}

			delayMapRender({
				continueRender,
				delayRender,
				label: `Removing MapTiler geometry ${sourceId}`,
				map,
			});
		};
	}, [continueRender, delayRender, fillId, map, sourceId, styleRevision]);

	useLayoutEffect(() => {
		const {current} = ids;
		if (!isMapActive(map) || !current?.fill || !region) {
			return;
		}

		const source = map.getSource<GeoJSONSource>(current.fill);
		if (source) {
			source.setData(region);
		} else {
			map.addSource(current.fill, {data: region, type: 'geojson'});
		}

		return delayMapRender({
			continueRender,
			delayRender,
			label: `Drawing ${region.properties.name} fill`,
			map,
		});
	}, [continueRender, delayRender, fillId, map, region, styleRevision]);

	useLayoutEffect(() => {
		const {current} = ids;
		if (!isMapActive(map) || !current) {
			return;
		}

		const data = lineSliceAlong(
			line,
			0,
			Math.max(0.001, length * Math.min(1, Math.max(0, progress))),
		);
		const source = map.getSource<GeoJSONSource>(current.line);
		if (source) {
			source.setData(data);
		} else {
			map.addSource(current.line, {data, type: 'geojson'});
		}

		return delayMapRender({
			continueRender,
			delayRender,
			label: `Drawing ${feature.properties.name}`,
			map,
		});
	}, [
		continueRender,
		delayRender,
		feature.properties.name,
		length,
		line,
		map,
		progress,
		sourceId,
		styleRevision,
	]);

	useLayoutEffect(() => {
		const {current} = ids;
		if (!isMapActive(map) || !current) {
			return;
		}

		if (current.fill && fill !== null) {
			const opacity = Math.min(1, Math.max(0, fill));
			if (map.getLayer(current.fill)) {
				map.setPaintProperty(current.fill, 'fill-color', fillColor);
				map.setPaintProperty(current.fill, 'fill-opacity', opacity);
			} else {
				map.addLayer({
					id: current.fill,
					paint: {
						'fill-color': fillColor,
						'fill-color-transition': {delay: 0, duration: 0},
						'fill-opacity': opacity,
						'fill-opacity-transition': {delay: 0, duration: 0},
					},
					source: current.fill,
					type: 'fill',
				});
			}
		}

		const glowOpacity = Math.min(1, Math.max(0, glow));
		if (map.getLayer(current.glow)) {
			map.setPaintProperty(current.glow, 'line-opacity', glowOpacity);
		} else {
			map.addLayer({
				id: current.glow,
				layout: {'line-cap': 'round', 'line-join': 'round'},
				paint: {
					'line-blur': 8,
					'line-color': '#ffffff',
					'line-opacity': glowOpacity,
					'line-opacity-transition': {delay: 0, duration: 0},
					'line-width': 22,
				},
				source: current.line,
				type: 'line',
			});
		}

		if (map.getLayer(current.line)) {
			map.setPaintProperty(current.line, 'line-color', strokeColor);
			map.setPaintProperty(current.line, 'line-width', strokeWidth);
		} else {
			map.addLayer({
				id: current.line,
				layout: {'line-cap': 'round', 'line-join': 'round'},
				paint: {
					'line-color': strokeColor,
					'line-color-transition': {delay: 0, duration: 0},
					'line-opacity': 1,
					'line-width': strokeWidth,
					'line-width-transition': {delay: 0, duration: 0},
				},
				source: current.line,
				type: 'line',
			});
		}

		applyPremountVisibility();
		return delayMapRender({
			continueRender,
			delayRender,
			label: `Styling ${feature.properties.name}`,
			map,
		});
	}, [
		applyPremountVisibility,
		continueRender,
		delayRender,
		feature.properties.name,
		fill,
		fillColor,
		glow,
		map,
		sourceId,
		strokeColor,
		strokeWidth,
		styleRevision,
	]);

	return null;
};
