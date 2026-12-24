import type { TimelineLayerTrimReason } from "@remotion/sdk";

export const getTrimReasonText = (
  reason: TimelineLayerTrimReason,
  label: string,
) => {
  const texts: Record<TimelineLayerTrimReason, string> = {
    "mixed-selection": `${label} is selected together with items that are not layers. Select only layers to trim them.`,
    "not-linked-to-source": `${label} is not linked to the source code and cannot be trimmed on the timeline.`,
    "track-container": `${label} is a track. Trim the layers inside it instead.`,
    "inside-series": `The series around ${label} determines its time. It cannot be trimmed on the timeline.`,
    looped: `${label} is looped and cannot be trimmed on the timeline.`,
    "unsupported-layer-type": `${label} cannot be trimmed on the timeline.`,
    "source-unknown": `The source code of ${label} could not be read. Try again when the preview is ready.`,
    "no-from-prop": `${label} has no "from" prop and cannot be trimmed on the timeline.`,
    "from-not-static": `The "from" prop of ${label} is computed or has keyframes. Edit it in the code instead.`,
    "no-duration-prop": `${label} has no "durationInFrames" prop and cannot be trimmed on the timeline.`,
    "duration-not-static": `The "durationInFrames" prop of ${label} is computed or has keyframes. Edit it in the code instead.`,
    "no-trim-before-prop": `${label} has no "trimBefore" prop and cannot be trimmed on the timeline.`,
    "trim-before-not-static": `The "trimBefore" prop of ${label} is computed or has keyframes. Edit it in the code instead.`,
    "unknown-media-duration": `The length of the media of ${label} is not known yet. Try again when it has loaded.`,
  };
  return texts[reason];
};
