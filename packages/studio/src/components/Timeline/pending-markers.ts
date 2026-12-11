import type {EditorMarker} from '@remotion/sdk';

export type PendingMarker = {
	readonly rulerPreviewId: number | null;
	readonly compositionId: string;
	readonly frame: number;
	readonly durationInFrames: number;
	readonly name: string | null;
	readonly children: string | null;
	readonly color: string | null;
	readonly existingMarkerIds: Set<string>;
};

let pendingMarkers: readonly PendingMarker[] = [];
const listeners = new Set<() => void>();

export const getPendingMarkers = () => pendingMarkers;

export const subscribeToPendingMarkers = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

const setPendingMarkers = (markers: readonly PendingMarker[]) => {
	pendingMarkers = markers;
	for (const listener of listeners) listener();
};

export const addPendingMarker = (marker: PendingMarker) => {
	setPendingMarkers([...pendingMarkers, marker]);
};

export const removePendingMarker = (marker: PendingMarker) => {
	if (pendingMarkers.includes(marker)) {
		setPendingMarkers(pendingMarkers.filter((pending) => pending !== marker));
	}
};

export const clearPendingMarkers = () => {
	if (pendingMarkers.length > 0) setPendingMarkers([]);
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

	if (remaining.length !== pendingMarkers.length) setPendingMarkers(remaining);
};
