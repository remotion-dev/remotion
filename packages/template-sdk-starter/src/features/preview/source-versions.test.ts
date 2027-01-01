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
  const shown: Record<string, Record<string, unknown>> = {};
  const canvas = createEditorController();
  const controller: EditorController = {
    ...canvas,
    optimisticValues: {
      set: ({ nodePathInfo, effectIndex, key, value }) => {
        const node = String(nodePathInfo.sequenceSubscriptionKey.nodePath[1]);
        shown[node] = {
          ...shown[node],
          [effectIndex === null ? key : `effects.${effectIndex}.${key}`]: value,
        };
      },
      clear: (nodePathInfo) => {
        cleared.push(nodePathInfo.sequenceSubscriptionKey.nodePath);
        delete shown[String(nodePathInfo.sequenceSubscriptionKey.nodePath[1])];
      },
    },
    remapSequenceNodePaths: (remappings) => {
      remapped.push(remappings);
      canvas.remapSequenceNodePaths(remappings);
      const moved = remappings.flatMap(({ oldNodePath, newNodePath }) => {
        const values =
          oldNodePath === null ? undefined : shown[String(oldNodePath[1])];
        return values === undefined || oldNodePath === null
          ? []
          : [{ oldNodePath, newNodePath, values }];
      });
      for (const { oldNodePath } of moved) {
        delete shown[String(oldNodePath[1])];
      }

      for (const { newNodePath, values } of moved) {
        if (newNodePath !== null) shown[String(newNodePath[1])] = values;
      }
    },
  };
  return {
    controller,
    tracker: createSourceVersionTracker(controller),
    cleared,
    remapped,
    shown,
  };
};

const opacity = (nodePath: SequenceNodePath, value: number) => ({
  nodePathInfo: info(file, nodePath),
  effectIndex: null,
  key: "style.opacity",
  value: { type: "static" as const, value },
});

const translate = (nodePath: SequenceNodePath, value: string) => ({
  nodePathInfo: info(file, nodePath),
  effectIndex: null,
  key: "style.translate",
  value: { type: "static" as const, value },
});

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
  const { tracker, shown } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);
  tracker.optimisticValues.set(opacity(path(0), 0.5));
  tracker.setMounted(2);
  expect(shown).toEqual({
    0: { "style.opacity": { type: "static", value: 0.5 } },
  });
});

test("cancelling a later preview keeps the optimistic value of an earlier edit until its version is mounted", () => {
  const { tracker, shown } = setup();
  tracker.setMounted(1);
  tracker.optimisticValues.set(translate(path(0), "30px 0px"));
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);

  tracker.optimisticValues.set(opacity(path(0), 0.8));
  tracker.optimisticValues.clear(info(file, path(0)));
  expect(shown).toEqual({
    0: { "style.translate": { type: "static", value: "30px 0px" } },
  });

  tracker.optimisticValues.set(translate(path(0), "50px 0px"));
  tracker.optimisticValues.clear(info(file, path(0)));
  expect(shown).toEqual({
    0: { "style.translate": { type: "static", value: "30px 0px" } },
  });

  tracker.setMounted(2);
  expect(shown).toEqual({});
});

test("an optimistic value follows its node when a move is mounted", () => {
  const { tracker, shown } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [move(0, 1), move(1, 0)],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.set(opacity(path(0), 0.13));
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 3);

  tracker.setMounted(2);
  expect(shown).toEqual({
    1: { "style.opacity": { type: "static", value: 0.13 } },
  });

  tracker.setMounted(3);
  expect(shown).toEqual({});
});

test("a canvas drag of a node that a queued move moved stays on that node", () => {
  const { tracker, controller, shown } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [move(0, 1), move(1, 0)],
    rewrittenFiles: [],
  });
  controller.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 3);

  tracker.setMounted(2);
  expect(shown).toEqual({
    1: { "style.translate": { type: "static", value: "40px 0px" } },
  });

  tracker.setMounted(3);
  expect(shown).toEqual({});
});

test("the optimistic value of a removed node is dropped with its pending clear", () => {
  const { tracker, controller, shown } = setup();
  tracker.setMounted(1);
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [move(0, null), move(1, 0)],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.set(translate(path(0), "30px 0px"));
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 3);

  tracker.setMounted(2);
  expect(shown).toEqual({});

  controller.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.setMounted(3);
  expect(shown).toEqual({
    0: { "style.translate": { type: "static", value: "40px 0px" } },
  });
});

test("cancelling a preview after a canvas commit keeps the committed value and earlier edits of other props", () => {
  const { tracker, controller, shown } = setup();
  tracker.setMounted(1);
  tracker.optimisticValues.set(opacity(path(0), 0.5));
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);
  tracker.optimisticValues.set(translate(path(0), "30px 0px"));
  tracker.queueChange({
    version: 3,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 3);

  // The canvas shows its value itself, then the editor reports it when it
  // writes the change.
  controller.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.queueChange({
    version: 4,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 4);

  tracker.optimisticValues.set(opacity(path(0), 0.8));
  tracker.optimisticValues.clear(info(file, path(0)));
  expect(shown).toEqual({
    0: {
      "style.opacity": { type: "static", value: 0.5 },
      "style.translate": { type: "static", value: "40px 0px" },
    },
  });

  tracker.setMounted(4);
  expect(shown).toEqual({});
});

test("a canvas commit that is not written gives way to the pending value of the earlier edit", () => {
  const { tracker, controller, shown } = setup();
  tracker.setMounted(1);
  tracker.optimisticValues.set(translate(path(0), "30px 0px"));
  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(info(file, path(0)), 2);

  controller.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.optimisticValues.set(translate(path(0), "40px 0px"));
  tracker.optimisticValues.clear(info(file, path(0)));
  expect(shown).toEqual({
    0: { "style.translate": { type: "static", value: "30px 0px" } },
  });

  tracker.setMounted(2);
  expect(shown).toEqual({});
});

test("the optimistic values of a sequence are the ones it shows, without its effects", () => {
  const { tracker, shown } = setup();
  const node = info(file, path(0));
  const read = () => tracker.getOptimisticValues(node);
  tracker.setMounted(1);
  tracker.optimisticValues.set(translate(path(0), "30px 0px"));
  tracker.optimisticValues.set({
    ...opacity(path(0), 0.5),
    effectIndex: 0,
  });
  tracker.optimisticValues.set(opacity(path(1), 0.2));
  expect(read()).toEqual({
    "style.translate": { type: "static", value: "30px 0px" },
  });

  tracker.queueChange({
    version: 2,
    nodePathRemappings: [],
    rewrittenFiles: [],
  });
  tracker.optimisticValues.clearAtSourceVersion(node, 2);
  tracker.optimisticValues.set(translate(path(0), "50px 0px"));
  expect(read()).toEqual({
    "style.translate": { type: "static", value: "50px 0px" },
  });

  tracker.optimisticValues.clear(node);
  expect(read()).toEqual({
    "style.translate": { type: "static", value: "30px 0px" },
  });
  expect(shown[0]).toMatchObject(read());

  tracker.setMounted(2);
  expect(read()).toEqual({});
});
