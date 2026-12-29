import type {EditorMarker} from '@remotion/sdk';
import {useLayoutEffect, useMemo} from 'react';
import {Internals} from 'remotion';
import {getTimelineSelectionRevision} from '../../helpers/timeline-selection-revision';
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
};

type MarkerInsertion = {
	readonly marker: PendingMarker;
	readonly existingCount: number;
	readonly selectionRevision: number;
};

let insertions: readonly MarkerInsertion[] = [];
const timelines = new Set<{
	readonly compositionId: string | null;
	markers: readonly EditorMarker[];
	mounted: Set<string>;
}>();
type MountedMarker = {
	readonly markerId: string;
	readonly selectionRevision: number;
};
const mountedMarkers = new Map<string, MountedMarker>();
const listeners = new Set<() => void>();

const getInsertions = () => insertions;
export const getMarkerId = (sequenceId: string) =>
	mountedMarkers.get(sequenceId)?.markerId ?? sequenceId;

export const isMarkerSelectionStale = (sequenceId: string) => {
	const marker = mountedMarkers.get(sequenceId);
	return (
		marker !== undefined &&
		marker.selectionRevision !== getTimelineSelectionRevision()
	);
};

const subscribeToPendingMarkers = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

const setInsertions = (next: readonly MarkerInsertion[]) => {
	if (next.length === insertions.length) return;
	insertions = next;
	for (const listener of listeners) listener();
};

const matchingMarkers = (
	markers: readonly EditorMarker[],
	pending: PendingMarker,
) =>
	markers.filter(
		({from, durationInFrames, name, children, color}) =>
			from === pending.from &&
			durationInFrames === pending.durationInFrames &&
			name === (pending.name || null) &&
			children === (pending.children || null) &&
			color === (pending.color ?? Internals.DEFAULT_MARKER_COLOR),
	);

export const addPendingMarker = (marker: PendingMarker) => {
	let existingCount = 0;
	for (const timeline of timelines) {
		if (timeline.compositionId !== marker.compositionId) continue;
		existingCount = Math.max(
			existingCount,
			matchingMarkers(timeline.markers, marker).length,
		);
	}

	setInsertions([
		...insertions,
		{marker, existingCount, selectionRevision: getTimelineSelectionRevision()},
	]);
};

export const removePendingMarker = (marker: PendingMarker) => {
	setInsertions(insertions.filter((entry) => entry.marker !== marker));
};

export const clearPendingMarkers = () => setInsertions([]);

const matchPendingMarkers = (
	compositionId: string | null,
	markers: readonly EditorMarker[],
	pending: readonly MarkerInsertion[],
) => {
	const previews: PendingMarker[] = [];
	const drawing = new Set<string>();
	const mountedMarkersForView = new Map<string, MountedMarker>();
	for (const {marker, existingCount, selectionRevision} of pending) {
		if (marker.compositionId !== compositionId) continue;
		const mounted = matchingMarkers(markers, marker)
			.slice(existingCount)
			.find(({track}) => {
				const {id} = track.sequence;
				const assigned = mountedMarkers.get(id);
				return (
					!mountedMarkersForView.has(id) &&
					(assigned === undefined || assigned.markerId === marker.markerId)
				);
			});
		if (!mounted) {
			previews.push(marker);
			continue;
		}

		const {id: sequenceId} = mounted.track.sequence;
		mountedMarkersForView.set(sequenceId, {
			markerId: marker.markerId,
			selectionRevision,
		});
		if (marker.rulerPreviewId !== null) drawing.add(sequenceId);
	}

	return {previews, drawing, mountedMarkersForView};
};

const reconcilePendingMarkers = (compositionId: string | null) => {
	if (mountedMarkers.size === 0) return;
	const views = Array.from(timelines);
	const mounted = new Set(
		views.flatMap((view) => view.markers.map(({track}) => track.sequence.id)),
	);
	for (const id of mountedMarkers.keys()) {
		if (!mounted.has(id)) mountedMarkers.delete(id);
	}

	if (insertions.length === 0) return;
	const showing = views.filter((view) => view.compositionId === compositionId);
	if (showing.length === 0) return;
	setInsertions(
		insertions.filter(
			({marker}) =>
				marker.compositionId !== compositionId ||
				showing.some((view) => !view.mounted.has(marker.markerId)),
		),
	);
};

export const usePendingMarkerInsertions = () =>
	useSyncExternalStore(subscribeToPendingMarkers, getInsertions, getInsertions);

export const usePendingMarkers = (
	compositionId: string | null,
	markers: readonly EditorMarker[],
) => {
	const pending = usePendingMarkerInsertions();
	const timeline = useMemo(
		() => ({
			compositionId,
			markers: [] as readonly EditorMarker[],
			mounted: new Set<string>(),
		}),
		[compositionId],
	);
	const result = useMemo(
		() => matchPendingMarkers(compositionId, markers, pending),
		[compositionId, markers, pending],
	);

	useLayoutEffect(() => {
		timelines.add(timeline);
		return () => {
			timelines.delete(timeline);
			reconcilePendingMarkers(timeline.compositionId);
		};
	}, [timeline]);

	useLayoutEffect(() => {
		timeline.markers = markers;
		timeline.mounted = new Set();
		for (const [id, marker] of result.mountedMarkersForView) {
			timeline.mounted.add(marker.markerId);
			mountedMarkers.set(id, marker);
		}

		reconcilePendingMarkers(timeline.compositionId);
	}, [timeline, markers, result]);

	return result;
};

export const getOptimisticMarkers = (
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	return getMarkersWithPending(compositionId, markers, insertions);
};

export const getMarkersWithPending = (
	compositionId: string,
	markers: readonly EditorMarker[],
	pending: readonly MarkerInsertion[],
) => {
	const {previews, mountedMarkersForView} = matchPendingMarkers(
		compositionId,
		markers,
		pending,
	);
	return [
		...markers.map((marker) => ({
			...marker,
			markerId:
				mountedMarkersForView.get(marker.track.sequence.id)?.markerId ??
				getMarkerId(marker.track.sequence.id),
		})),
		...previews.map((marker) => ({
			markerId: marker.markerId,
			from: marker.from,
			durationInFrames: marker.durationInFrames,
			name: marker.name || null,
			children: marker.children || null,
			color: marker.color ?? Internals.DEFAULT_MARKER_COLOR,
			track: null,
		})),
	].sort((a, b) => a.from - b.from);
};
