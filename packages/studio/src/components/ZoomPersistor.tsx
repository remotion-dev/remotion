import type React from 'react';
import {useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import {getTabKey} from '../helpers/get-tab-key';
import {TimelineZoomCtx} from '../state/timeline-zoom';
import {deriveCanvasContentFromUrl} from './load-canvas-content-from-url';

const makeKey = () => {
	return `remotion.zoom-map-pixels-per-frame`;
};

const persistCurrentZoom = (zoom: Record<string, number>) => {
	localStorage.setItem(
		makeKey(),
		Internals.Timeline.serializeTimelineState(zoom),
	);
};

export const getZoomFromLocalStorage = (): Record<string, number> => {
	const zoom = localStorage.getItem(makeKey());
	return zoom ? JSON.parse(zoom) : {};
};

export const ZoomPersistor: React.FC = () => {
	const playing = Internals.usePlaying();
	const {zoom} = useContext(TimelineZoomCtx);

	const {canvasContent} = useContext(Internals.CompositionManager);
	const urlState = deriveCanvasContentFromUrl();

	const isActive =
		urlState !== null &&
		canvasContent !== null &&
		getTabKey(urlState) === getTabKey(canvasContent);

	useEffect(() => {
		if (!isActive) {
			return;
		}

		persistCurrentZoom(zoom);
	}, [zoom, isActive, playing]);

	return null;
};
