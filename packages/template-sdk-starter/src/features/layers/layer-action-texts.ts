import type {
  SequenceNodePathInfo,
  TimelineLayerReorderReason,
} from "@remotion/sdk";

export const getReorderReasonText = (reason: TimelineLayerReorderReason) => {
  const texts: Record<TimelineLayerReorderReason, string> = {
    "not-linked-to-source":
      "This layer is not linked to the source code and cannot be reordered.",
    "not-series-sequence":
      "Only the clips of one <Series> can be reordered together.",
    "is-source": "Drop the layers onto another layer to reorder them.",
    repeated:
      "Layers that the code renders more than once cannot be reordered.",
    "not-sibling": "Selected layers must be direct JSX siblings to reorder.",
    "infinite-duration":
      "A <Series.Sequence> with an infinite duration must stay the last one.",
    "no-change": "This layer cannot be moved further.",
  };
  return texts[reason];
};

/** Asks before layers that the code renders more than once are duplicated or deleted. */
export const getRepeatedLayersConfirmation = (
  action: "duplicate" | "delete",
  layers: readonly SequenceNodePathInfo[],
) => {
  const consequence =
    action === "duplicate"
      ? layers.length === 1
        ? "Duplicating inserts another copy."
        : "Duplicating inserts another copy of each."
      : "Deleting removes all instances.";
  if (layers.length === 1) {
    return `This layer is rendered ${layers[0].numberOfSequencesWithThisNodePath} times by the code. ${consequence} Continue?`;
  }

  return `${layers.length} selected layers are rendered more than once by the code. ${consequence} Continue?`;
};
