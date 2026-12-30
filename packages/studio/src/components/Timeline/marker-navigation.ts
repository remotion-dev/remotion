import {
	getEditorMarkers,
	getEditorSelectionItemKey,
	type EditorMarker,
} from '@remotion/sdk';
import {Internals} from 'remotion';
import {seek} from '../../api/seek';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {renderFrame} from '../../state/render-frame';
import type {TimelineRefs} from './timeline-refs';
import type {TimelineSelection} from './TimelineSelection';

type MarkerTiming = Pick<
	EditorMarker,
	'from' | 'endFrame' | 'durationInFrames'
>;

const getMarkerTimes = ({from, endFrame, durationInFrames}: MarkerTiming) =>
	durationInFrames > 1
		? [
				{id: 'go-to-start', label: 'Go to start', position: from},
				{id: 'go-to-end', label: 'Go to end', position: endFrame},
			]
		: [{id: 'go-to-marker', label: 'Go to marker', position: from}];

export const formatMarkerTimes = (
	times: ReturnType<typeof getMarkerTimes>,
	fps: number,
	showFrames: boolean,
) =>
	times
		.map(({position}) =>
			showFrames ? `${Math.round(position)}f` : renderFrame(position, fps),
		)
		.join(' – ');

export const getMarkerNavigation = (
	marker: MarkerTiming,
	compositionDuration: number,
	{isCursorInViewport, ensureFrameIsInViewport}: TimelineRefs,
) => {
	const canSeek = marker.endFrame >= 0 && marker.from < compositionDuration;
	return getMarkerTimes(marker).map((time) => ({
		...time,
		goTo: canSeek
			? () => {
					const frame = Math.max(
						0,
						Math.min(Math.round(time.position), compositionDuration - 1),
					);
					seek(frame);
					if (
						!isCursorInViewport({frame, durationInFrames: compositionDuration})
					) {
						ensureFrameIsInViewport({
							frame,
							durationInFrames: compositionDuration,
							direction: 'center',
						});
					}

					return frame;
				}
			: null,
	}));
};

export const getMarkerAfterDeletion = (
	tracks: readonly EditorLayer[],
	deleted: Extract<TimelineSelection, {type: 'marker'}>,
) => {
	const pending = Internals.OptimisticSequenceDeletion.getSnapshot();
	const markers = getEditorMarkers(tracks).flatMap((marker) => {
		const {nodePathInfo} = marker.track;
		if (
			!nodePathInfo ||
			Internals.OptimisticSequenceDeletion.isDeleted(
				nodePathInfo.sequenceSubscriptionKey,
				pending,
			)
		) {
			return [];
		}

		return [{marker, selection: {type: 'marker' as const, nodePathInfo}}];
	});
	const key = getEditorSelectionItemKey(deleted);
	const index = markers.findIndex(
		({selection}) => getEditorSelectionItemKey(selection) === key,
	);
	if (index === -1) return null;

	return markers[index + 1] ?? markers[index - 1] ?? null;
};
