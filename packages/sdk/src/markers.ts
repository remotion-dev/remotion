import type {TimelineTrackData} from './get-timeline-sequence-sort-key';

export type EditorMarker = {
	/** In composition frames. May be fractional or lie outside the composition. */
	readonly frame: number;
	readonly name: string | null;
	readonly color: string;
	/** The timeline track that the `<Marker>` registered. */
	readonly track: TimelineTrackData;
};

/** The `<Marker>` elements of the mounted composition, ordered by frame. */
export const getEditorMarkers = (
	tracks: readonly TimelineTrackData[],
): EditorMarker[] => {
	const markers: EditorMarker[] = [];
	for (const track of tracks) {
		const {marker, displayName} = track.sequence;
		if (marker) {
			markers.push({
				frame: track.cascadedStart,
				name: displayName === '' ? null : displayName,
				color: marker.color,
				track,
			});
		}
	}

	return markers.sort((a, b) => a.frame - b.frame);
};
