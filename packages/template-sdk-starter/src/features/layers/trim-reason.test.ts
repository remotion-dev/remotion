import { expect, test } from "bun:test";
import type { TimelineLayerTrimReason } from "@remotion/sdk";
import { getTrimReasonText } from "./trim-reason";

test("a layer that cannot be trimmed has a text for each reason", () => {
  const texts: Record<TimelineLayerTrimReason, string> = {
    "mixed-selection":
      "Title is selected together with items that are not layers. Select only layers to trim them.",
    "not-linked-to-source":
      "Title is not linked to the source code and cannot be trimmed on the timeline.",
    "track-container": "Title is a track. Trim the layers inside it instead.",
    "inside-series":
      "The series around Title determines its time. It cannot be trimmed on the timeline.",
    looped: "Title is looped and cannot be trimmed on the timeline.",
    "unsupported-layer-type": "Title cannot be trimmed on the timeline.",
    "source-unknown":
      "The source code of Title could not be read. Try again when the preview is ready.",
    "no-from-prop":
      'Title has no "from" prop and cannot be trimmed on the timeline.',
    "from-not-static":
      'The "from" prop of Title is computed or has keyframes. Edit it in the code instead.',
    "no-duration-prop":
      'Title has no "durationInFrames" prop and cannot be trimmed on the timeline.',
    "duration-not-static":
      'The "durationInFrames" prop of Title is computed or has keyframes. Edit it in the code instead.',
    "no-trim-before-prop":
      'Title has no "trimBefore" prop and cannot be trimmed on the timeline.',
    "trim-before-not-static":
      'The "trimBefore" prop of Title is computed or has keyframes. Edit it in the code instead.',
    "unknown-media-duration":
      "The length of the media of Title is not known yet. Try again when it has loaded.",
  };

  for (const [reason, text] of Object.entries(texts)) {
    expect(getTrimReasonText(reason as TimelineLayerTrimReason, "Title")).toBe(
      text,
    );
  }
});
