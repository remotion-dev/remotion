import {
  findEditorLayers,
  getEditorKeyframeChangeOptimisticValue,
  getEditorKeyframeSourceFrame,
  getEditorKeyframeValueChange,
  getEditorSelectionItemKey,
  getEditorSequenceActions,
  getTimelineDeletion,
  getTimelineDuplicatedSelection,
  getTimelineLayerDuplication,
  getTimelineLayerMove,
  getTimelineLayerTrim,
  getTimelineSelectionAfterDeletion,
  getEditorSequenceSplit,
  type EditorSelectionInteraction,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
  type TimelineLayerMoveResult,
  type TimelineLayerTrimResult,
  type EditorSequencePropChange,
} from "@remotion/sdk";
import {
  addElement,
  createElement,
  deleteNodes as deleteNodesCodemod,
  duplicateNodes as duplicateNodesCodemod,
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
import type { ProjectFiles } from "../project/project-files";
import {
  getRepeatedLayersConfirmation,
  getReorderReasonText,
} from "./layer-action-texts";
import {
  getLayerReorder,
  getLayerReorderSources,
  getNeighborLayer,
} from "./layer-reorder";
import { getNodeReference, type ResolvedLayer } from "./layers";
import { commitNodeChanges } from "./node-changes";
import { createGetSourceStatus } from "./source-status";

// A playback rate turns whole frames into values like 50.00000000000001.
const withoutFloatNoise = (value: number) => {
  const rounded = Math.round(value);
  const tolerance = Number.EPSILON * Math.max(1, Math.abs(value)) * 8;
  return Math.abs(value - rounded) <= tolerance ? rounded : value;
};

export const createLayerActions = (core: ActionCore) => {
  const {
    ref,
    sourceState,
    notify,
    notifyError,
    applyCodemod,
    applyPreviewedCodemod,
    resolveNode,
    requireComposition,
    currentFrame,
  } = core;

  let duplicatedNodes: {
    files: ProjectFiles;
    nodes: NodeReference[];
  } | null = null;

  const getEditableNodes = (nodePathInfos: readonly SequenceNodePathInfo[]) => {
    const nodes = new Map<string, NodeReference>();
    for (const layer of findEditorLayers({
      layers: ref.current.layers,
      nodePathInfos,
    })) {
      const node = layer ? getNodeReference(layer.selectionItem) : null;
      if (
        layer &&
        node &&
        getEditorSequenceActions({
          track: layer.track,
          propStatuses: layer.timingPropStatuses,
        }).canDelete
      ) {
        nodes.set(JSON.stringify(node), node);
      }
    }

    return [...nodes.values()];
  };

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
    deleteLayers: (
      selectedItems: readonly EditorSelectionItem[],
      isSelection: boolean,
    ) => {
      const deletion = getTimelineDeletion({ selectedItems });
      if (!deletion.canDelete || deletion.type !== "layers") {
        return false;
      }

      if (
        deletion.needsConfirmation.length > 0 &&
        !window.confirm(
          getRepeatedLayersConfirmation("delete", deletion.needsConfirmation),
        )
      ) {
        return false;
      }

      const nodes = getEditableNodes(deletion.layers);
      if (nodes.length === 0) {
        return false;
      }

      const deleted = applyCodemod((project) =>
        deleteNodesCodemod({ project, nodes: nodes.map(resolveNode) }),
      );
      if (deleted && isSelection) {
        ref.current.host?.controller.selection.setSelectedItems([
          ...getTimelineSelectionAfterDeletion({ selectedItems }),
        ]);
      }

      return deleted;
    },
    duplicateLayers: (selectedItems: readonly EditorSelectionItem[]) => {
      const duplication = getTimelineLayerDuplication({ selectedItems });
      if (!duplication.canDuplicate) {
        return false;
      }

      const { duplicate, needsConfirmation } = duplication;
      const nodes = getEditableNodes(
        needsConfirmation.length > 0 &&
          window.confirm(
            getRepeatedLayersConfirmation("duplicate", needsConfirmation),
          )
          ? [...duplicate, ...needsConfirmation]
          : duplicate,
      );
      if (nodes.length === 0) {
        return false;
      }

      const copies: NodeReference[] = [];
      const duplicated = applyCodemod((project) => {
        const result = duplicateNodesCodemod({
          project,
          nodes: nodes.map(resolveNode),
        });
        copies.push(...result.duplicatedNodes);
        return result;
      });
      if (duplicated) {
        duplicatedNodes = { files: sourceState.current.files, nodes: copies };
      }

      return duplicated;
    },
    selectDuplicatedLayers: () => {
      const { state, host, layers } = ref.current;
      if (duplicatedNodes === null || !host) {
        return;
      }

      if (state.files !== duplicatedNodes.files) {
        duplicatedNodes = null;
        return;
      }

      if (state.appliedFiles !== state.files) {
        return;
      }

      const items = getTimelineDuplicatedSelection({
        layers: layers.map(({ track }) => track),
        nodes: duplicatedNodes.nodes.map(({ filePath, nodePath }) => ({
          absolutePath: filePath,
          nodePath,
        })),
        effectIndices: null,
      });
      if (items !== null) {
        duplicatedNodes = null;
        host.controller.selection.setSelectedItems(items);
      }
    },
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
    moveSelectedLayersOneStep: (
      layer: ResolvedLayer,
      direction: "up" | "down",
    ) => {
      const { host, layers } = ref.current;
      const sources = getLayerReorderSources({
        layers,
        layer,
        selectedItems:
          host?.controller.selection.getSnapshot().selectedItems ?? [],
      });
      if (!sources.canReorder) {
        notify(getReorderReasonText(sources.reason));
        return false;
      }

      const target = getNeighborLayer({
        layers,
        sources: sources.sources,
        direction,
      });
      const drop = target
        ? getLayerReorder({
            layers,
            sources: sources.sources,
            target,
            position: direction === "up" ? "before" : "after",
          })
        : ({ canDrop: false, reason: "no-change" } as const);
      if (!drop.canDrop) {
        notify(getReorderReasonText(drop.reason));
        return false;
      }

      const { nodes, position } = drop.reorder;
      return applyCodemod((project) =>
        reorderNodesCodemod({
          project,
          nodes: nodes.map(resolveNode),
          target: resolveNode(drop.reorder.target),
          position,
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
        getSourceStatus: createGetSourceStatus(core),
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
    getLayerTrim: (layer: ResolvedLayer, edge: "start" | "end") => {
      const { host, compositionDurationInFrames } = ref.current;
      if (!host) {
        return null;
      }

      const { layers, selection } = host.controller;
      return getTimelineLayerTrim({
        edge,
        layers: layers.getSnapshot(),
        sequences: layers.getSequences(),
        draggedNodePathInfo: layer.nodePathInfo,
        selectedItems: selection.getSnapshot().selectedItems,
        compositionDurationInFrames,
        getSourceStatus: createGetSourceStatus(core),
        getMediaDurationInSeconds: () => null,
        getMediaDurationDragLimits: null,
      });
    },
    previewLayerTrim: ({ optimisticValues }: TimelineLayerTrimResult) => {
      for (const value of optimisticValues) {
        ref.current.host?.sourceVersions.optimisticValues.set({
          ...value,
          value: {
            type: "static",
            value: withoutFloatNoise(value.value.value),
          },
        });
      }
    },
    cancelLayerTrim: (nodePathInfos: readonly SequenceNodePathInfo[]) => {
      for (const nodePathInfo of nodePathInfos) {
        ref.current.host?.sourceVersions.optimisticValues.clear(nodePathInfo);
      }
    },
    commitLayerTrim: ({ propChanges }: TimelineLayerTrimResult) =>
      commitNodeChanges(
        core,
        propChanges.map((change) => ({
          ...change,
          value:
            typeof change.value === "number"
              ? withoutFloatNoise(change.value)
              : change.value,
        })),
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
