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
  getKeyframeSelectionAfterInteraction,
  getKeyframeSelectionItem,
  type EasingSelectionItem,
  type KeyframedProp,
  type KeyframeSelectableItem,
  type KeyframeSelectionItem,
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

const rangeSelect = (
  items: readonly KeyframeSelectableItem[],
  first: KeyframeSelectableItem,
  last: KeyframeSelectableItem,
) => {
  const afterFirst = getKeyframeSelectionAfterInteraction({
    currentState: { selectedItems: [], anchor: null },
    clickedItem: first,
    interaction: { mode: "replace" },
    allSelectableItems: items,
  });
  return getKeyframeSelectionAfterInteraction({
    currentState: afterFirst,
    clickedItem: last,
    interaction: { mode: "range" },
    allSelectableItems: items,
  }).selectedItems.map((item) =>
    item.type === "keyframe" || item.type === "easing"
      ? describeItem(item)
      : item.type,
  );
};

test("looped keyframes keep every pass easing segment in Shift-selection", () => {
  const prop = {
    rowNodePathInfo: nodePathInfo,
    keyframes: [5, 25, 35, 55, 65, 85].map((frame) => ({ frame, value: 0 })),
    easingSegments: [segment(0, 5, 25), segment(0, 35, 55), segment(0, 65, 85)],
  };
  const items = getKeyframeSelectableItems([prop]);
  expect(items.map(describeItem)).toEqual([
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

  const firstKeyframe: KeyframeSelectionItem = getKeyframeSelectionItem(
    prop,
    5,
  );
  const lastKeyframe: KeyframeSelectionItem = getKeyframeSelectionItem(
    prop,
    85,
  );
  expect(rangeSelect(items, firstKeyframe, lastKeyframe)).toEqual([
    "kf:5",
    "kf:25",
    "kf:35",
    "kf:55",
    "kf:65",
    "kf:85",
  ]);

  const firstEasing: EasingSelectionItem = getEasingSelectionItem(
    prop,
    prop.easingSegments[0],
  );
  const lastEasing: EasingSelectionItem = getEasingSelectionItem(
    prop,
    prop.easingSegments[2],
  );
  expect(rangeSelect(items, firstEasing, lastEasing)).toEqual([
    "ease:5-25:0",
    "ease:35-55:0",
    "ease:65-85:0",
  ]);
});

test("standard multi-segment keyframes keep every easing segment in Shift-selection", () => {
  const prop = {
    rowNodePathInfo: nodePathInfo,
    keyframes: [0, 10, 20].map((frame) => ({ frame, value: frame })),
    easingSegments: [segment(0, 0, 10), segment(1, 10, 20)],
  };
  const items = getKeyframeSelectableItems([prop]);
  expect(items.map(describeItem)).toEqual([
    "kf:0",
    "ease:0-10:0",
    "kf:10",
    "ease:10-20:1",
    "kf:20",
  ]);

  expect(
    rangeSelect(
      items,
      getKeyframeSelectionItem(prop, 0),
      getKeyframeSelectionItem(prop, 20),
    ),
  ).toEqual(["kf:0", "kf:10", "kf:20"]);

  expect(
    rangeSelect(
      items,
      getEasingSelectionItem(prop, prop.easingSegments[0]),
      getEasingSelectionItem(prop, prop.easingSegments[1]),
    ),
  ).toEqual(["ease:0-10:0", "ease:10-20:1"]);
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
