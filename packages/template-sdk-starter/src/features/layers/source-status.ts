import { getNodeProps } from "@remotion/codemods";
import type { SequenceNodePathInfo } from "@remotion/sdk";
import type { ActionCore } from "../editor/use-editor-actions";
import { getNodeReference } from "./layers";

/** Reads the newest files, also if the preview does not show them yet. */
export const createGetSourceStatus =
  ({ getProject, resolveNode }: ActionCore) =>
  ({
    nodePathInfo,
    keys,
    effectKeys,
  }: {
    nodePathInfo: SequenceNodePathInfo;
    keys: string[];
    effectKeys?: string[][];
  }) => {
    const node = getNodeReference({ type: "sequence", nodePathInfo });
    if (!node) {
      return null;
    }

    try {
      return {
        ...getNodeProps({
          project: getProject(),
          node: resolveNode(node),
          keys,
          effectKeys,
        }),
        effectSchemas: null,
      };
    } catch {
      return null;
    }
  };
