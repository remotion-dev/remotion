import type { NodeReference } from "@remotion/codemods";
import {
  getEditorSelectionItemKey,
  remapEditorSelection,
  type EditorController,
  type EditorOptimisticValuesController,
  type EditorOptimisticValuesSetOptions,
  type EditorSelectionItem,
  type EditorSelectionSnapshot,
  type EditorSequenceNodePathRemapping,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import { Internals } from "remotion";
import type { EditorMessage } from "./bridge";

/** The name the editor gives to one version of the project files. */
export type SourceVersion = string | number;

export type SourceChange = {
  /** The version the files have after the change. */
  readonly version: SourceVersion;
  /**
   * How the change moved JSX nodes: the `nodePathRemappings` of a mutation of
   * `@remotion/codemods`. Nodes that are not listed kept their path.
   */
  readonly nodePathRemappings: readonly EditorSequenceNodePathRemapping[];
  /**
   * The files that were rewritten without remappings, such as by typing, an
   * agent or a remote edit. Nothing is known about their nodes afterwards.
   */
  readonly rewrittenFiles: readonly string[];
};

export type CurrentNode =
  | { readonly type: "ok"; readonly node: NodeReference }
  /** A queued change removed the node. */
  | { readonly type: "removed" }
  /** The file was rewritten since the preview was compiled. */
  | { readonly type: "unknown" };

/**
 * Bridges the gap between the files and the preview: an edit is written right
 * away, but the canvas shows it only after the project was compiled again.
 */
export type SourceVersionTracker = {
  /**
   * The files changed while the preview still shows an older version. Call
   * it once per change, in order.
   *
   * The selection at the version that is left is remembered. When the files
   * return to a version, as after undo, name it like before to get its
   * selection back once it is mounted.
   */
  readonly queueChange: (change: SourceChange) => void;
  /**
   * The preview shows `version` now. Call it when the Fast Refresh update of
   * that version starts. The queued changes up to that version are applied
   * to the registered node paths and the selection, and the optimistic values waiting
   * for them are cleared.
   *
   * A version that was never queued is taken for the one the queued changes
   * started from.
   */
  readonly setMounted: (version: SourceVersion) => void;
  /**
   * Where a node that the preview shows is in the newest version of the
   * files, for editing it before the preview caught up.
   */
  readonly getCurrentNode: (node: NodeReference) => CurrentNode;
  /**
   * Registers the node paths with the controller. Items in files that were
   * rewritten without remappings stay selected while their node path is
   * among the registered ones.
   */
  readonly setSequenceNodePaths: EditorController["setSequenceNodePaths"];
  /**
   * `controller.optimisticValues`, plus a clear that waits for a version.
   * `clear()` keeps the values that wait for a version, and values follow
   * their node when a change that moved it is mounted.
   */
  readonly optimisticValues: EditorOptimisticValuesController & {
    /**
     * Remove the optimistic values set until now on the sequence once the
     * preview shows `version` or a later one, so the previewed value stays
     * until the source that holds it is mounted. Values set afterwards stay.
     * Clears right away when no change to `version` is queued. A newer call
     * for the sequence replaces this one.
     */
    readonly clearAtSourceVersion: (
      nodePathInfo: SequenceNodePathInfo,
      version: SourceVersion,
    ) => void;
  };
};

const MAX_QUEUED_CHANGES = 500;
const MAX_REMEMBERED_SELECTIONS = 1000;

const pushChange = (
  changes: readonly SourceChange[],
  change: SourceChange,
): SourceChange[] => {
  if (changes.length < MAX_QUEUED_CHANGES) {
    return [...changes, change];
  }

  const [oldest, next, ...rest] = [...changes, change];
  return [
    {
      version: next.version,
      nodePathRemappings: next.nodePathRemappings,
      rewrittenFiles: [
        ...next.rewrittenFiles,
        ...oldest.rewrittenFiles,
        ...oldest.nodePathRemappings.map(({ filePath }) => filePath),
      ],
    },
    ...rest,
  ];
};

const splitMountedChanges = (
  changes: readonly SourceChange[],
  version: SourceVersion,
) => {
  let index = changes.length - 1;
  while (index >= 0 && changes[index].version !== version) index--;
  return {
    mounted: changes.slice(0, index + 1),
    queued: changes.slice(index + 1),
  };
};

const resolveCurrentNode = (
  changes: readonly SourceChange[],
  node: NodeReference,
): CurrentNode => {
  if (changes.some((change) => change.rewrittenFiles.includes(node.filePath))) {
    return { type: "unknown" };
  }

  let { nodePath } = node;
  for (const change of changes) {
    const current = JSON.stringify(nodePath);
    const remapping = change.nodePathRemappings.find(
      (candidate) =>
        candidate.filePath === node.filePath &&
        candidate.oldNodePath !== null &&
        JSON.stringify(candidate.oldNodePath) === current,
    );
    if (!remapping) continue;
    if (remapping.newNodePath === null) return { type: "removed" };
    nodePath = remapping.newNodePath;
  }

  return { type: "ok", node: { filePath: node.filePath, nodePath } };
};

/**
 * The tracker as the editor uses it when the preview runs in another
 * document. The tracker of the preview does the work; this one forwards to it
 * and keeps a copy of the queued changes to answer `getCurrentNode()`.
 */
export const createRemoteSourceVersionTracker = (
  send: (message: EditorMessage) => void,
) => {
  let changes: SourceChange[] = [];
  const tracker: Omit<SourceVersionTracker, "setMounted"> = {
    queueChange: (change) => {
      changes = pushChange(changes, change);
      send({ type: "queue-change", change });
    },
    getCurrentNode: (node) => resolveCurrentNode(changes, node),
    setSequenceNodePaths: (nodePaths) =>
      send({ type: "set-node-paths", nodePaths }),
    optimisticValues: {
      set: ({ nodePathInfo, effectIndex, key, value }) =>
        send({
          type: "set-optimistic-value",
          nodePathInfo,
          effectIndex,
          key,
          value,
        }),
      clear: (nodePathInfo) =>
        send({
          type: "clear-optimistic-values",
          nodePathInfo,
          atVersion: null,
        }),
      clearAtSourceVersion: (nodePathInfo, version) =>
        send({
          type: "clear-optimistic-values",
          nodePathInfo,
          atVersion: version,
        }),
    },
  };

  return {
    tracker,
    /** The preview shows `version` now. */
    setMounted: (version: SourceVersion) => {
      changes = splitMountedChanges(changes, version).queued;
    },
  };
};

const itemsAreEqual = (
  a: EditorSelectionItem | null,
  b: EditorSelectionItem | null,
) =>
  a === null || b === null
    ? a === b
    : getEditorSelectionItemKey(a) === getEditorSelectionItemKey(b);

export const createSourceVersionTracker = (
  controller: EditorController,
): SourceVersionTracker & {
  /**
   * The canvas set newer optimistic values of the sequence. A clear that
   * still waits for a version must not remove them.
   */
  readonly keepOptimisticValues: (nodePathInfo: SequenceNodePathInfo) => void;
} => {
  const { selection } = controller;
  let mountedVersion: SourceVersion | null = null;
  let changes: SourceChange[] = [];
  const selectionsByVersion = new Map<SourceVersion, EditorSelectionSnapshot>();
  let pendingSelection: {
    readonly version: SourceVersion;
    readonly snapshot: EditorSelectionSnapshot;
    readonly confirmEveryFile: boolean;
  } | null = null;
  let unconfirmedSelection: {
    readonly snapshot: EditorSelectionSnapshot;
    readonly files: ReadonlySet<string> | null;
  } | null = null;
  let optimisticValueClears: {
    readonly nodePathInfo: SequenceNodePathInfo;
    readonly version: SourceVersion;
  }[] = [];
  // The values set through the tracker, oldest first. A pending value waits
  // for a clear in `optimisticValueClears`; the others belong to a preview
  // that is still running.
  let optimisticValues: {
    readonly options: EditorOptimisticValuesSetOptions;
    readonly pending: boolean;
  }[] = [];
  let settingSelection = false;

  selection.subscribe(() => {
    if (!settingSelection) {
      pendingSelection = null;
      unconfirmedSelection = null;
    }
  });

  const setSelection = (snapshot: EditorSelectionSnapshot) => {
    const previous = selection.getSnapshot();
    if (
      previous.selectedItems.length === snapshot.selectedItems.length &&
      previous.selectedItems.every((item, index) =>
        itemsAreEqual(item, snapshot.selectedItems[index]),
      ) &&
      itemsAreEqual(previous.anchor, snapshot.anchor)
    ) {
      return;
    }

    settingSelection = true;
    try {
      selection.setSnapshot(snapshot);
    } finally {
      settingSelection = false;
    }
  };

  const getSequenceKey = (nodePathInfo: SequenceNodePathInfo) =>
    Internals.makeSequencePropsSubscriptionKey(
      nodePathInfo.sequenceSubscriptionKey,
    );

  const getValueKey = (options: EditorOptimisticValuesSetOptions) =>
    `${getSequenceKey(options.nodePathInfo)}\0${options.effectIndex}\0${options.key}`;

  const cancelOptimisticValueClear = (nodePathInfo: SequenceNodePathInfo) => {
    const key = getSequenceKey(nodePathInfo);
    optimisticValueClears = optimisticValueClears.filter(
      (entry) => getSequenceKey(entry.nodePathInfo) !== key,
    );
  };

  // The controller only clears a whole sequence, so the values of the
  // sequence that stay are previewed again.
  const clearOptimisticValues = (
    nodePathInfo: SequenceNodePathInfo,
    keepPending: boolean,
  ) => {
    const key = getSequenceKey(nodePathInfo);
    optimisticValues = optimisticValues.filter(
      (value) =>
        getSequenceKey(value.options.nodePathInfo) !== key ||
        value.pending === keepPending,
    );
    controller.optimisticValues.clear(nodePathInfo);
    for (const { options } of optimisticValues) {
      if (getSequenceKey(options.nodePathInfo) === key) {
        controller.optimisticValues.set(options);
      }
    }
  };

  return {
    queueChange: (change) => {
      let current = pendingSelection?.snapshot ?? null;
      if (current === null) {
        current = remapEditorSelection({
          selection: unconfirmedSelection?.snapshot ?? selection.getSnapshot(),
          edits: changes,
        });
      }

      const currentVersion =
        changes.length > 0
          ? changes[changes.length - 1].version
          : mountedVersion;
      if (currentVersion !== null) {
        selectionsByVersion.delete(currentVersion);
        selectionsByVersion.set(currentVersion, current);
        if (selectionsByVersion.size > MAX_REMEMBERED_SELECTIONS) {
          const oldest = selectionsByVersion.keys().next();
          if (!oldest.done) selectionsByVersion.delete(oldest.value);
        }
      }

      const remembered = selectionsByVersion.get(change.version);
      pendingSelection =
        remembered === undefined
          ? {
              version: change.version,
              snapshot: remapEditorSelection({
                selection: current,
                edits: [change],
              }),
              confirmEveryFile:
                pendingSelection?.confirmEveryFile ??
                (unconfirmedSelection !== null &&
                  unconfirmedSelection.files === null),
            }
          : {
              version: change.version,
              snapshot: remembered,
              confirmEveryFile: true,
            };

      changes = pushChange(changes, change);
    },
    setMounted: (version) => {
      const { mounted, queued } = splitMountedChanges(changes, version);
      changes = queued;
      mountedVersion = version;
      const rewrittenFiles = new Set(
        mounted.flatMap((change) => change.rewrittenFiles),
      );
      for (const { nodePathRemappings } of mounted) {
        settingSelection = true;
        try {
          controller.remapSequenceNodePaths(nodePathRemappings);
        } finally {
          settingSelection = false;
        }

        // Optimistic values are keyed by node path, so they move with their
        // node, like the node paths and the selection.
        const movedFrom = new Map<string, SequenceNodePathInfo>();
        const moved = new Set<string>();
        const remap = (
          nodePathInfo: SequenceNodePathInfo,
        ): SequenceNodePathInfo | null => {
          const { sequenceSubscriptionKey } = nodePathInfo;
          const nodePath = JSON.stringify(sequenceSubscriptionKey.nodePath);
          const remapping = nodePathRemappings.find(
            (candidate) =>
              candidate.filePath === sequenceSubscriptionKey.absolutePath &&
              candidate.oldNodePath !== null &&
              JSON.stringify(candidate.oldNodePath) === nodePath,
          );
          if (
            !remapping ||
            JSON.stringify(remapping.newNodePath) === nodePath
          ) {
            return nodePathInfo;
          }

          const key = getSequenceKey(nodePathInfo);
          movedFrom.set(key, nodePathInfo);
          moved.add(key);
          if (remapping.newNodePath === null) return null;
          const next = {
            ...nodePathInfo,
            sequenceSubscriptionKey: {
              ...sequenceSubscriptionKey,
              nodePath: remapping.newNodePath,
            },
          };
          moved.add(getSequenceKey(next));
          return next;
        };

        optimisticValues = optimisticValues.flatMap((value) => {
          const nodePathInfo = remap(value.options.nodePathInfo);
          return nodePathInfo === null
            ? []
            : [{ ...value, options: { ...value.options, nodePathInfo } }];
        });
        optimisticValueClears = optimisticValueClears.flatMap((entry) => {
          const nodePathInfo = remap(entry.nodePathInfo);
          return nodePathInfo === null ? [] : [{ ...entry, nodePathInfo }];
        });
        for (const nodePathInfo of movedFrom.values()) {
          controller.optimisticValues.clear(nodePathInfo);
        }

        for (const { options } of optimisticValues) {
          if (moved.has(getSequenceKey(options.nodePathInfo))) {
            controller.optimisticValues.set(options);
          }
        }

        if (unconfirmedSelection !== null) {
          unconfirmedSelection = {
            snapshot: remapEditorSelection({
              selection: unconfirmedSelection.snapshot,
              edits: [{ nodePathRemappings }],
            }),
            files: unconfirmedSelection.files,
          };
        }
      }

      const restored =
        pendingSelection !== null && pendingSelection.version === version
          ? pendingSelection
          : null;
      if (restored !== null || rewrittenFiles.size > 0) {
        const files =
          restored?.confirmEveryFile || unconfirmedSelection?.files === null
            ? null
            : new Set([
                ...(unconfirmedSelection?.files ?? []),
                ...rewrittenFiles,
              ]);
        const snapshot =
          restored?.snapshot ??
          unconfirmedSelection?.snapshot ??
          selection.getSnapshot();
        unconfirmedSelection =
          files !== null && files.size === 0 ? null : { snapshot, files };
        if (restored !== null) {
          pendingSelection = null;
          setSelection(snapshot);
        }
      }

      const queuedVersions = new Set(changes.map((change) => change.version));
      optimisticValueClears = optimisticValueClears.filter((entry) => {
        if (queuedVersions.has(entry.version)) return true;
        clearOptimisticValues(entry.nodePathInfo, false);
        return false;
      });
    },
    getCurrentNode: (node) => resolveCurrentNode(changes, node),
    setSequenceNodePaths: (nodePaths) => {
      controller.setSequenceNodePaths(nodePaths);
      if (unconfirmedSelection === null) return;
      const { snapshot, files } = unconfirmedSelection;
      const registered = new Set(
        Object.values(nodePaths).map(
          (key) => `${key.absolutePath}:${JSON.stringify(key.nodePath)}`,
        ),
      );
      const isMounted = (item: EditorSelectionItem | null) => {
        if (item === null || item.type === "guide") return true;
        const { absolutePath, nodePath } =
          item.nodePathInfo.sequenceSubscriptionKey;
        return (
          (files !== null && !files.has(absolutePath)) ||
          registered.has(`${absolutePath}:${JSON.stringify(nodePath)}`)
        );
      };

      setSelection({
        selectedItems: snapshot.selectedItems.filter(isMounted),
        anchor: isMounted(snapshot.anchor) ? snapshot.anchor : null,
      });
    },
    keepOptimisticValues: (nodePathInfo) => {
      cancelOptimisticValueClear(nodePathInfo);
      const key = getSequenceKey(nodePathInfo);
      optimisticValues = optimisticValues.filter(
        (value) =>
          !value.pending || getSequenceKey(value.options.nodePathInfo) !== key,
      );
    },
    optimisticValues: {
      set: (options) => {
        const key = getValueKey(options);
        optimisticValues = [
          ...optimisticValues.filter(
            (value) => value.pending || getValueKey(value.options) !== key,
          ),
          { options, pending: false },
        ];
        controller.optimisticValues.set(options);
      },
      clear: (nodePathInfo) => {
        clearOptimisticValues(nodePathInfo, true);
        const key = getSequenceKey(nodePathInfo);
        if (
          !optimisticValues.some(
            (value) => getSequenceKey(value.options.nodePathInfo) === key,
          )
        ) {
          cancelOptimisticValueClear(nodePathInfo);
        }
      },
      clearAtSourceVersion: (nodePathInfo, version) => {
        cancelOptimisticValueClear(nodePathInfo);
        const key = getSequenceKey(nodePathInfo);
        if (!changes.some((change) => change.version === version)) {
          optimisticValues = optimisticValues.filter(
            (value) => getSequenceKey(value.options.nodePathInfo) !== key,
          );
          controller.optimisticValues.clear(nodePathInfo);
          return;
        }

        const replaced = new Set(
          optimisticValues
            .filter(
              (value) =>
                !value.pending &&
                getSequenceKey(value.options.nodePathInfo) === key,
            )
            .map((value) => getValueKey(value.options)),
        );
        optimisticValues = optimisticValues.flatMap((value) => {
          if (getSequenceKey(value.options.nodePathInfo) !== key) {
            return [value];
          }

          if (value.pending && replaced.has(getValueKey(value.options))) {
            return [];
          }

          return [{ ...value, pending: true }];
        });
        optimisticValueClears.push({ nodePathInfo, version });
      },
    },
  };
};
