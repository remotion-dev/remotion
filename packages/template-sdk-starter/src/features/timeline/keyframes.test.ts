import { expect, test } from "bun:test";
import {
  createEditorSelectionController,
  type EditorKeyframeEasingSegment,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import type { ActionCore } from "../editor/use-editor-actions";
import { createKeyframeActions } from "./actions";
import {
  getEasingSelectionItem,
  getKeyframeSelectableItems,
  type KeyframedProp,
  type KeyframeSelectableItem,
} from "./keyframes";

const nodePathInfo: SequenceNodePathInfo = {
  sequenceSubscriptionKey: {
    absolutePath: "/src/Comp.tsx",
    nodePath: ["children", 0, "openingElement"],
    sequenceKeys: [],
    effectKeys: [],
    videoConfigValues: null,
  },
  auxiliaryKeys: ["controls", "volume"],
  index: 0,
  numberOfSequencesWithThisNodePath: 1,
  supportsEffects: true,
};

const linear = { type: "linear" } as const;

const segment = (
  segmentIndex: number,
  fromFrame: number,
  toFrame: number,
): EditorKeyframeEasingSegment => ({
  segmentIndex,
  fromFrame,
  toFrame,
  easing: linear,
});

const describeItem = (item: KeyframeSelectableItem) =>
  item.type === "keyframe"
    ? `kf:${item.frame}`
    : `ease:${item.fromFrame}-${item.toFrame}:${item.segmentIndex}`;

test("looped keyframes keep every pass easing segment in selectable order", () => {
  const prop = {
    rowNodePathInfo: nodePathInfo,
    keyframes: [5, 25, 35, 55, 65, 85].map((frame) => ({ frame, value: 0 })),
    easingSegments: [segment(0, 5, 25), segment(0, 35, 55), segment(0, 65, 85)],
  };

  expect(getKeyframeSelectableItems([prop]).map(describeItem)).toEqual([
    "kf:5",
    "ease:5-25:0",
    "kf:25",
    "kf:35",
    "ease:35-55:0",
    "kf:55",
    "kf:65",
    "ease:65-85:0",
    "kf:85",
  ]);
});

test("standard multi-segment keyframes keep every easing segment in selectable order", () => {
  const prop = {
    rowNodePathInfo: nodePathInfo,
    keyframes: [0, 10, 20].map((frame) => ({ frame, value: frame })),
    easingSegments: [segment(0, 0, 10), segment(1, 10, 20)],
  };

  expect(getKeyframeSelectableItems([prop]).map(describeItem)).toEqual([
    "kf:0",
    "ease:0-10:0",
    "kf:10",
    "ease:10-20:1",
    "kf:20",
  ]);
});

test("selectKeyframe Shift-selects every looped easing pass", () => {
  const selection = createEditorSelectionController();
  const prop = {
    rowNodePathInfo: nodePathInfo,
    keyframes: [5, 25, 35, 55, 65, 85].map((frame) => ({ frame, value: 0 })),
    easingSegments: [segment(0, 5, 25), segment(0, 35, 55), segment(0, 65, 85)],
  } as KeyframedProp;
  const actions = createKeyframeActions({
    ref: {
      current: {
        host: { controller: { selection } },
        keyframedProps: [prop],
      },
    },
  } as unknown as ActionCore);

  actions.selectKeyframe(getEasingSelectionItem(prop, prop.easingSegments[0]), {
    mode: "replace",
  });
  actions.selectKeyframe(getEasingSelectionItem(prop, prop.easingSegments[2]), {
    mode: "range",
  });

  expect(
    selection
      .getSnapshot()
      .selectedItems.map((item) =>
        item.type === "easing"
          ? `ease:${item.fromFrame}-${item.toFrame}:${item.segmentIndex}`
          : item.type,
      ),
  ).toEqual(["ease:5-25:0", "ease:35-55:0", "ease:65-85:0"]);
});
