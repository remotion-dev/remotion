import {
  areEditorSequenceNodesJsxSiblings,
  findEditorLayers,
  getEditorKeyframeChangeOptimisticValue,
  getEditorKeyframeSourceFrame,
  getEditorKeyframeValueChange,
  getEditorSelectionItemKey,
  getTimelineLayerMove,
  getEditorSequenceReorderSelection,
  getEditorSequenceSplit,
  type EditorSelectionInteraction,
  type TimelineLayerMoveResult,
  type EditorSequencePropChange,
} from "@remotion/sdk";
import {
  addElement,
  createElement,
  deleteNodes as deleteNodesCodemod,
  duplicateNodes as duplicateNodesCodemod,
  getNodeProps,
  reorderNodes as reorderNodesCodemod,
  splitSequences,
  updateNodeProps,
  wrapNode,
  type CodemodElement,
  type NodeReference,
  type SequencePropUpdate,
} from "@remotion/codemods";
import type { InteractivitySchema } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import { getNodeReference, type ResolvedLayer } from "./layers";
import { commitNodeChanges } from "./node-changes";

export const createLayerActions = (core: ActionCore) => {
  const {
    ref,
    notify,
    notifyError,
    getProject,
    applyCodemod,
    applyPreviewedCodemod,
    resolveNode,
    requireComposition,
    currentFrame,
  } = core;

  const addElementAtPlayhead = (getElement: () => CodemodElement) => {
    try {
      const { activeComposition, compositionFile } = requireComposition();
      const sequence = createElement({
        component: "Sequence",
        importPath: "remotion",
        props: { from: currentFrame() },
        children: [getElement()],
      });
      return applyCodemod((project) =>
        addElement({
          project,
          element: sequence,
          target: {
            type: "composition",
            compositionFile,
            compositionId: activeComposition.id,
          },
        }),
      );
    } catch (error) {
      notifyError(error);
      return false;
    }
  };

  return {
    deleteNodes: (nodes: NodeReference[]) =>
      applyCodemod((project) =>
        deleteNodesCodemod({ project, nodes: nodes.map(resolveNode) }),
      ),
    duplicateNodes: (nodes: NodeReference[]) =>
      applyCodemod((project) =>
        duplicateNodesCodemod({ project, nodes: nodes.map(resolveNode) }),
      ),
    splitLayersAtPlayhead: (layers: ResolvedLayer[]) => {
      const frame = currentFrame();
      const videoConfig = {
        width: ref.current.compositionWidth,
        height: ref.current.compositionHeight,
        fps: ref.current.compositionFps,
        durationInFrames: ref.current.compositionDurationInFrames,
      };
      const splits = layers.flatMap((layer) => {
        const node = getNodeReference(layer.selectionItem);
        if (!node) return [];
        const { track } = layer;
        const split = getEditorSequenceSplit({
          track,
          propStatuses: layer.timingPropStatuses,
          frame,
        });
        if (!split.canSplit) return [];
        return [
          {
            node,
            frame: split.sourceFrame,
            videoConfig:
              track.sequence.controls?.videoConfigValues ?? videoConfig,
            sequenceKeys:
              layer.nodePathInfo.sequenceSubscriptionKey.sequenceKeys,
          },
        ];
      });
      if (splits.length === 0) {
        notify("No selected layers can be split at the playhead.");
        return false;
      }
      return applyCodemod((project) =>
        splitSequences({
          project,
          splits: splits.map((split) => ({
            ...split,
            node: resolveNode(split.node),
          })),
        }),
      );
    },
    wrapNode: (node: NodeReference, wrapper: "Sequence" | "AbsoluteFill") =>
      applyCodemod((project) =>
        wrapNode({
          project,
          node: resolveNode(node),
          wrapper: createElement({
            component: wrapper,
            importPath: "remotion",
          }),
        }),
      ),
    moveSelectedNodesOneStep: (
      node: NodeReference,
      direction: "up" | "down",
    ) => {
      const draggedLayer = ref.current.layers.find(
        (layer) =>
          layer.source?.filePath === node.filePath &&
          JSON.stringify(layer.source.nodePath) ===
            JSON.stringify(node.nodePath),
      );
      const nodeKey = {
        absolutePath: node.filePath,
        nodePath: node.nodePath,
      };
      const selectedNodePathInfos = draggedLayer
        ? getEditorSequenceReorderSelection({
            draggedItem: draggedLayer.selectionItem,
            selectedItems:
              ref.current.host?.controller.selection.getSnapshot()
                .selectedItems ?? [],
          })
        : [];
      const selectedLayers = findEditorLayers({
        layers: ref.current.layers,
        nodePathInfos: selectedNodePathInfos,
      });
      const nodesToMove = selectedNodePathInfos.map((info, index) => {
        const layer = selectedLayers[index];
        return layer?.source &&
          info.numberOfSequencesWithThisNodePath === 1 &&
          areEditorSequenceNodesJsxSiblings({
            source: layer.nodePathInfo.sequenceSubscriptionKey,
            target: nodeKey,
          })
          ? layer.source
          : null;
      });
      if (nodesToMove.some((selectedNode) => selectedNode === null)) {
        notify("Selected clips must be unique JSX siblings to reorder.");
        return false;
      }

      const moving = nodesToMove.length > 0 ? nodesToMove : [node];
      const siblings = ref.current.layers
        .filter((layer) =>
          areEditorSequenceNodesJsxSiblings({
            source: layer.nodePathInfo.sequenceSubscriptionKey,
            target: nodeKey,
          }),
        )
        .map((layer) => layer.source)
        .filter(
          (source): source is NonNullable<typeof source> => source !== null,
        )
        .filter(
          (source, index, all) =>
            all.findIndex(
              (other) =>
                JSON.stringify(other.nodePath) ===
                JSON.stringify(source.nodePath),
            ) === index,
        );
      const selectedIndexes = moving.map((selectedNode) =>
        siblings.findIndex(
          (sibling) =>
            JSON.stringify(sibling.nodePath) ===
            JSON.stringify(selectedNode!.nodePath),
        ),
      );
      const target =
        siblings[
          direction === "up"
            ? Math.min(...selectedIndexes) - 1
            : Math.max(...selectedIndexes) + 1
        ];
      if (selectedIndexes.some((index) => index === -1) || !target) {
        notify("This layer cannot be moved further.");
        return false;
      }

      return applyCodemod((project) =>
        reorderNodesCodemod({
          project,
          nodes: (moving as NodeReference[]).map(resolveNode),
          target: resolveNode(target),
          position: direction === "up" ? "before" : "after",
        }),
      );
    },
    reorderNodes: (
      nodes: NodeReference[],
      target: NodeReference,
      position: "before" | "after",
    ) =>
      applyCodemod((project) =>
        reorderNodesCodemod({
          project,
          nodes: nodes.map(resolveNode),
          target: resolveNode(target),
          position,
        }),
      ),
    updateNodeProps: (
      node: NodeReference,
      updates: SequencePropUpdate[],
      schema: InteractivitySchema | null,
    ) => {
      const videoConfig = {
        width: ref.current.compositionWidth,
        height: ref.current.compositionHeight,
        fps: ref.current.compositionFps,
        durationInFrames: ref.current.compositionDurationInFrames,
      };
      return applyCodemod((project) =>
        updateNodeProps({
          project,
          node: resolveNode(node),
          updates,
          schema: schema ?? undefined,
          videoConfig,
        }),
      );
    },
    previewLayerProps: (
      layer: ResolvedLayer,
      values: Record<string, unknown>,
    ) => {
      const optimisticValues =
        ref.current.host?.sourceVersions.optimisticValues;
      if (!optimisticValues || layer.track.nodePathInfo === null) {
        return;
      }

      const layerKey = getEditorSelectionItemKey(layer.selectionItem);
      for (const [key, value] of Object.entries(values)) {
        // An animated prop previews the value as a keyframe at the current
        // frame, as it is written on release, so the other frames keep animating.
        const prop = ref.current.keyframedProps.find(
          (item) =>
            item.key === key &&
            item.effectIndex === null &&
            getEditorSelectionItemKey(item.layer.selectionItem) === layerKey,
        );
        const change = prop
          ? getEditorKeyframeValueChange({
              nodePathInfo: prop.nodePathInfo,
              effectIndex: null,
              schema: prop.schema,
              key,
              propStatus: prop.propStatus,
              sourceFrame: getEditorKeyframeSourceFrame({
                track: prop.track,
                propStatus: prop.propStatus,
                frame: currentFrame(),
              }),
              value,
            })
          : null;
        const keyframed =
          prop && change
            ? getEditorKeyframeChangeOptimisticValue({
                propStatus: prop.propStatus,
                change,
              })
            : null;
        optimisticValues.set({
          nodePathInfo: layer.nodePathInfo,
          effectIndex: null,
          key,
          value: keyframed ?? { type: "static", value },
        });
      }
    },
    cancelLayerPreview: (layer: ResolvedLayer) => {
      ref.current.host?.sourceVersions.optimisticValues.clear(
        layer.nodePathInfo,
      );
    },
    commitLayerProps: (
      layer: ResolvedLayer,
      updates: SequencePropUpdate[],
      schema: InteractivitySchema | null,
    ) => {
      const node = getNodeReference(layer.selectionItem);
      if (!node) {
        ref.current.host?.sourceVersions.optimisticValues.clear(
          layer.nodePathInfo,
        );
        return false;
      }

      const videoConfig = layer.track.sequence.controls?.videoConfigValues ?? {
        width: ref.current.compositionWidth,
        height: ref.current.compositionHeight,
        fps: ref.current.compositionFps,
        durationInFrames: ref.current.compositionDurationInFrames,
      };
      return applyPreviewedCodemod([layer.nodePathInfo], (project) =>
        updateNodeProps({
          project,
          node: resolveNode(node),
          updates,
          schema: schema ?? undefined,
          videoConfig,
        }),
      );
    },
    commitSequencePropChanges: (changes: readonly EditorSequencePropChange[]) =>
      commitNodeChanges(core, changes, false),
    getLayerMove: (layer: ResolvedLayer) => {
      const { host, compositionDurationInFrames } = ref.current;
      if (!host) {
        return null;
      }

      const { layers, selection } = host.controller;
      return getTimelineLayerMove({
        layers: layers.getSnapshot(),
        sequences: layers.getSequences(),
        sequenceNodePaths: null,
        draggedNodePathInfo: layer.nodePathInfo,
        selectedItems: selection.getSnapshot().selectedItems,
        compositionDurationInFrames,
        getSourceStatus: ({ nodePathInfo, keys }) => {
          const node = getNodeReference({ type: "sequence", nodePathInfo });
          if (!node) {
            return null;
          }

          try {
            const { props, effects } = getNodeProps({
              project: getProject(),
              node: resolveNode(node),
              keys,
            });
            return { props, effects, effectSchemas: null };
          } catch {
            return null;
          }
        },
        getMediaDurationInSeconds: () => null,
      });
    },
    previewLayerMove: ({ optimisticValues }: TimelineLayerMoveResult) => {
      for (const value of optimisticValues) {
        ref.current.host?.sourceVersions.optimisticValues.set(value);
      }
    },
    cancelLayerMove: ({ optimisticValues }: TimelineLayerMoveResult) => {
      for (const { nodePathInfo } of optimisticValues) {
        ref.current.host?.sourceVersions.optimisticValues.clear(nodePathInfo);
      }
    },
    commitLayerMove: (result: TimelineLayerMoveResult) =>
      commitNodeChanges(
        core,
        [
          ...result.propChanges,
          ...result.keyframeChanges,
          ...result.effectKeyframeChanges,
        ],
        false,
      ),
    renameNode: (node: NodeReference, name: string) =>
      applyCodemod((project) =>
        updateNodeProps({
          project,
          node: resolveNode(node),
          updates: [
            {
              key: "name",
              value: name.trim() === "" ? undefined : name.trim(),
              defaultValue: null,
            },
          ],
        }),
      ),
    addSolid: () =>
      addElementAtPlayhead(() =>
        createElement({
          component: "Solid",
          importPath: "remotion",
          props: {
            width: ref.current.compositionWidth,
            height: ref.current.compositionHeight,
            color: "gray",
            style: { position: "absolute" },
          },
        }),
      ),
    addMedia: (type: "image" | "video" | "audio", src: string) =>
      addElementAtPlayhead(() =>
        type === "image"
          ? createElement({
              component: "CanvasImage",
              importPath: "remotion",
              props: { src },
            })
          : createElement({
              component: type === "video" ? "Video" : "Audio",
              importPath: "@remotion/media",
              props: { src },
            }),
      ),
    addComponent: (importName: string, importPath: string) =>
      addElementAtPlayhead(() =>
        createElement({ component: importName, importPath }),
      ),
    selectLayer: (
      layer: ResolvedLayer,
      interaction: EditorSelectionInteraction,
    ) => {
      const { host, layers } = ref.current;
      host?.controller.selection.select({
        item: layer.selectionItem,
        mode: interaction.mode,
        allSelectableItems: layers.map((item) => item.selectionItem),
      });
    },
    selectAll: () => {
      const { host, layers } = ref.current;
      host?.controller.selection.setSelectedItems(
        layers.map((layer) => layer.selectionItem),
      );
    },
    clearSelection: () => ref.current.host?.controller.selection.clear(),
  };
};
