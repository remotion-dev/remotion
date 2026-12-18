import {
  getEditorKeyframeChangeOptimisticValue,
  getEditorPropStatuses,
  getEditorSelectionItemKey,
  type EditorKeyframeChange,
  type TimelineLayerMoveResult,
  type EditorSequencePropChange,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import {
  applyCodemodChanges,
  getNodeProps,
  updateEffectKeyframes,
  updateMultipleNodeProps,
  updateNodeKeyframes,
  type CodemodNodeResult,
  type NodeKeyframeUpdate,
  type NodePathRemapping,
  type NodePropChange,
  type NodeReference,
  type SequencePropUpdate,
} from "@remotion/codemods";
import type { InteractivitySchema } from "remotion";
import { Internals } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import { chainNodePathRemappings, getNodeReference } from "./layers";

type NodeChange = {
  node: NodeReference;
  nodePathInfo: SequenceNodePathInfo;
  effectIndex: number | null;
  schema: InteractivitySchema;
  updates: SequencePropUpdate[];
  keyframes: NodeKeyframeUpdate[];
};

export const commitNodeChanges = (
  core: ActionCore,
  changes: readonly (
    | EditorSequencePropChange
    | EditorKeyframeChange
    | TimelineLayerMoveResult["effectKeyframeChanges"][number]
  )[],
  requireExistingKeyframes: boolean,
) => {
  const { ref, applyPreviewedCodemod, resolveNode } = core;
  const optimisticValues = ref.current.host?.sourceVersions.optimisticValues;
  const nodeChanges = new Map<string, NodeChange>();
  for (const change of changes) {
    const item = {
      type: "sequence" as const,
      nodePathInfo: change.nodePathInfo,
    };
    const node = getNodeReference(item);
    if (!node) {
      optimisticValues?.clear(change.nodePathInfo);
      continue;
    }

    const effectIndex = "effectIndex" in change ? change.effectIndex : null;
    const changesKeyframes =
      "operation" in change || change.type === "keyframe";
    const key = JSON.stringify([
      getEditorSelectionItemKey(item),
      changesKeyframes,
      effectIndex,
    ]);
    const nodeChange = nodeChanges.get(key) ?? {
      node,
      nodePathInfo: change.nodePathInfo,
      effectIndex,
      schema: change.schema,
      updates: [],
      keyframes: [],
    };
    nodeChanges.set(key, nodeChange);
    if ("operation" in change) {
      nodeChange.keyframes.push({
        key: change.key,
        operation: change.operation,
      });
    } else if (change.type === "keyframe") {
      nodeChange.keyframes.push({
        key: change.key,
        operation: {
          type: "add",
          frame: change.frame,
          value: change.value,
        },
      });
    } else {
      nodeChange.updates.push({
        key: change.key,
        value: change.value,
        defaultValue: change.defaultValue,
      });
    }
  }

  if (nodeChanges.size === 0) {
    return false;
  }

  const videoConfig = {
    width: ref.current.compositionWidth,
    height: ref.current.compositionHeight,
    fps: ref.current.compositionFps,
    durationInFrames: ref.current.compositionDurationInFrames,
  };
  return applyPreviewedCodemod(
    [...nodeChanges.values()].map(({ nodePathInfo }) => nodePathInfo),
    (project) => {
      let current = project;
      const touched = new Set<string>();
      const remappings: NodePathRemapping[][] = [];
      const collect = (result: CodemodNodeResult) => {
        current = applyCodemodChanges(current, result.changes);
        remappings.push(result.nodePathRemappings);
        for (const change of result.changes) {
          touched.add(change.filePath);
        }
      };

      const staticChanges = [...nodeChanges.values()].filter(
        ({ updates }) => updates.length > 0,
      );
      if (staticChanges.length > 0) {
        collect(
          updateMultipleNodeProps({
            project: current,
            changes: staticChanges.map(
              ({ node, schema, updates, nodePathInfo }): NodePropChange => ({
                node: resolveNode(node),
                schema,
                updates,
                videoConfig:
                  nodePathInfo.sequenceSubscriptionKey.videoConfigValues ??
                  videoConfig,
              }),
            ),
          }),
        );
      }

      for (const {
        node,
        effectIndex,
        schema,
        keyframes,
        nodePathInfo,
      } of nodeChanges.values()) {
        if (keyframes.length > 0) {
          const resolvedNode = resolveNode(node);
          const config =
            nodePathInfo.sequenceSubscriptionKey.videoConfigValues ??
            videoConfig;
          if (effectIndex !== null) {
            collect(
              updateEffectKeyframes({
                project: current,
                effect: { ...resolvedNode, effectIndex },
                updates: keyframes,
                schema,
                videoConfig: config,
              }),
            );
            continue;
          }

          let updates = keyframes;
          if (
            requireExistingKeyframes ||
            keyframes.some(({ operation }) => operation.type === "add")
          ) {
            const statuses = getEditorPropStatuses({
              props: getNodeProps({
                project: current,
                node: resolvedNode,
                keys: keyframes.map(({ key }) => key),
              }).props,
              videoConfig: config,
              includeCallbackKeyframes: true,
            });
            const fields = Internals.getFlatSchemaWithAllKeys(schema);
            updates = [];
            for (const { key, operation: originalOperation } of keyframes) {
              const status = statuses[key];
              let operation = originalOperation;
              if (
                requireExistingKeyframes &&
                (originalOperation.type !== "add" ||
                  status?.status !== "keyframed" ||
                  !status.keyframes.some(
                    ({ frame }) => frame === originalOperation.frame,
                  ))
              ) {
                throw new Error(
                  "The selected keyframe changed. Select it again before editing its value.",
                );
              }
              if (
                operation.type === "add" &&
                fields[key]?.type === "font-weight"
              ) {
                const value = operation.value;
                operation = {
                  ...operation,
                  value:
                    value === "normal"
                      ? 400
                      : value === "bold"
                        ? 700
                        : typeof value === "string" &&
                            /^\d+(?:\.\d+)?$/.test(value)
                          ? Number(value)
                          : value,
                };
              }
              const optimisticValue = status
                ? getEditorKeyframeChangeOptimisticValue({
                    propStatus: status,
                    change: {
                      nodePathInfo,
                      effectIndex,
                      key,
                      schema,
                      operation,
                    },
                  })
                : null;
              if (
                operation.type === "add" &&
                (operation.value === undefined ||
                  operation.value === null ||
                  optimisticValue?.type !== "keyframed" ||
                  (optimisticValue.status.interpolationFunction ===
                  "interpolatePaths"
                    ? typeof operation.value !== "string"
                    : Internals.interpolateKeyframedStatus({
                        status: optimisticValue.status,
                        frame: operation.frame,
                        forceSpringAllowTail: null,
                      }) === null))
              ) {
                throw new Error(
                  "This value cannot be interpolated with the other keyframes.",
                );
              }
              if (optimisticValue?.type === "keyframed") {
                statuses[key] = optimisticValue.status;
              } else if (optimisticValue?.type === "static") {
                statuses[key] = {
                  status: "static",
                  codeValue: optimisticValue.value,
                  keyframeDisplayOffsetAdjustment: null,
                };
              }
              updates.push({ key, operation });
            }
          }
          collect(
            updateNodeKeyframes({
              project: current,
              node: resolvedNode,
              updates,
              schema,
              videoConfig: config,
            }),
          );
        }
      }

      return {
        changes: [...touched].flatMap((filePath) => {
          const previousContents = project.files[filePath] ?? null;
          const nextContents = current.files[filePath] ?? null;
          return previousContents === nextContents
            ? []
            : [{ filePath, previousContents, nextContents }];
        }),
        nodePathRemappings: chainNodePathRemappings(remappings),
      };
    },
  );
};
