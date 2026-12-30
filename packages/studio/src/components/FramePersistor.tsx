import type React from 'react';
import {useContext, useEffect} from 'react';
import {Internals, useVideoConfig} from 'remotion';
import {getTabKey} from '../helpers/get-tab-key';
import {persistFrameForVideo} from '../helpers/persist-frame';
import {ActivePanelContext, EditorPanelContext} from '../state/editor-panels';
import {TimelineZoomCtx} from '../state/timeline-zoom';

export const FramePersistor: React.FC = () => {
	const panel = useContext(EditorPanelContext);
	const persist =
		useContext(ActivePanelContext) && panel?.selected?.type !== 'output-blob';
	const {zoom} = useContext(TimelineZoomCtx);
	const {size} = useContext(Internals.PreviewSizeContext);
	const playing = Internals.usePlaying();
	const config = useVideoConfig();
	const frame = Internals.Timeline.useTimelinePosition();
	const storedFrame = Internals.Timeline.useTimelineContext().frame[config.id];
	const setFrameWithoutSeek = Internals.useTimelineSetFrameWithoutSeek();

	useEffect(() => {
		if (panel?.selected) {
			panel.views.current[getTabKey(panel.selected)] = {
				videoId: config.id,
				metadata: {
					width: config.width,
					height: config.height,
					fps: config.fps,
					durationInFrames: config.durationInFrames,
				},
				frame,
				zoom: zoom[config.id] ?? null,
				preview: size,
			};
		}
	}, [config, frame, panel, size, zoom]);

	useEffect(() => {
		if (playing) {
			return;
		}

		if (frame !== storedFrame) {
			setFrameWithoutSeek((current) =>
				current[config.id] === storedFrame
					? {...current, [config.id]: frame}
					: current,
			);
		}

		if (persist) {
			persistFrameForVideo(config.id, frame);
		}
	}, [persist, config.id, frame, playing, setFrameWithoutSeek, storedFrame]);
	return null;
};
