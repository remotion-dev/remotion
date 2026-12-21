import {Internals} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {areEditorSequenceNodesJsxSiblings} from './sequence-jsx-siblings';
import {getEditorSequenceReorderSelection} from './sequence-reorder';
import type {TimelineLayerReorderReason} from './timeline-layer-reorder';

const SERIES_SEQUENCE_IDENTITY = 'dev.remotion.remotion.Series.Sequence';

/** The clips that a drag in a `<Series>` moves, as `getTimelineSeriesReorderSources()` returns them. */
export type TimelineSeriesReorderSources<Item extends EditorLayer> = {
	/** The `<Series.Sequence>` layers of the series, in timeline order. */
	readonly siblings: readonly Item[];
	/** The moved clips, in the order of the selection. */
	readonly sourceInfos: readonly SequenceNodePathInfo[];
	readonly sourceIndexes: readonly number[];
	readonly fileName: string;
};

export type TimelineSeriesReorderSourcesResult<Item extends EditorLayer> =
	| {
			readonly canReorder: true;
			readonly sources: TimelineSeriesReorderSources<Item>;
	  }
	| {
			readonly canReorder: false;
			/** Why the drag does not start. The application writes the text. */
			readonly reason: TimelineLayerReorderReason;
	  };

export type TimelineSeriesReorderTarget<Item extends EditorLayer> =
	| {
			readonly canDrop: true;
			/** The clip to drop before or after, `null` if the series has no other clip. */
			readonly item: Item | null;
			readonly position: 'before' | 'after';
			/** `false` if the clips are already in this order. */
			readonly changesOrder: boolean;
	  }
	| {
			readonly canDrop: false;
			/** Why the clips cannot be dropped here. The application writes the text. */
			readonly reason: TimelineLayerReorderReason;
	  };

/**
 * The clips that move when a `<Series.Sequence>` is dragged in its series:
 * the selected clips if the dragged clip is one of them, otherwise only the
 * dragged clip. They must be clips of the same series, in one file, and
 * written once in the code.
 */
export const getTimelineSeriesReorderSources = <Item extends EditorLayer>({
	items,
	draggedItemId,
	selectedItems,
}: {
	/** The layers of the timeline. */
	readonly items: readonly Item[];
	/** `sequence.id` of the dragged clip. */
	readonly draggedItemId: string;
	readonly selectedItems: readonly EditorSelectionItem[];
}): TimelineSeriesReorderSourcesResult<Item> => {
	const draggedItem = items.find((item) => item.sequence.id === draggedItemId);
	if (
		!draggedItem?.nodePathInfo ||
		draggedItem.sequence.controls?.componentIdentity !==
			SERIES_SEQUENCE_IDENTITY
	) {
		return {canReorder: false, reason: 'not-series-sequence'};
	}

	const siblings = items.filter(
		(item) =>
			item.sequence.parent === draggedItem.sequence.parent &&
			item.sequence.controls?.componentIdentity === SERIES_SEQUENCE_IDENTITY,
	);
	const sourceInfos = getEditorSequenceReorderSelection({
		draggedItem: {type: 'sequence', nodePathInfo: draggedItem.nodePathInfo},
		selectedItems,
	});
	const sourceKeys = sourceInfos.map((info) =>
		Internals.makeSequencePropsSubscriptionKey(info.sequenceSubscriptionKey),
	);
	const sourceIndexes = sourceKeys.map((key) =>
		siblings.findIndex(
			(item) =>
				item.nodePathInfo !== null &&
				Internals.makeSequencePropsSubscriptionKey(
					item.nodePathInfo.sequenceSubscriptionKey,
				) === key,
		),
	);
	const fileName =
		draggedItem.nodePathInfo.sequenceSubscriptionKey.absolutePath;
	if (sourceIndexes.some((index) => index === -1)) {
		return {canReorder: false, reason: 'not-sibling'};
	}

	for (const info of sourceInfos) {
		if (info.numberOfSequencesWithThisNodePath !== 1) {
			return {canReorder: false, reason: 'repeated'};
		}

		if (info.sequenceSubscriptionKey.absolutePath !== fileName) {
			return {canReorder: false, reason: 'not-sibling'};
		}
	}

	return {
		canReorder: true,
		sources: {siblings, sourceInfos, sourceIndexes, fileName},
	};
};

/**
 * Whether the dragged clips can be dropped at a seam of the series. Seam `i`
 * is the start of `siblings[i]`; seam `siblings.length` is the end of the
 * last clip. A clip with an infinite `durationInFrames` must stay last.
 */
export const getTimelineSeriesReorderTarget = <Item extends EditorLayer>({
	sources: {siblings, sourceInfos, sourceIndexes},
	seamIndex,
}: {
	readonly sources: TimelineSeriesReorderSources<Item>;
	readonly seamIndex: number;
}): TimelineSeriesReorderTarget<Item> => {
	const candidates = siblings.flatMap((item, index) =>
		sourceIndexes.includes(index) ? [] : [{item, index}],
	);
	const movedItems = siblings.filter((_, index) =>
		sourceIndexes.includes(index),
	);
	const insertionIndex =
		seamIndex - sourceIndexes.filter((index) => index < seamIndex).length;
	const reordered = candidates.map(({item}) => item);
	reordered.splice(insertionIndex, 0, ...movedItems);
	if (
		reordered
			.slice(0, -1)
			.some(
				(item) =>
					item.sequence.controls?.runtimeValues.getSnapshot()
						.durationInFrames === Infinity,
			)
	) {
		return {canDrop: false, reason: 'infinite-duration'};
	}

	const changesOrder = reordered.some(
		(item, index) => item !== siblings[index],
	);
	const next = candidates[insertionIndex];
	const candidate = next ?? candidates.at(-1);
	const candidateNodePathInfo = candidate?.item.nodePathInfo;
	if (changesOrder) {
		if (!candidateNodePathInfo) {
			return {canDrop: false, reason: 'not-linked-to-source'};
		}

		if (candidateNodePathInfo.numberOfSequencesWithThisNodePath !== 1) {
			return {canDrop: false, reason: 'repeated'};
		}

		if (
			sourceInfos.some(
				(info) =>
					!areEditorSequenceNodesJsxSiblings({
						source: info.sequenceSubscriptionKey,
						target: candidateNodePathInfo.sequenceSubscriptionKey,
					}),
			)
		) {
			return {canDrop: false, reason: 'not-sibling'};
		}
	}

	return {
		canDrop: true,
		item: candidate?.item ?? null,
		position: next ? 'before' : 'after',
		changesOrder,
	};
};
