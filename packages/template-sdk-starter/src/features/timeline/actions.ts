import {
  getEditorKeyframeChangeOptimisticValue,
  getEditorSelectionItemKey,
  getTimelineKeyframeDeletions,
  type EditorKeyframeChange,
  type EditorKeyframeEasing,
  type EditorKeyframeEasingSegment,
  type EditorSelectionInteraction,
} from "@remotion/sdk";
import type { CanUpdateSequencePropStatus } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import { commitNodeChanges } from "../layers/node-changes";
import {
  findKeyframedProp,
  getEasingChanges,
  getEasingSelectionItem,
  getKeyframeSelectionItem,
  getKeyframeValueChange,
  getSelectedKeyframes,
  type EasingSelectionItem,
  type KeyframeSelectionItem,
} from "./keyframes";

export const createKeyframeActions = (core: ActionCore) => {
  const { ref, notify } = core;

  const previewKeyframeChanges = (changes: readonly EditorKeyframeChange[]) => {
    const optimisticValues = ref.current.host?.sourceVersions.optimisticValues;
    if (!optimisticValues) {
      return;
    }

    const statuses = new Map<string, CanUpdateSequencePropStatus>();
    for (const change of changes) {
      const sequenceKey = getEditorSelectionItemKey({
        type: "sequence",
        nodePathInfo: change.nodePathInfo,
      });
      const propKey = `${sequenceKey}\0${change.effectIndex}\0${change.key}`;
      const propStatus =
        statuses.get(propKey) ??
        ref.current.keyframedProps.find(
          (prop) =>
            prop.key === change.key &&
            prop.effectIndex === change.effectIndex &&
            getEditorSelectionItemKey(prop.layer.selectionItem) === sequenceKey,
        )?.propStatus;
      if (!propStatus) {
        continue;
      }

      const optimisticValue = getEditorKeyframeChangeOptimisticValue({
        propStatus,
        change,
      });
      if (optimisticValue === null) {
        continue;
      }

      if (optimisticValue.type === "keyframed") {
        statuses.set(propKey, optimisticValue.status);
      }

      optimisticValues.set({
        nodePathInfo: change.nodePathInfo,
        effectIndex: change.effectIndex,
        key: change.key,
        value: optimisticValue,
      });
    }
  };

  return {
    commitKeyframeChanges: (changes: readonly EditorKeyframeChange[]) =>
      commitNodeChanges(core, changes, false),
    commitKeyframeValue: (item: KeyframeSelectionItem, value: unknown) => {
      const prop = findKeyframedProp(ref.current.keyframedProps, item);
      if (!prop) {
        notify("The selected keyframe is no longer in the source.");
        return false;
      }
      const change = getKeyframeValueChange({ prop, frame: item.frame, value });
      if (!change) {
        ref.current.host?.sourceVersions.optimisticValues.clear(
          prop.nodePathInfo,
        );
        if (value !== undefined)
          notify("This value cannot replace the selected keyframe.");
        return false;
      }
      const previous = prop.propStatus.keyframes.find(
        ({ frame }) => frame === change.operation.frame,
      );
      if (previous?.value === change.operation.value) {
        ref.current.host?.sourceVersions.optimisticValues.clear(
          prop.nodePathInfo,
        );
        return false;
      }
      return commitNodeChanges(core, [change], true);
    },
    previewKeyframeChanges,
    cancelKeyframePreviews: (changes: readonly EditorKeyframeChange[]) => {
      const optimisticValues =
        ref.current.host?.sourceVersions.optimisticValues;
      for (const { nodePathInfo } of changes) {
        optimisticValues?.clear(nodePathInfo);
      }
    },
    applyKeyframeChanges: (changes: readonly EditorKeyframeChange[]) => {
      previewKeyframeChanges(changes);
      return commitNodeChanges(core, changes, false);
    },
    applyEasing: (
      items: readonly EasingSelectionItem[],
      easing: EditorKeyframeEasing,
    ) => {
      const changes = getEasingChanges({
        items,
        keyframedProps: ref.current.keyframedProps,
        easing,
      });
      previewKeyframeChanges(changes);
      return commitNodeChanges(core, changes, false);
    },
    deleteSelectedKeyframes: () => {
      const { host, keyframedProps } = ref.current;
      if (!host) {
        return false;
      }

      const { selection } = host.controller;
      const changes = getTimelineKeyframeDeletions({
        keyframes: getSelectedKeyframes(selection.getSnapshot().selectedItems),
        getKeyframeProp: (keyframe) => {
          const prop = findKeyframedProp(keyframedProps, keyframe);
          return prop?.keyframes.some(({ frame }) => frame === keyframe.frame)
            ? prop
            : null;
        },
        playheadFrame: core.currentFrame(),
      });
      if (changes.length === 0) {
        return false;
      }

      const ok = commitNodeChanges(core, changes, false);
      if (ok) {
        selection.setSelectedItems(
          [...new Set(changes.map(({ nodePathInfo }) => nodePathInfo))].map(
            (nodePathInfo) => ({ type: "sequence", nodePathInfo }),
          ),
        );
      }

      return ok;
    },
    selectKeyframe: (
      item: KeyframeSelectionItem | EasingSelectionItem,
      interaction: EditorSelectionInteraction,
    ) => {
      const { host, keyframedProps } = ref.current;
      const frame = item.type === "easing" ? item.fromFrame : item.frame;
      host?.controller.selection.select({
        item,
        mode: interaction.mode,
        allSelectableItems: keyframedProps.flatMap((prop) => {
          // All passes of a loop share a segmentIndex. A pass is a run of
          // segments that connect end to start. Offer the segments of the pass
          // at the clicked frame so that a range selects the clicked lines.
          const passes: EditorKeyframeEasingSegment[][] = [];
          for (const segment of prop.easingSegments) {
            const pass = passes.at(-1);
            const previous = pass?.at(-1);
            if (
              pass &&
              previous &&
              previous.toFrame === segment.fromFrame &&
              previous.segmentIndex + 1 === segment.segmentIndex
            ) {
              pass.push(segment);
            } else {
              passes.push([segment]);
            }
          }
          const clickedPass =
            passes.find(
              (pass) =>
                pass[0].fromFrame <= frame &&
                frame < pass[pass.length - 1].toFrame,
            ) ?? [];
          return prop.keyframes.flatMap((keyframe, index) => {
            const segment =
              clickedPass.find(
                (candidate) => candidate.segmentIndex === index,
              ) ??
              prop.easingSegments.find(
                (candidate) => candidate.segmentIndex === index,
              );
            return [
              getKeyframeSelectionItem(prop, keyframe.frame),
              ...(segment ? [getEasingSelectionItem(prop, segment)] : []),
            ];
          });
        }),
      });
    },
  };
};
