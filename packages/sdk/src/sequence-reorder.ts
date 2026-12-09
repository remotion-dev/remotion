import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {getEditorSelectionItemKey, type EditorSelectionItem} from './selection';

/** The sequences to move when a timeline drag starts on a sequence. */
export const getEditorSequenceReorderSelection = ({
	draggedItem,
	selectedItems,
}: {
	readonly draggedItem: Extract<EditorSelectionItem, {type: 'sequence'}>;
	readonly selectedItems: readonly EditorSelectionItem[];
}): readonly SequenceNodePathInfo[] => {
	const draggedKey = getEditorSelectionItemKey(draggedItem);
	if (
		selectedItems.length < 2 ||
		selectedItems.some((item) => item.type !== 'sequence') ||
		!selectedItems.some(
			(item) => getEditorSelectionItemKey(item) === draggedKey,
		)
	) {
		return [draggedItem.nodePathInfo];
	}

	return selectedItems.flatMap((item) =>
		item.type === 'sequence' ? [item.nodePathInfo] : [],
	);
};

/** The insertion index after the selected siblings have been removed. */
export const getEditorSequenceReorderInsertionIndex = ({
	sourceIndexes,
	targetIndex,
	position,
}: {
	readonly sourceIndexes: readonly number[];
	readonly targetIndex: number;
	readonly position: 'before' | 'after';
}): number | null => {
	if (
		sourceIndexes.length === 0 ||
		targetIndex < 0 ||
		sourceIndexes.some((index) => index < 0) ||
		sourceIndexes.includes(targetIndex) ||
		new Set(sourceIndexes).size !== sourceIndexes.length
	) {
		return null;
	}

	const sorted = [...sourceIndexes].sort((a, b) => a - b);
	const rawIndex = targetIndex + (position === 'after' ? 1 : 0);
	const insertionIndex =
		rawIndex - sorted.filter((index) => index < rawIndex).length;
	if (
		sorted.every((index, offset) => index === sorted[0] + offset) &&
		insertionIndex === sorted[0]
	) {
		return null;
	}

	return insertionIndex;
};
