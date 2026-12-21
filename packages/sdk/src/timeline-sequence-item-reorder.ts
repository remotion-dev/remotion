import type {ReorderSequencePosition} from '@remotion/studio-shared';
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

export type SequenceReorderDragData = {
	readonly sourceNodePaths: readonly SequencePropsSubscriptionKey[];
	readonly sourceNodePathKeys: readonly string[];
	readonly siblingIndexes: readonly number[];
	readonly parentId: string | null;
	readonly fileName: string;
};

export type SequenceDropTarget =
	| {
			readonly type: 'valid';
			readonly dragData: SequenceReorderDragData;
			readonly position: ReorderSequencePosition;
	  }
	| {
			readonly type: 'invalid';
			readonly reason: string;
	  };

export const getSequenceDropTarget = ({
	nodePath,
	nodePathKey,
	source,
	numberOfSequencesWithThisNodePath,
	parentId,
	siblingIndex,
	dragData,
	before,
}: {
	nodePath: SequencePropsSubscriptionKey | null;
	nodePathKey: string | null;
	source: string | null;
	numberOfSequencesWithThisNodePath: number | null;
	parentId: string | null;
	siblingIndex: number;
	dragData: SequenceReorderDragData;
	before: boolean | null;
}): SequenceDropTarget | null => {
	if (!nodePath || !nodePathKey || !source) {
		return {
			type: 'invalid',
			reason: 'This sequence cannot be reordered from source.',
		};
	}

	if (dragData.sourceNodePathKeys.includes(nodePathKey)) {
		return {
			type: 'invalid',
			reason: 'Drop onto another sequence to reorder.',
		};
	}

	if (numberOfSequencesWithThisNodePath !== 1) {
		return {
			type: 'invalid',
			reason: 'Programmatically duplicated sequences cannot be reordered.',
		};
	}

	if (
		dragData.parentId !== parentId ||
		dragData.fileName !== source ||
		dragData.sourceNodePaths.some(
			(sourceNodePath) =>
				!areEditorSequenceNodesJsxSiblings({
					source: sourceNodePath,
					target: nodePath,
				}),
		)
	) {
		return {
			type: 'invalid',
			reason: 'Sequences can only be reordered with direct JSX siblings.',
		};
	}

	if (before === null) {
		return null;
	}

	const insertionIndex = getEditorSequenceReorderInsertionIndex({
		sourceIndexes: dragData.siblingIndexes,
		targetIndex: siblingIndex,
		position: before ? 'before' : 'after',
	});

	if (insertionIndex === null) {
		return {
			type: 'invalid',
			reason: 'This sequence is already in that position.',
		};
	}

	return {
		type: 'valid',
		dragData,
		position: before ? ('before' as const) : ('after' as const),
	};
};

export const getSequenceReorderDragData = <
	Row extends {readonly track: EditorLayer; readonly siblingIndex: number},
>({
	nodePathInfo,
	selectedItems,
	rows,
	parentId,
	nodePath,
	source,
}: {
	nodePathInfo: SequenceNodePathInfo;
	selectedItems: readonly EditorSelectionItem[];
	rows: readonly Row[];
	parentId: string | null;
	nodePath: SequencePropsSubscriptionKey;
	source: string;
}): {dragData: SequenceReorderDragData; orderedSourceRows: Row[]} | null => {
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
	if (
		sourceRows.some(
			(row, index) =>
				!row ||
				row.track.sequence.parent !== parentId ||
				selectedNodePathInfos[index].numberOfSequencesWithThisNodePath !== 1 ||
				selectedNodePathInfos[index].sequenceSubscriptionKey.absolutePath !==
					nodePath.absolutePath,
		)
	) {
		return null;
	}

	const orderedSourceRows = sourceRows
		.map((row) => row!)
		.sort((left, right) => left.siblingIndex - right.siblingIndex);

	const dragData: SequenceReorderDragData = {
		fileName: source,
		sourceNodePaths: selectedNodePathInfos.map(
			(info) => info.sequenceSubscriptionKey,
		),
		sourceNodePathKeys: selectedNodePathInfos.map((info) =>
			Internals.makeSequencePropsSubscriptionKey(info.sequenceSubscriptionKey),
		),
		parentId,
		siblingIndexes: sourceRows.map((row) => row!.siblingIndex),
	};

	return {dragData, orderedSourceRows};
};
