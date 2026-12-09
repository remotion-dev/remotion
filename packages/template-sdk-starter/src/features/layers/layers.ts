import { Internals } from "remotion";
import {
  getCanvasSequenceNodePathInfo,
  getCanvasSequenceSourceLocation,
  type CanvasSelectionItem,
  type SequenceNodePathInfo,
  type TimelineTrackData,
} from "@remotion/sdk";
import {
  getNodeProps,
  getNodes,
  type CodemodProject,
  type CodemodNode,
  type NodePathRemapping,
  type NodeReference,
} from "@remotion/codemods";
import type {
  CanUpdateSequencePropStatus,
  SequencePropsSubscriptionKey,
  VideoConfigValues,
} from "remotion";

export type Layer = {
  track: TimelineTrackData;
  source: CodemodNode | null;
  nodePathInfo: SequenceNodePathInfo;
  selectionItem: Extract<CanvasSelectionItem, { type: "sequence" }>;
};

const getJsxNodesSafe = (
  project: CodemodProject,
  filePath: string,
  cache: Map<string, CodemodNode[]>,
): CodemodNode[] => {
  const cached = cache.get(filePath);
  if (cached) {
    return cached;
  }

  let nodes: CodemodNode[] = [];
  try {
    nodes = getNodes({ project, filePath });
  } catch {
    // Unknown or unparsable file: the layer stays without a source.
  }

  cache.set(filePath, nodes);
  return nodes;
};

export const resolveSequenceNodePaths = (
  tracks: readonly TimelineTrackData[],
  compiledProject: CodemodProject,
): Record<string, SequencePropsSubscriptionKey> => {
  const nodePaths: Record<string, SequencePropsSubscriptionKey> = {};
  const cache = new Map<string, CodemodNode[]>();

  for (const track of tracks) {
    const overrideId = track.sequence.controls?.overrideId;
    if (!overrideId || overrideId in nodePaths) {
      continue;
    }

    const location = getCanvasSequenceSourceLocation(track);
    if (!location) {
      continue;
    }

    const candidates = getJsxNodesSafe(
      compiledProject,
      location.fileName,
      cache,
    ).filter((node) => node.location?.line === location.line);
    const node =
      candidates.find((item) => item.location?.column === location.column) ??
      candidates.at(-1);
    if (!node) {
      continue;
    }

    nodePaths[overrideId] = {
      absolutePath: node.filePath,
      nodePath: node.nodePath,
      sequenceKeys: [],
      effectKeys: [],
      videoConfigValues: null,
    };
  }

  return nodePaths;
};

const sameNodePath = (
  a: readonly (string | number)[],
  b: readonly (string | number)[],
) => a.length === b.length && a.every((segment, index) => segment === b[index]);

export const buildLayers = (
  tracks: readonly TimelineTrackData[],
  project: CodemodProject,
): Layer[] => {
  const cache = new Map<string, CodemodNode[]>();

  return tracks.map((track): Layer => {
    const nodePathInfo = getCanvasSequenceNodePathInfo(track);
    const key = track.nodePathInfo?.sequenceSubscriptionKey ?? null;
    const source = key
      ? (getJsxNodesSafe(project, key.absolutePath, cache).find((node) =>
          sameNodePath(node.nodePath, key.nodePath),
        ) ?? null)
      : null;

    return {
      track,
      source,
      nodePathInfo,
      selectionItem: { type: "sequence", nodePathInfo },
    };
  });
};

export const chainNodePathRemappings = (
  batches: readonly (readonly NodePathRemapping[])[],
): NodePathRemapping[] =>
  batches.reduce<NodePathRemapping[]>((chained, batch) => {
    const unchained = new Set(batch);
    const followed = chained.map((entry) => {
      const { newNodePath } = entry;
      const next =
        newNodePath === null
          ? undefined
          : batch.find(
              (candidate) =>
                candidate.filePath === entry.filePath &&
                candidate.oldNodePath !== null &&
                sameNodePath(candidate.oldNodePath, newNodePath),
            );
      if (!next) {
        return entry;
      }

      unchained.delete(next);
      return { ...entry, newNodePath: next.newNodePath };
    });
    return [...followed, ...unchained];
  }, []);

export const getNodeReference = (
  item: CanvasSelectionItem,
): NodeReference | null => {
  if (item.type === "guide") {
    return null;
  }

  const { absolutePath, nodePath } = item.nodePathInfo.sequenceSubscriptionKey;
  if (absolutePath === "remotion-canvas") {
    return null;
  }

  return { filePath: absolutePath, nodePath };
};

export const getSequencePropStatuses = ({
  project,
  node,
  keys,
  videoConfig,
}: {
  project: CodemodProject;
  node: NodeReference | null;
  keys: readonly string[];
  videoConfig: VideoConfigValues;
}): Record<string, CanUpdateSequencePropStatus> | null => {
  if (!node) {
    return null;
  }

  try {
    return Internals.evaluateSourcePropStatuses(
      getNodeProps({ project, node, keys: [...keys] }).props,
      videoConfig,
    );
  } catch {
    return null;
  }
};

export const areSiblingNodes = (a: NodeReference, b: NodeReference) => {
  if (a.filePath !== b.filePath || a.nodePath.length !== b.nodePath.length) {
    return false;
  }

  const length = a.nodePath.length;
  if (
    length < 3 ||
    a.nodePath[length - 1] !== "openingElement" ||
    a.nodePath[length - 3] !== "children"
  ) {
    return false;
  }

  return a.nodePath
    .slice(0, -2)
    .every((segment, index) => segment === b.nodePath[index]);
};

export const getLayerLabel = (layer: Layer) => {
  const { displayName, type } = layer.track.sequence;
  if (displayName === "") {
    return layer.source?.tagName ?? (type === "sequence" ? "Sequence" : type);
  }

  return displayName;
};
