import { expect, test } from "bun:test";
import type {
  SequenceNodePathInfo,
  TimelineLayerReorderReason,
} from "@remotion/sdk";
import {
  getReorderReasonText,
  getRepeatedLayersConfirmation,
} from "./layer-action-texts";

test("a layer that cannot be reordered has a text for each reason", () => {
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

  for (const [reason, text] of Object.entries(texts)) {
    expect(getReorderReasonText(reason as TimelineLayerReorderReason)).toBe(
      text,
    );
  }
});

const repeatedLayer = (instances: number): SequenceNodePathInfo => ({
  sequenceSubscriptionKey: {
    absolutePath: "src/remotion/Layers.tsx",
    nodePath: [0],
    sequenceKeys: [],
    effectKeys: [],
    videoConfigValues: null,
  },
  auxiliaryKeys: [],
  index: 0,
  numberOfSequencesWithThisNodePath: instances,
  supportsEffects: true,
});

test("duplicating or deleting repeated layers asks first", () => {
  expect(getRepeatedLayersConfirmation("duplicate", [repeatedLayer(2)])).toBe(
    "This layer is rendered 2 times by the code. Duplicating inserts another copy. Continue?",
  );
  expect(
    getRepeatedLayersConfirmation("duplicate", [
      repeatedLayer(2),
      repeatedLayer(3),
    ]),
  ).toBe(
    "2 selected layers are rendered more than once by the code. Duplicating inserts another copy of each. Continue?",
  );
  expect(getRepeatedLayersConfirmation("delete", [repeatedLayer(3)])).toBe(
    "This layer is rendered 3 times by the code. Deleting removes all instances. Continue?",
  );
  expect(
    getRepeatedLayersConfirmation("delete", [
      repeatedLayer(2),
      repeatedLayer(2),
    ]),
  ).toBe(
    "2 selected layers are rendered more than once by the code. Deleting removes all instances. Continue?",
  );
});
