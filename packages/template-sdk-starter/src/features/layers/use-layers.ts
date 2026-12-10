"use client";

import type { TimelineTrackData } from "@remotion/sdk";
import type { CodemodProject } from "@remotion/codemods";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { PreviewHost } from "../preview/bridge";
import { buildLayers, resolveSequenceNodePaths, type Layer } from "./layers";

const emptyTracks: readonly TimelineTrackData[] = [];
const noopSubscribe = () => () => {};

export const useLayers = ({
  host,
  compiledProject,
}: {
  host: PreviewHost | null;
  compiledProject: CodemodProject;
}): Layer[] => {
  const tracks = useSyncExternalStore(
    host?.controller.timeline.subscribe ?? noopSubscribe,
    () => host?.controller.timeline.getSnapshot() ?? emptyTracks,
    () => emptyTracks,
  );

  useEffect(() => {
    if (!host) {
      return;
    }

    // Registering node paths republishes the timeline. The controller ignores an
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
