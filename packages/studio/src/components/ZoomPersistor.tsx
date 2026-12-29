import type React from 'react';
import {useContext, useEffect} from 'react';
import {Internals} from 'remotion';
import {ActivePanelContext} from '../state/editor-panels';
import {TimelineZoomCtx} from '../state/timeline-zoom';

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
	const {zoom} = useContext(TimelineZoomCtx);
	const id = Internals.useUnsafeVideoConfig()?.id;
	const active = useContext(ActivePanelContext);
	useEffect(() => {
		if (!active || !id) {
			return;
		}

		const current = getZoomFromLocalStorage();
		if (zoom[id] === undefined) {
			delete current[id];
		} else {
			current[id] = zoom[id];
		}

		persistCurrentZoom(current);
	}, [active, id, zoom]);
	return null;
};
