import { expect, test } from "bun:test";
import type { EditorSequenceMoveReason } from "@remotion/sdk";
import { getMoveReasonText } from "./move-reason";

test("a layer that cannot be moved has a text for each reason", () => {
  const texts: Record<EditorSequenceMoveReason, string> = {
    "mixed-selection":
      "Title is selected together with items that are not layers. Select only layers to move them.",
    "not-linked-to-source":
      "Title is not linked to the source code and cannot be moved on the timeline.",
    "inside-series":
      "The series around Title determines its time. It cannot be moved on the timeline.",
    "track-container": "Title is a track. Move the layers inside it instead.",
    "source-unknown":
      "The source code of Title could not be read. Try again when the preview is ready.",
    "no-from-prop":
      'Title has no "from" prop and cannot be moved on the timeline.',
    "from-not-static":
      'The "from" prop of Title is computed or has keyframes. Edit it in the code instead.',
  };

  for (const [reason, text] of Object.entries(texts)) {
    expect(getMoveReasonText(reason as EditorSequenceMoveReason, "Title")).toBe(
      text,
    );
  }
});
