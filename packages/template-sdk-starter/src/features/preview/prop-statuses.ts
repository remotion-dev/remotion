import type { SequenceNodePathInfo } from "@remotion/sdk";
import { getNodeProps, type CodemodProject } from "@remotion/codemods";
import { getNodeReference } from "../layers/layers";
import type { PreviewHost, PreviewPropStatuses } from "./bridge";

/**
 * How the props of a layer are written in the newest version of the files,
 * which the preview may not show yet. `null` if its source cannot be read.
 */
export const getLayerPropStatuses = ({
  host,
  project,
  nodePathInfo,
}: {
  host: PreviewHost;
  project: CodemodProject;
  nodePathInfo: SequenceNodePathInfo;
}): PreviewPropStatuses[string] | null => {
  const node = getNodeReference({ type: "sequence", nodePathInfo });
  const current = node ? host.sourceVersions.getCurrentNode(node) : null;
  if (current?.type !== "ok") {
    return null;
  }

  try {
    return getNodeProps({
      project,
      node: current.node,
      keys: nodePathInfo.sequenceSubscriptionKey.sequenceKeys,
    }).props;
  } catch {
    return null;
  }
};
