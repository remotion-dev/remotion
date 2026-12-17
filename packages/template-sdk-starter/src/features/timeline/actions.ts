import {
  getEditorKeyframeChangeOptimisticValue,
  getEditorKeyframeToggle,
  getEditorKeyframeValueChange,
  getEditorSelectionItemKey,
  type EditorKeyframeChange,
  type EditorKeyframeEasing,
  type EditorSelectionInteraction,
} from "@remotion/sdk";
import type { CanUpdateSequencePropStatus } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import type { ResolvedLayer } from "../layers/layers";
import { commitNodeChanges } from "../layers/node-changes";
import {
  findKeyframedProp,
  getEasingChanges,
  getEasingSelectionItem,
  getKeyframeSelectionItem,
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
      const propKey = `${sequenceKey}\0${change.key}`;
      const propStatus =
        statuses.get(propKey) ??
        ref.current.keyframedProps.find(
          (prop) =>
            prop.key === change.key &&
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
      const change = getEditorKeyframeValueChange({
        nodePathInfo: prop.layer.nodePathInfo,
        effectIndex: null,
        track: prop.layer.track,
        schema: prop.schema,
        key: prop.key,
        propStatus: prop.propStatus,
        frame: item.frame,
        value,
      });
      if (!change) {
        ref.current.host?.sourceVersions.optimisticValues.clear(
          prop.layer.nodePathInfo,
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
          prop.layer.nodePathInfo,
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
      const { host, keyframedProps, compositionDurationInFrames } = ref.current;
      if (!host) {
        return false;
      }

      const layers = new Map<string, ResolvedLayer>();
      const changes = getSelectedKeyframes(
        host.controller.selection.getSnapshot().selectedItems,
      ).flatMap((item): EditorKeyframeChange[] => {
        const prop = findKeyframedProp(keyframedProps, item);
        if (!prop) {
          return [];
        }

        const { change } = getEditorKeyframeToggle({
          nodePathInfo: prop.layer.nodePathInfo,
          effectIndex: null,
          track: prop.layer.track,
          schema: prop.schema,
          key: prop.key,
          propStatus: prop.propStatus,
          frame: item.frame,
          durationInFrames: compositionDurationInFrames,
        });
        if (change?.operation.type !== "remove") {
          return [];
        }

        layers.set(
          getEditorSelectionItemKey(prop.layer.selectionItem),
          prop.layer,
        );
        return [change];
      });
      if (changes.length === 0) {
        return false;
      }

      const ok = commitNodeChanges(core, changes, false);
      if (ok) {
        host.controller.selection.setSelectedItems(
          [...layers.values()].map((layer) => layer.selectionItem),
        );
      }

      return ok;
    },
    selectKeyframes: (
      items: readonly (KeyframeSelectionItem | EasingSelectionItem)[],
      interaction: EditorSelectionInteraction | null,
    ) => {
      const { host, keyframedProps } = ref.current;
      if (!host) {
        return;
      }

      const [item] = items;
      if (interaction === null || !item || items.length > 1) {
        host.controller.selection.setSelectedItems(items);
        return;
      }

      host.controller.selection.select({
        item,
        mode: interaction.mode,
        allSelectableItems: keyframedProps.flatMap((prop) =>
          prop.keyframes.flatMap((keyframe, index) => {
            const segment = prop.easingSegments.find(
              (candidate) => candidate.segmentIndex === index,
            );
            return [
              getKeyframeSelectionItem(prop, keyframe.frame),
              ...(segment ? [getEasingSelectionItem(prop, segment)] : []),
            ];
          }),
        ),
      });
    },
  };
};
