import type {EditorLayer} from './get-timeline-sequence-sort-key';

export type EditorMarker = {
	/** In composition frames. May be fractional or lie outside the composition. */
	readonly from: number;
	/** The last marked frame, in composition frames. */
	readonly endFrame: number;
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
			const endOffset = marker.durationInFrames - 1;
			const parent = track.sequence.timelineClock?.parent;
			const end = parent
				? parent.toComposition(track.localStart + endOffset)
				: track.cascadedStart + endOffset / track.keyframePlaybackRate;
			markers.push({
				from: track.cascadedStart,
				endFrame: Number.isFinite(end)
					? end
					: Math.max(
							track.cascadedStart,
							Math.ceil(track.parentVisibleEnd ?? 0) - 1,
						),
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
