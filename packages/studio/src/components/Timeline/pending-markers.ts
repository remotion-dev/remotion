import {getEditorSelectionItemKey, type EditorMarker} from '@remotion/sdk';
import {useLayoutEffect, useMemo} from 'react';
import {Internals} from 'remotion';
import {useSyncExternalStore} from '../../helpers/use-sync-external-store';

export type PendingMarker = {
	readonly markerId: string;
	readonly rulerPreviewId: number | null;
	readonly compositionId: string;
	readonly from: number;
	readonly durationInFrames: number;
	readonly name: string | null;
	readonly children: string | null;
	readonly color: string | null;
	readonly existingMarkerIds: ReadonlySet<string>;
};

type MountedMarker = {
	readonly markerId: string;
	readonly source: string | null;
	readonly instance: string;
};

let pendingMarkers: readonly PendingMarker[] = [];
const timelines = new Set<{
	readonly compositionId: string | null;
	markers: Map<string, MountedMarker>;
	ids: Set<string>;
}>();
const listeners = new Set<() => void>();

const getPendingMarkers = () => pendingMarkers;
const getMountedMarkerId = (sequenceId: string) => {
	for (const timeline of timelines) {
		const marker = timeline.markers.get(sequenceId);
		if (marker) return marker.markerId;
	}

	return null;
};

export const getMarkerId = (sequenceId: string) =>
	getMountedMarkerId(sequenceId) ?? sequenceId;

const subscribeToPendingMarkers = (listener: () => void) => {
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

const matchMountedMarkers = (
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	const bySource = new Map<string, string>();
	const byInstance = new Map<string, string>();
	for (const timeline of timelines) {
		if (timeline.compositionId !== compositionId) continue;
		for (const {markerId, source, instance} of timeline.markers.values()) {
			if (source !== null) bySource.set(source, markerId);
			byInstance.set(instance, markerId);
		}
	}

	const matched = new Map<string, MountedMarker>();
	const occurrences = new Map<string | null, number>();
	const ids = new Set<string>();
	for (const marker of markers) {
		const {sequence, nodePathInfo} = marker.track;
		const source =
			nodePathInfo === null
				? null
				: getEditorSelectionItemKey({type: 'marker', nodePathInfo});
		const stack = sequence.getStack();
		const index = occurrences.get(stack) ?? 0;
		occurrences.set(stack, index + 1);
		const instance = `${index}:${stack}`;
		const existing =
			getMountedMarkerId(sequence.id) ??
			(source === null ? null : bySource.get(source)) ??
			byInstance.get(instance);
		let markerId =
			existing !== undefined && !ids.has(existing) ? existing : null;
		if (markerId === null) {
			const pending = pendingMarkers.find(
				(added) =>
					added.compositionId === compositionId &&
					!ids.has(added.markerId) &&
					!added.existingMarkerIds.has(sequence.id) &&
					marker.from === added.from &&
					marker.durationInFrames === added.durationInFrames &&
					marker.name === (added.name || null) &&
					marker.children === (added.children || null) &&
					marker.color === (added.color ?? Internals.DEFAULT_MARKER_COLOR),
			);
			markerId = pending?.markerId ?? sequence.id;
		}

		ids.add(markerId);
		matched.set(sequence.id, {markerId, source, instance});
	}

	return {markers: matched, ids};
};

const retireMountedMarkers = (compositionId: string) => {
	if (pendingMarkers.length === 0) return;
	const views = Array.from(timelines).filter(
		(timeline) => timeline.compositionId === compositionId,
	);
	if (views.length === 0) return;
	const remaining = pendingMarkers.filter(
		(marker) =>
			marker.compositionId !== compositionId ||
			views.some((view) => !view.ids.has(marker.markerId)),
	);
	if (remaining.length !== pendingMarkers.length) setPendingMarkers(remaining);
};

export const usePendingMarkers = (
	compositionId: string | null,
	markers: readonly EditorMarker[],
) => {
	const pending = useSyncExternalStore(
		subscribeToPendingMarkers,
		getPendingMarkers,
		getPendingMarkers,
	);
	const timeline = useMemo(
		() => ({
			compositionId,
			markers: new Map<string, MountedMarker>(),
			ids: new Set<string>(),
		}),
		[compositionId],
	);

	useLayoutEffect(() => {
		if (compositionId === null) return;
		timelines.add(timeline);
		return () => {
			timelines.delete(timeline);
			retireMountedMarkers(compositionId);
		};
	}, [compositionId, timeline]);

	useLayoutEffect(() => {
		if (compositionId === null) return;
		const mounted = matchMountedMarkers(compositionId, markers);
		timeline.markers = mounted.markers;
		timeline.ids = mounted.ids;
		retireMountedMarkers(compositionId);
	}, [compositionId, timeline, markers]);

	return useMemo(() => {
		const added = pending.filter(
			(marker) => marker.compositionId === compositionId,
		);
		const drawing = new Set<string>();
		if (compositionId === null || added.length === 0) {
			return {previews: added, drawing};
		}

		const mounted = matchMountedMarkers(compositionId, markers);
		const drawn = new Set(
			added
				.filter((marker) => marker.rulerPreviewId !== null)
				.map((marker) => marker.markerId),
		);
		for (const [sequenceId, {markerId}] of mounted.markers) {
			if (drawn.has(markerId)) drawing.add(sequenceId);
		}

		return {
			previews: added.filter(({markerId}) => !mounted.ids.has(markerId)),
			drawing,
		};
	}, [compositionId, markers, pending]);
};

export const getOptimisticMarkers = (
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	const {markers: mounted, ids} = matchMountedMarkers(compositionId, markers);
	return [
		...markers.map((marker) => ({
			...marker,
			markerId: mounted.get(marker.track.sequence.id)!.markerId,
		})),
		...pendingMarkers.flatMap((marker) =>
			marker.compositionId === compositionId && !ids.has(marker.markerId)
				? [
						{
							markerId: marker.markerId,
							from: marker.from,
							durationInFrames: marker.durationInFrames,
							name: marker.name || null,
							children: marker.children || null,
							color: marker.color ?? Internals.DEFAULT_MARKER_COLOR,
							track: null,
						},
					]
				: [],
		),
	].sort((a, b) => a.from - b.from);
};
