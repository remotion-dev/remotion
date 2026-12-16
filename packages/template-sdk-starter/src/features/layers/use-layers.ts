"use client";

import type { EditorLayer } from "@remotion/sdk";
import type { CodemodProject } from "@remotion/codemods";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { PreviewHost } from "../preview/bridge";
import { buildLayers, resolveSequenceNodePaths, type ResolvedLayer } from "./layers";

const emptyTracks: readonly EditorLayer[] = [];
const noopSubscribe = () => () => {};

export const useLayers = ({
  host,
  compiledProject,
}: {
  host: PreviewHost | null;
  compiledProject: CodemodProject;
}): ResolvedLayer[] => {
  const tracks = useSyncExternalStore(
    host?.controller.layers.subscribe ?? noopSubscribe,
    () => host?.controller.layers.getSnapshot() ?? emptyTracks,
    () => emptyTracks,
  );

  useEffect(() => {
    if (!host) {
      return;
    }

    // Registering node paths republishes the layers. The controller ignores an
    // unchanged mapping, so the resulting update does not loop.
    host.sourceVersions.setSequenceNodePaths(
      resolveSequenceNodePaths(tracks, compiledProject),
    );
  }, [compiledProject, host, tracks]);

  return useMemo(
    () => buildLayers(tracks, compiledProject),
    [compiledProject, tracks],
  );
};
