import type {EditorLayer} from './get-timeline-sequence-sort-key';

export type EditorMarker = {
	/** In composition frames. May be fractional or lie outside the composition. */
	readonly from: number;
	/** In frames of the enclosing sequence, before its playback rate is applied. */
	readonly durationInFrames: number;
	readonly name: string | null;
	readonly children: string | null;
	readonly color: string;
	/** The timeline track that the `<Marker>` registered. */
	readonly track: EditorLayer;
};

/** The `<Marker>` elements of the mounted composition, ordered by frame. */
export const getEditorMarkers = (
	tracks: readonly EditorLayer[],
): EditorMarker[] => {
	const markers: EditorMarker[] = [];
	for (const track of tracks) {
		const {marker, displayName} = track.sequence;
		if (marker) {
			markers.push({
				from: track.cascadedStart,
				durationInFrames: marker.durationInFrames,
				name: displayName === '' ? null : displayName,
				children: marker.children,
				color: marker.color,
				track,
			});
		}
	}

	return markers.sort((a, b) => a.from - b.from);
};
