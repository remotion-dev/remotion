import {Internals, type SequencePropsSubscriptionKey} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {areEditorSequenceNodesJsxSiblings} from './sequence-jsx-siblings';
import {
	getEditorSequenceReorderInsertionIndex,
	getEditorSequenceReorderSelection,
} from './sequence-reorder';

export type TimelineLayerReorderReason =
	| 'not-linked-to-source'
	| 'not-series-sequence'
	| 'is-source'
	| 'repeated'
	| 'not-sibling'
	| 'infinite-duration'
	| 'no-change';

/** The layers that a drag moves, as `getTimelineLayerReorderSources()` returns them. */
export type TimelineLayerReorderSources = {
	readonly sourceNodePaths: readonly SequencePropsSubscriptionKey[];
	readonly sourceNodePathKeys: readonly string[];
	readonly siblingIndexes: readonly number[];
	readonly parentId: string | null;
	readonly fileName: string;
};

/** A row of the timeline: a layer and its position among the rows of its parent. */
export type TimelineLayerReorderRow = {
	readonly track: EditorLayer;
	readonly siblingIndex: number;
};

export type TimelineLayerReorderSourcesResult<Row> =
	| {
			readonly canReorder: true;
			readonly sources: TimelineLayerReorderSources;
			/** The rows of the moved layers, in the order of their siblings. */
			readonly rows: Row[];
	  }
	| {
			readonly canReorder: false;
			/** Why the drag does not start. The application writes the text. */
			readonly reason: TimelineLayerReorderReason;
	  };

export type TimelineLayerReorderTarget =
	| {
			readonly canDrop: true;
			readonly position: 'before' | 'after';
	  }
	| {
			readonly canDrop: false;
			/** Why the layers cannot be dropped here. The application writes the text. */
			readonly reason: TimelineLayerReorderReason;
	  };

/**
 * The position of each layer among the layers of the same parent, in the
 * order of `layers`. This is the `siblingIndex` that
 * `getTimelineLayerReorderSources()` and `getTimelineLayerReorderTarget()`
 * take.
 */
export const getTimelineLayerSiblingIndexes = ({
	layers,
}: {
	/** The layers of the timeline, in the order of their rows. */
	readonly layers: readonly EditorLayer[];
}): number[] => {
	const counts = new Map<string | null, number>();
	return layers.map(({sequence}) => {
		const index = counts.get(sequence.parent) ?? 0;
		counts.set(sequence.parent, index + 1);
		return index;
	});
};

/**
 * The layers that move when a layer row is dragged: the selected layers if
 * the dragged layer is one of them, otherwise only the dragged layer. They
 * must be in `rows`, share the parent and the file of the dragged layer, and
 * be written once in the code.
 */
export const getTimelineLayerReorderSources = <
	Row extends TimelineLayerReorderRow,
>({
	nodePathInfo,
	parentId,
	fileName,
	selectedItems,
	rows,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly parentId: string | null;
	/** The file of the dragged layer, as the application names it. */
	readonly fileName: string;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly rows: readonly Row[];
}): TimelineLayerReorderSourcesResult<Row> => {
	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const selectedNodePathInfos = getEditorSequenceReorderSelection({
		draggedItem: {type: 'sequence', nodePathInfo},
		selectedItems,
	});
	const sourceRows = selectedNodePathInfos.map((info) => {
		const key = Internals.makeSequencePropsSubscriptionKey(
			info.sequenceSubscriptionKey,
		);
		return rows.find(
			(row) =>
				row.track.nodePathInfo !== null &&
				Internals.makeSequencePropsSubscriptionKey(
					row.track.nodePathInfo.sequenceSubscriptionKey,
				) === key,
		);
	});
	for (let index = 0; index < sourceRows.length; index++) {
		const row = sourceRows[index];
		if (!row || row.track.sequence.parent !== parentId) {
			return {canReorder: false, reason: 'not-sibling'};
		}

		if (selectedNodePathInfos[index].numberOfSequencesWithThisNodePath !== 1) {
			return {canReorder: false, reason: 'repeated'};
		}

		if (
			selectedNodePathInfos[index].sequenceSubscriptionKey.absolutePath !==
			nodePath.absolutePath
		) {
			return {canReorder: false, reason: 'not-sibling'};
		}
	}

	const orderedSourceRows = sourceRows
		.map((row) => row!)
		.sort((left, right) => left.siblingIndex - right.siblingIndex);

	return {
		canReorder: true,
		sources: {
			fileName,
			sourceNodePaths: selectedNodePathInfos.map(
				(info) => info.sequenceSubscriptionKey,
			),
			sourceNodePathKeys: selectedNodePathInfos.map((info) =>
				Internals.makeSequencePropsSubscriptionKey(
					info.sequenceSubscriptionKey,
				),
			),
			parentId,
			siblingIndexes: sourceRows.map((row) => row!.siblingIndex),
		},
		rows: orderedSourceRows,
	};
};

/**
 * Whether the dragged layers can be dropped before or after a layer row.
 * The target must be another layer with the same parent and file, a direct
 * JSX sibling of every moved layer, written once in the code, and the drop
 * must change the order.
 */
export const getTimelineLayerReorderTarget = ({
	sources,
	nodePathInfo,
	parentId,
	fileName,
	siblingIndex,
	position,
}: {
	readonly sources: TimelineLayerReorderSources;
	readonly nodePathInfo: SequenceNodePathInfo | null;
	readonly parentId: string | null;
	/** The file of the target layer, `null` if it is not known. */
	readonly fileName: string | null;
	readonly siblingIndex: number;
	readonly position: 'before' | 'after';
}): TimelineLayerReorderTarget => {
	if (!nodePathInfo || !fileName) {
		return {canDrop: false, reason: 'not-linked-to-source'};
	}

	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	if (
		sources.sourceNodePathKeys.includes(
			Internals.makeSequencePropsSubscriptionKey(nodePath),
		)
	) {
		return {canDrop: false, reason: 'is-source'};
	}

	if (nodePathInfo.numberOfSequencesWithThisNodePath !== 1) {
		return {canDrop: false, reason: 'repeated'};
	}

	if (
		sources.parentId !== parentId ||
		sources.fileName !== fileName ||
		sources.sourceNodePaths.some(
			(sourceNodePath) =>
				!areEditorSequenceNodesJsxSiblings({
					source: sourceNodePath,
					target: nodePath,
				}),
		)
	) {
		return {canDrop: false, reason: 'not-sibling'};
	}

	const insertionIndex = getEditorSequenceReorderInsertionIndex({
		sourceIndexes: sources.siblingIndexes,
		targetIndex: siblingIndex,
		position,
	});

	if (insertionIndex === null) {
		return {canDrop: false, reason: 'no-change'};
	}

	return {canDrop: true, position};
};
