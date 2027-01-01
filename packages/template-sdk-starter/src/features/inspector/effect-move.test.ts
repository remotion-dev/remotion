import { expect, test } from "bun:test";
import type { EditorSelectionItem, SequenceNodePathInfo } from "@remotion/sdk";
import { getEffectMove } from "./effect-move";

const nodePathInfo: SequenceNodePathInfo = {
  sequenceSubscriptionKey: {
    absolutePath: "/src/Layers.tsx",
    effectKeys: [],
    nodePath: ["sequence", "a"],
    sequenceKeys: [],
    videoConfigValues: null,
  },
  auxiliaryKeys: [],
  index: 0,
  numberOfSequencesWithThisNodePath: 1,
  supportsEffects: true,
};

const selected = (...indices: number[]): EditorSelectionItem[] =>
  indices.map((i) => ({ type: "sequence-effect", nodePathInfo, i }));

const move = (
  effectIndex: number,
  direction: "up" | "down",
  selectedItems: EditorSelectionItem[],
  editable: boolean[],
) =>
  getEffectMove({
    nodePathInfo,
    effectIndex,
    direction,
    selectedItems,
    effectCount: editable.length,
    editable,
  });

test("selected effects move together when all of them can be edited", () => {
  expect(move(2, "up", selected(1, 2), [true, true, true])).toEqual({
    effectIndices: [1, 2],
    toIndex: 0,
  });
  expect(move(0, "down", selected(0, 1), [true, true, true])).toEqual({
    effectIndices: [0, 1],
    toIndex: 1,
  });
});

test("an effect cannot move if a selected effect that moves with it cannot be edited", () => {
  const editable = [true, false, true, true];
  expect(move(2, "up", selected(1, 2), editable)).toBeNull();
  expect(move(2, "down", selected(1, 2), editable)).toBeNull();
  expect(move(3, "up", selected(1, 3), editable)).toBeNull();
});

test("an effect moves alone if it is not selected, even next to a selected effect that cannot be edited", () => {
  expect(move(3, "up", selected(1), [true, false, true, true])).toEqual({
    effectIndices: [3],
    toIndex: 2,
  });
});

test("an effect cannot move past an effect that cannot be edited or past the end", () => {
  expect(move(2, "up", [], [true, false, true])).toBeNull();
  expect(move(0, "down", [], [true, false, true])).toBeNull();
  expect(move(0, "up", [], [true, true])).toBeNull();
  expect(move(1, "down", [], [true, true])).toBeNull();
});
