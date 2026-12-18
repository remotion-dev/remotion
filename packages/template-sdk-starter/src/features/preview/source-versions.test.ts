import { expect, test } from "bun:test";
import {
  createEditorController,
  type EditorController,
  type EditorSelectionItem,
  type EditorSequenceNodePathRemapping,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import type { SequenceNodePath, SequencePropsSubscriptionKey } from "remotion";
import { createSourceVersionTracker } from "./source-versions";

const file = "/src/Composition.tsx";
const otherFile = "/src/Other.tsx";

const path = (index: number): SequenceNodePath => [
  "children",
  index,
  "openingElement",
];

const key = (
  filePath: string,
  nodePath: SequenceNodePath,
): SequencePropsSubscriptionKey => ({
  absolutePath: filePath,
  nodePath,
  sequenceKeys: [],
  effectKeys: [],
  videoConfigValues: null,
});

const info = (
  filePath: string,
  nodePath: SequenceNodePath,
): SequenceNodePathInfo => ({
  sequenceSubscriptionKey: key(filePath, nodePath),
  auxiliaryKeys: [],
  index: 0,
  numberOfSequencesWithThisNodePath: 1,
  supportsEffects: true,
});

const item = (
  filePath: string,
  nodePath: SequenceNodePath,
): EditorSelectionItem => ({
  type: "sequence",
  nodePathInfo: info(filePath, nodePath),
});

const selectedPaths = (controller: EditorController) =>
  controller.selection.getSnapshot().selectedItems.map((selected) => {
    if (selected.type === "guide") {
      throw new Error("Unexpected guide");
    }

    const { absolutePath, nodePath } =
      selected.nodePathInfo.sequenceSubscriptionKey;
    return `${absolutePath}:${nodePath[1]}`;
  });

const move = (from: number | null, to: number | null) => ({
  filePath: file,
  oldNodePath: from === null ? null : path(from),
  newNodePath: to === null ? null : path(to),
});

const setup = () => {
  const cleared: SequenceNodePath[] = [];
  const remapped: (readonly EditorSequenceNodePathRemapping[])[] = [];
  const canvas = createEditorController();
  const controller: EditorController = {
    ...canvas,
    optimisticValues: {
      set: () => undefined,
      clear: (nodePathInfo) => {
        cleared.push(nodePathInfo.sequenceSubscriptionKey.nodePath);
      },
    },
    remapSequenceNodePaths: (remappings) => {
      remapped.push(remappings);
      canvas.remapSequenceNodePaths(remappings);
    },
  };
  return {
    controller,
    tracker: createSourceVersionTracker(controller),
    cleared,
    remapped,
  };
};

test("a node is followed through the queued changes, one change after another", () => {
  const { tracker } = setup();
  tracker.setMounted("a");
  const node = { filePath: file, nodePath: path(1) };
  expect(tracker.getCurrentNode(node)).toEqual({
    type: "ok",
    node,
  });

  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(1, 2), move(null, 1)],
    rewrittenFiles: [],
  });
  expect(tracker.getCurrentNode(node)).toEqual({
    type: "ok",
    node: { filePath: file, nodePath: path(2) },
  });

  tracker.queueChange({
    version: "c",
    nodePathRemappings: [move(2, 0), move(0, 1), move(1, 2)],
    rewrittenFiles: [],
  });
  expect(tracker.getCurrentNode(node)).toEqual({
    type: "ok",
    node: { filePath: file, nodePath: path(0) },
  });

  tracker.queueChange({
    version: "d",
    nodePathRemappings: [move(0, null)],
    rewrittenFiles: [],
  });
  expect(tracker.getCurrentNode(node)).toEqual({
    type: "removed",
  });
});

test("a node of a rewritten file is unknown until the preview caught up", () => {
  const { tracker } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [move(0, 1)],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  expect(tracker.getCurrentNode({ filePath: file, nodePath: path(0) })).toEqual(
    { type: "unknown" },
  );
  const other = { filePath: otherFile, nodePath: path(0) };
  expect(tracker.getCurrentNode(other)).toEqual({
    type: "ok",
    node: other,
  });

  tracker.setMounted(2);
  expect(tracker.getCurrentNode({ filePath: file, nodePath: path(1) })).toEqual(
    { type: "unknown" },
  );

  tracker.setMounted(3);
  const node = { filePath: file, nodePath: path(1) };
  expect(tracker.getCurrentNode(node)).toEqual({
    type: "ok",
    node,
  });
});

test("mounting a version applies the changes up to it to node paths and selection", () => {
  const { controller, tracker, remapped } = setup();
  tracker.setMounted("a");
  tracker.setSequenceNodePaths({
    x: key(file, path(0)),
    y: key(file, path(1)),
  });
  controller.selection.setSelectedItems([item(file, path(1))]);

  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(1, 2)],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: "c",
    nodePathRemappings: [move(2, 3)],
    rewrittenFiles: [],
  });
  expect(selectedPaths(controller)).toEqual([`${file}:1`]);

  tracker.setMounted("b");
  expect(selectedPaths(controller)).toEqual([`${file}:2`]);
  expect(remapped).toEqual([[move(1, 2)]]);

  tracker.setMounted("c");
  expect(selectedPaths(controller)).toEqual([`${file}:3`]);
  expect(remapped).toEqual([[move(1, 2)], [move(2, 3)]]);
});

test("mounting the newest version directly applies every queued change", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(0, 1)],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: "c",
    nodePathRemappings: [move(1, 2)],
    rewrittenFiles: [],
  });
  tracker.setMounted("c");
  expect(selectedPaths(controller)).toEqual([`${file}:2`]);
});

test("a removed node leaves the selection when the removal is mounted", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  controller.selection.setSelectedItems([
    item(file, path(0)),
    item(file, path(1)),
  ]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(0, null), move(1, 0)],
    rewrittenFiles: [],
  });
  tracker.setMounted("b");
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test("after a free rewrite, items stay selected while their node path is registered", () => {
  const { controller, tracker } = setup();
  tracker.setMounted(1);
  tracker.setSequenceNodePaths({
    x: key(file, path(0)),
    y: key(file, path(1)),
    z: key(otherFile, path(5)),
  });
  controller.selection.setSelectedItems([
    item(file, path(0)),
    item(file, path(1)),
    item(otherFile, path(7)),
  ]);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted(2);
  expect(selectedPaths(controller)).toHaveLength(3);

  tracker.setSequenceNodePaths({ x: key(file, path(0)) });
  expect(selectedPaths(controller)).toEqual([`${file}:0`, `${otherFile}:7`]);

  tracker.setSequenceNodePaths({
    x: key(file, path(0)),
    y: key(file, path(1)),
  });
  expect(selectedPaths(controller)).toEqual([
    `${file}:0`,
    `${file}:1`,
    `${otherFile}:7`,
  ]);

  tracker.setSequenceNodePaths({ x: key(file, path(0)) });
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.setSequenceNodePaths({
    x: key(file, path(0)),
    y: key(file, path(1)),
  });
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test("remappings around a free rewrite are followed and confirmed by the registration", () => {
  const { controller, tracker, remapped } = setup();
  tracker.setMounted(1);
  tracker.setSequenceNodePaths({ x: key(file, path(0)) });
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [move(0, 4)],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted(3);
  expect(remapped).toEqual([[move(0, 4)], []]);
  expect(selectedPaths(controller)).toEqual([`${file}:4`]);
  tracker.setSequenceNodePaths({ x: key(file, path(3)) });
  expect(selectedPaths(controller)).toEqual([]);
});

test("returning to a version restores the selection it was left with", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  const registered = { x: key(file, path(0)), y: key(file, path(1)) };
  tracker.setSequenceNodePaths(registered);
  controller.selection.setSelectedItems([item(file, path(0))]);

  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(0, 1), move(1, 0)],
    rewrittenFiles: [],
  });
  tracker.setMounted("b");
  expect(selectedPaths(controller)).toEqual([`${file}:1`]);
  controller.selection.setSelectedItems([item(file, path(0))]);

  tracker.queueChange({
    version: "a",
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
  tracker.setMounted("a");
  tracker.setSequenceNodePaths(registered);
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);

  controller.selection.setSelectedItems([]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted("b");
  tracker.setSequenceNodePaths(registered);
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);

  controller.selection.setSelectedItems([item(file, path(1))]);
  tracker.queueChange({
    version: "a",
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted("a");
  expect(selectedPaths(controller)).toEqual([]);
});

test("the selection that was left is the one before the changes that are not mounted", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(0, 3)],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: "c",
    nodePathRemappings: [],
    rewrittenFiles: [otherFile],
  });
  tracker.setMounted("c");
  controller.selection.clear();
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [],
    rewrittenFiles: [otherFile],
  });
  tracker.setMounted("b");
  expect(selectedPaths(controller)).toEqual([`${file}:3`]);
});

test("a restored selection only keeps the nodes that are mounted", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  controller.selection.setSelectedItems([
    item(file, path(0)),
    item(otherFile, path(0)),
  ]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted("b");
  tracker.queueChange({
    version: "a",
    nodePathRemappings: [],
    rewrittenFiles: [file],
  });
  tracker.setMounted("a");
  expect(selectedPaths(controller)).toHaveLength(2);
  tracker.setSequenceNodePaths({ x: key(file, path(0)) });
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test("a selection made while a version is pending wins over the restored one", () => {
  const { controller, tracker } = setup();
  tracker.setMounted("a");
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.queueChange({
    version: "b",
    nodePathRemappings: [move(0, 1), move(1, 0)],
    rewrittenFiles: [],
  });
  controller.selection.setSelectedItems([item(file, path(1))]);
  tracker.setMounted("b");
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
});

test("a version that was never queued keeps the queued changes", () => {
  const { controller, tracker } = setup();
  controller.selection.setSelectedItems([item(file, path(0))]);
  tracker.queueChange({
    version: 6,
    nodePathRemappings: [move(0, 1)],
    rewrittenFiles: [],
  });
  tracker.setMounted(5);
  expect(selectedPaths(controller)).toEqual([`${file}:0`]);
  expect(tracker.getCurrentNode({ filePath: file, nodePath: path(0) })).toEqual(
    { type: "ok", node: { filePath: file, nodePath: path(1) } },
  );
  tracker.setMounted(6);
  expect(selectedPaths(controller)).toEqual([`${file}:1`]);
});

test("an optimistic value is cleared when its version or a later one is mounted", () => {
  const { tracker, cleared } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.queueChange({
    version: 4,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(1)), 4);
  expect(cleared).toEqual([]);

  tracker.setMounted(3);
  expect(cleared).toEqual([path(0)]);
  tracker.setMounted(4);
  expect(cleared).toEqual([path(0), path(1)]);
});

test("an optimistic value of a version that is not queued is cleared right away", () => {
  const { tracker, cleared } = setup();
  tracker.setMounted(1);
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 1);
  expect(cleared).toEqual([path(0)]);
});

test("previewing a sequence again keeps its optimistic value when the older edit is mounted", () => {
  const { tracker, cleared } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);
  tracker.optimisticValues.set({
    nodePathInfo: info(file, path(0)),
    effectIndex: null,
    key: "style.opacity",
    value: { type: "static", value: 0.5 },
  });
  tracker.setMounted(2);
  expect(cleared).toEqual([]);
});
