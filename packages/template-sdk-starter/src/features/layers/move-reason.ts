import type { EditorSequenceMoveReason } from "@remotion/sdk";

export const getMoveReasonText = (
  reason: EditorSequenceMoveReason,
  label: string,
) => {
  const texts: Record<EditorSequenceMoveReason, string> = {
    "mixed-selection": `${label} is selected together with items that are not layers. Select only layers to move them.`,
    "not-linked-to-source": `${label} is not linked to the source code and cannot be moved on the timeline.`,
    "inside-series": `The series around ${label} determines its time. It cannot be moved on the timeline.`,
    "track-container": `${label} is a track. Move the layers inside it instead.`,
    "source-unknown": `The source code of ${label} could not be read. Try again when the preview is ready.`,
    "no-from-prop": `${label} has no "from" prop and cannot be moved on the timeline.`,
    "from-not-static": `The "from" prop of ${label} is computed or has keyframes. Edit it in the code instead.`,
  };
  return texts[reason];
};
