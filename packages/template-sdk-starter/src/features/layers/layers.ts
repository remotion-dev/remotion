import { Internals } from "remotion";
import {
  getEditorPropStatuses,
  getEditorSequenceNodePathInfo,
  getEditorSequenceSourceLocation,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
  type EditorLayer,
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

export type ResolvedLayer = {
  track: EditorLayer;
  source: CodemodNode | null;
  nodePathInfo: SequenceNodePathInfo;
  selectionItem: Extract<EditorSelectionItem, { type: "sequence" }>;
  timingPropStatuses: Record<string, CanUpdateSequencePropStatus> | null;
};

export const SPLIT_TIMING_KEYS = [
  "from",
  "durationInFrames",
  "trimBefore",
  "playbackRate",
] as const;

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
  tracks: readonly EditorLayer[],
  compiledProject: CodemodProject,
): Record<string, SequencePropsSubscriptionKey> => {
  const nodePaths: Record<string, SequencePropsSubscriptionKey> = {};
  const cache = new Map<string, CodemodNode[]>();

  for (const track of tracks) {
    const overrideId = track.sequence.controls?.overrideId;
    if (!overrideId || overrideId in nodePaths) {
      continue;
    }

    const location = getEditorSequenceSourceLocation(track);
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

    const schema = track.sequence.controls?.schema;
    nodePaths[overrideId] = {
      absolutePath: node.filePath,
      nodePath: node.nodePath,
      sequenceKeys: schema
        ? Object.keys(Internals.getFlatSchemaWithAllKeys(schema))
        : [],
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
  tracks: readonly EditorLayer[],
  project: CodemodProject,
): ResolvedLayer[] => {
  const cache = new Map<string, CodemodNode[]>();

  return tracks.map((track): ResolvedLayer => {
    const nodePathInfo = getEditorSequenceNodePathInfo(track);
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
      timingPropStatuses: key
        ? getSequencePropStatuses({
            project,
            node: { filePath: key.absolutePath, nodePath: key.nodePath },
            keys: SPLIT_TIMING_KEYS,
            videoConfig: key.videoConfigValues ?? null,
          })
        : null,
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
  item: EditorSelectionItem,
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
  videoConfig: VideoConfigValues | null;
}): Record<string, CanUpdateSequencePropStatus> | null => {
  if (!node) {
    return null;
  }

  try {
    return getEditorPropStatuses({
      props: getNodeProps({ project, node, keys: [...keys] }).props,
      videoConfig,
      includeCallbackKeyframes: false,
    });
  } catch {
    return null;
  }
};

export const getLayerLabel = (layer: ResolvedLayer) => {
  const { displayName, type } = layer.track.sequence;
  if (displayName === "") {
    return layer.source?.tagName ?? (type === "sequence" ? "Sequence" : type);
  }

  return displayName;
};
