import type {EditorMarker} from '@remotion/sdk';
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
};

type MarkerInsertion = {
	readonly marker: PendingMarker;
	readonly existingCount: number;
};

let insertions: readonly MarkerInsertion[] = [];
const timelines = new Set<{
	readonly compositionId: string | null;
	markers: readonly EditorMarker[];
	mounted: Set<string>;
}>();
const markerIdsBySequenceId = new Map<string, string>();
const listeners = new Set<() => void>();

const getInsertions = () => insertions;
export const getMarkerId = (sequenceId: string) =>
	markerIdsBySequenceId.get(sequenceId) ?? sequenceId;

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

	setInsertions([...insertions, {marker, existingCount}]);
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
	const ids = new Map<string, string>();
	for (const {marker, existingCount} of pending) {
		if (marker.compositionId !== compositionId) continue;
		const mounted = matchingMarkers(markers, marker)
			.slice(existingCount)
			.find(({track}) => {
				const {id} = track.sequence;
				const assigned = markerIdsBySequenceId.get(id);
				return (
					!ids.has(id) &&
					(assigned === undefined || assigned === marker.markerId)
				);
			});
		if (!mounted) {
			previews.push(marker);
			continue;
		}

		const {id: sequenceId} = mounted.track.sequence;
		ids.set(sequenceId, marker.markerId);
		if (marker.rulerPreviewId !== null) drawing.add(sequenceId);
	}

	return {previews, drawing, ids};
};

const reconcilePendingMarkers = (compositionId: string | null) => {
	if (markerIdsBySequenceId.size === 0) return;
	const views = Array.from(timelines);
	const mounted = new Set(
		views.flatMap((view) => view.markers.map(({track}) => track.sequence.id)),
	);
	for (const id of markerIdsBySequenceId.keys()) {
		if (!mounted.has(id)) markerIdsBySequenceId.delete(id);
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

export const usePendingMarkers = (
	compositionId: string | null,
	markers: readonly EditorMarker[],
) => {
	const pending = useSyncExternalStore(
		subscribeToPendingMarkers,
		getInsertions,
		getInsertions,
	);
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
		timeline.mounted = new Set(result.ids.values());
		for (const [id, markerId] of result.ids) {
			markerIdsBySequenceId.set(id, markerId);
		}

		reconcilePendingMarkers(timeline.compositionId);
	}, [timeline, markers, result]);

	return result;
};

export const getOptimisticMarkers = (
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	const {previews, ids} = matchPendingMarkers(
		compositionId,
		markers,
		insertions,
	);
	return [
		...markers.map((marker) => ({
			...marker,
			markerId:
				ids.get(marker.track.sequence.id) ??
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
