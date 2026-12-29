import type {EditorMarker} from '@remotion/sdk';
import {Internals} from 'remotion';
import {
	getInsertedElementSelection,
	type PendingInsertedElementSelection,
} from '../../helpers/inserted-element-selection';

export type PendingMarker = {
	readonly tabId: string | null;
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

type MarkerInsertion = {
	readonly marker: PendingMarker;
	readonly mountedSequenceId: string | null;
	readonly selection: 'saving' | PendingInsertedElementSelection | null;
};

let insertions: readonly MarkerInsertion[] = [];
const markerIdsBySequenceId = new Map<
	string,
	Pick<PendingMarker, 'tabId' | 'markerId'>
>();
const listeners = new Set<() => void>();

export const getMarkerInsertions = () => insertions;
export const getMarkerId = (sequenceId: string) =>
	markerIdsBySequenceId.get(sequenceId)?.markerId ?? sequenceId;

export const subscribeToPendingMarkers = (listener: () => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

const setInsertions = (next: readonly MarkerInsertion[]) => {
	if (
		next.length === insertions.length &&
		next.every((entry, index) => entry === insertions[index])
	)
		return;

	insertions = next;
	for (const listener of listeners) listener();
};

export const addPendingMarker = (marker: PendingMarker) => {
	setInsertions([
		...insertions,
		{marker, mountedSequenceId: null, selection: 'saving'},
	]);
};

export const acknowledgeDrawnMarker = (
	marker: PendingMarker,
	nodePath: PendingInsertedElementSelection['nodePath'],
) => {
	const insertion = insertions.find((entry) => entry.marker === marker);
	if (!insertion) return;
	const request = getInsertedElementSelection();
	const selection =
		nodePath &&
		request?.compositionId === marker.compositionId &&
		request.nodePath?.absolutePath === nodePath.absolutePath &&
		JSON.stringify(request.nodePath.nodePath) ===
			JSON.stringify(nodePath.nodePath)
			? request
			: null;
	setInsertions(
		insertions.map((entry) =>
			entry === insertion ? {...entry, selection} : entry,
		),
	);
};

export const removePendingMarker = (marker: PendingMarker) => {
	const remaining = insertions.filter((entry) => entry.marker !== marker);
	if (remaining.length !== insertions.length) setInsertions(remaining);
};

export const finishDrawnMarkerSelection = (sequenceId: string) => {
	const insertion = insertions.find(
		(entry) => entry.mountedSequenceId === sequenceId,
	);
	if (insertion) removePendingMarker(insertion.marker);
};

export const clearPendingMarkers = () => {
	if (insertions.length > 0) setInsertions([]);
};

export const forgetMarkerTab = (tabId: string | null) => {
	for (const [id, marker] of markerIdsBySequenceId) {
		if (marker.tabId === tabId) markerIdsBySequenceId.delete(id);
	}

	setInsertions(insertions.filter((entry) => entry.marker.tabId !== tabId));
};

const matchMountedMarkers = (
	tabId: string | null,
	compositionId: string,
	markers: readonly EditorMarker[],
): readonly MarkerInsertion[] =>
	insertions.map((entry) => {
		const {marker: pending} = entry;
		if (
			pending.tabId !== tabId ||
			pending.compositionId !== compositionId ||
			entry.mountedSequenceId !== null
		)
			return entry;
		const inserted = markers.find(
			({from, durationInFrames, name, children, color, track}) =>
				from === pending.from &&
				durationInFrames === pending.durationInFrames &&
				name === (pending.name || null) &&
				children === (pending.children || null) &&
				color === (pending.color ?? Internals.DEFAULT_MARKER_COLOR) &&
				!pending.existingMarkerIds.has(track.sequence.id) &&
				!markerIdsBySequenceId.has(track.sequence.id),
		);
		if (!inserted) return entry;
		const mountedSequenceId = inserted.track.sequence.id;
		markerIdsBySequenceId.set(mountedSequenceId, {
			tabId,
			markerId: pending.markerId,
		});
		return {...entry, mountedSequenceId};
	});

export const reconcilePendingMarkers = (
	tabId: string | null,
	compositionId: string,
	markers: readonly EditorMarker[],
	selection: PendingInsertedElementSelection | null,
) => {
	if (markerIdsBySequenceId.size > 0) {
		const mountedIds = new Set(markers.map(({track}) => track.sequence.id));
		for (const [id, marker] of markerIdsBySequenceId) {
			if (marker.tabId === tabId && !mountedIds.has(id)) {
				markerIdsBySequenceId.delete(id);
			}
		}
	}

	setInsertions(
		matchMountedMarkers(tabId, compositionId, markers).filter((entry) => {
			if (entry.marker.tabId !== tabId) return true;
			if (entry.mountedSequenceId === null) return true;
			return (
				entry.marker.rulerPreviewId !== null &&
				(entry.selection === 'saving' ||
					(selection !== null && entry.selection === selection))
			);
		}),
	);
};

export const getOptimisticMarkers = (
	tabId: string | null,
	compositionId: string,
	markers: readonly EditorMarker[],
) => {
	setInsertions(matchMountedMarkers(tabId, compositionId, markers));
	return [
		...markers.map((marker) => ({
			...marker,
			markerId: getMarkerId(marker.track.sequence.id),
		})),
		...insertions.flatMap(({marker, mountedSequenceId}) =>
			marker.compositionId === compositionId && mountedSequenceId === null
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
