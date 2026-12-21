import {
  getTimelineLayerReorderSources,
  getTimelineLayerReorderTarget,
  getTimelineSeriesReorderSources,
  getTimelineSeriesReorderTarget,
  type EditorLayer,
  type EditorSelectionItem,
  type TimelineLayerReorderReason,
  type TimelineLayerReorderSources,
  type TimelineSeriesReorderSources,
} from "@remotion/sdk";
import type { NodeReference } from "@remotion/codemods";
import type { SequencePropsSubscriptionKey } from "remotion";
import type { ResolvedLayer } from "./layers";

export type LayerReorderSources =
  | {
      readonly type: "series";
      readonly sources: TimelineSeriesReorderSources<EditorLayer>;
    }
  | { readonly type: "rows"; readonly sources: TimelineLayerReorderSources };

export type LayerReorder = {
  readonly nodes: NodeReference[];
  readonly target: NodeReference;
  readonly position: "before" | "after";
};

// Like the timeline of Remotion Studio, a row counts among the rows of its parent.
const getRows = (layers: readonly ResolvedLayer[]) => {
  const counts = new Map<string | null, number>();
  return layers.map((layer) => {
    const siblingIndex = counts.get(layer.track.sequence.parent) ?? 0;
    counts.set(layer.track.sequence.parent, siblingIndex + 1);
    return { layer, track: layer.track, siblingIndex };
  });
};

const toNode = ({
  absolutePath,
  nodePath,
}: SequencePropsSubscriptionKey): NodeReference => ({
  filePath: absolutePath,
  nodePath,
});

/**
 * The layers that move with `layer`: the selected clips of its `<Series>`,
 * or the selected layers next to it.
 */
export const getLayerReorderSources = ({
  layers,
  layer,
  selectedItems,
}: {
  layers: readonly ResolvedLayer[];
  layer: ResolvedLayer;
  selectedItems: readonly EditorSelectionItem[];
}):
  | {
      canReorder: true;
      sources: LayerReorderSources;
      /** The moved layers, in timeline order. */
      movedLayers: ResolvedLayer[];
    }
  | { canReorder: false; reason: TimelineLayerReorderReason } => {
  const series = getTimelineSeriesReorderSources({
    items: layers.map(({ track }) => track),
    draggedItemId: layer.track.sequence.id,
    selectedItems,
  });
  if (series.canReorder) {
    const { sourceIndexes, siblings } = series.sources;
    return {
      canReorder: true,
      sources: { type: "series", sources: series.sources },
      movedLayers: layers.filter((candidate) =>
        sourceIndexes.some((index) => siblings[index] === candidate.track),
      ),
    };
  }

  if (series.reason !== "not-series-sequence") {
    return series;
  }

  const rows = getTimelineLayerReorderSources({
    nodePathInfo: layer.nodePathInfo,
    parentId: layer.track.sequence.parent,
    fileName: layer.nodePathInfo.sequenceSubscriptionKey.absolutePath,
    selectedItems,
    rows: getRows(layers),
  });
  if (!rows.canReorder) {
    return rows;
  }

  return {
    canReorder: true,
    sources: { type: "rows", sources: rows.sources },
    movedLayers: layers.filter((candidate) =>
      rows.rows.some((row) => row.layer === candidate),
    ),
  };
};

/** The layer next to the moved layers, `null` at the end of their parent. */
export const getNeighborLayer = ({
  layers,
  sources,
  direction,
}: {
  layers: readonly ResolvedLayer[];
  sources: LayerReorderSources;
  direction: "up" | "down";
}): ResolvedLayer | null => {
  const indexes =
    sources.type === "series"
      ? sources.sources.sourceIndexes
      : sources.sources.siblingIndexes;
  const index =
    direction === "up" ? Math.min(...indexes) - 1 : Math.max(...indexes) + 1;
  if (sources.type === "series") {
    const sibling = sources.sources.siblings[index];
    return layers.find((layer) => layer.track === sibling) ?? null;
  }

  return (
    getRows(layers).find(
      (row) =>
        row.track.sequence.parent === sources.sources.parentId &&
        row.siblingIndex === index,
    )?.layer ?? null
  );
};

/** Whether the moved layers can be dropped before or after `target`. */
export const getLayerReorder = ({
  layers,
  sources,
  target,
  position,
}: {
  layers: readonly ResolvedLayer[];
  sources: LayerReorderSources;
  target: ResolvedLayer;
  position: "before" | "after";
}):
  | { canDrop: true; reorder: LayerReorder }
  | { canDrop: false; reason: TimelineLayerReorderReason } => {
  if (sources.type === "series") {
    const index = sources.sources.siblings.indexOf(target.track);
    if (index === -1) {
      return { canDrop: false, reason: "not-sibling" };
    }

    const drop = getTimelineSeriesReorderTarget({
      sources: sources.sources,
      seamIndex: position === "before" ? index : index + 1,
    });
    if (!drop.canDrop) {
      return drop;
    }

    if (!drop.changesOrder || !drop.item?.nodePathInfo) {
      return { canDrop: false, reason: "no-change" };
    }

    return {
      canDrop: true,
      reorder: {
        nodes: sources.sources.sourceInfos.map((info) =>
          toNode(info.sequenceSubscriptionKey),
        ),
        target: toNode(drop.item.nodePathInfo.sequenceSubscriptionKey),
        position: drop.position,
      },
    };
  }

  const row = getRows(layers).find((candidate) => candidate.layer === target);
  const { nodePathInfo } = target.track;
  if (!row || !nodePathInfo) {
    return { canDrop: false, reason: "not-linked-to-source" };
  }

  const drop = getTimelineLayerReorderTarget({
    sources: sources.sources,
    nodePathInfo,
    parentId: target.track.sequence.parent,
    fileName: nodePathInfo.sequenceSubscriptionKey.absolutePath,
    siblingIndex: row.siblingIndex,
    position,
  });
  if (!drop.canDrop) {
    return drop;
  }

  return {
    canDrop: true,
    reorder: {
      nodes: sources.sources.sourceNodePaths.map(toNode),
      target: toNode(nodePathInfo.sequenceSubscriptionKey),
      position: drop.position,
    },
  };
};
