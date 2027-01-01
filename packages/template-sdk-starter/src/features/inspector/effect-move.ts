import {
  getEditorSequenceReorderInsertionIndex,
  getTimelineEffectReorderSelection,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
} from "@remotion/sdk";

export const getEffectMove = ({
  nodePathInfo,
  effectIndex,
  direction,
  selectedItems,
  effectCount,
  editable,
}: {
  readonly nodePathInfo: SequenceNodePathInfo;
  readonly effectIndex: number;
  readonly direction: "up" | "down";
  readonly selectedItems: readonly EditorSelectionItem[];
  readonly effectCount: number;
  readonly editable: readonly boolean[];
}): { effectIndices: readonly number[]; toIndex: number } | null => {
  const effectIndices = getTimelineEffectReorderSelection({
    draggedItem: { type: "sequence-effect", nodePathInfo, i: effectIndex },
    selectedItems,
    effects: editable.map((canReorder) => ({ canReorder })),
  });
  if (effectIndices === null) {
    return null;
  }

  const targetIndex =
    direction === "up"
      ? Math.min(...effectIndices) - 1
      : Math.max(...effectIndices) + 1;
  if (targetIndex >= effectCount || !editable[targetIndex]) {
    return null;
  }

  const toIndex = getEditorSequenceReorderInsertionIndex({
    sourceIndexes: effectIndices,
    targetIndex,
    position: direction === "up" ? "before" : "after",
  });
  return toIndex === null ? null : { effectIndices, toIndex };
};
