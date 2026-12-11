import type {EditorMarker} from '@remotion/sdk';

export type PendingMarker = {
	readonly compositionId: string;
	readonly frame: number;
	readonly durationInFrames: number;
	readonly name: string | null;
	readonly children: string | null;
	readonly color: string | null;
	readonly existingMarkerIds: Set<string>;
};

let pendingMarkers: readonly PendingMarker[] = [];

export const getPendingMarkers = () => pendingMarkers;

export const addPendingMarker = (marker: PendingMarker) => {
	pendingMarkers = [...pendingMarkers, marker];
};

export const removePendingMarker = (marker: PendingMarker) => {
	pendingMarkers = pendingMarkers.filter((pending) => pending !== marker);
};

export const clearPendingMarkers = () => {
	pendingMarkers = [];
};

export const reconcilePendingMarkers = (
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	const remaining: PendingMarker[] = [];
	for (const pending of pendingMarkers) {
		if (pending.compositionId !== compositionId) {
			continue;
		}

		const inserted = markers.find(
			(marker) =>
				marker.frame === pending.frame &&
				marker.durationInFrames === pending.durationInFrames &&
				!pending.existingMarkerIds.has(marker.track.sequence.id),
		);
		if (!inserted) {
			remaining.push(pending);
			continue;
		}

		for (const other of pendingMarkers) {
			other.existingMarkerIds.add(inserted.track.sequence.id);
		}
	}

	pendingMarkers = remaining;
};
