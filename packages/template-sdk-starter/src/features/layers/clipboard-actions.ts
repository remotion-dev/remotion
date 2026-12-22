import {
  applyCodemodChanges,
  pasteEffects as pasteEffectsCodemod,
  updateEffectProps,
  updateMultipleNodeProps,
  type NodePathRemapping,
} from "@remotion/codemods";
import {
  getTimelineCopy,
  getTimelineCut,
  getTimelinePaste,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
} from "@remotion/sdk";
import type { ActionCore } from "../editor/use-editor-actions";
import { getErrorMessage } from "../preview/use-preview-host";
import { getChangedFiles } from "../project/project-files";
import {
  getCopyReasonText,
  getCutReasonText,
  getPasteReasonText,
} from "./clipboard-texts";
import { chainNodePathRemappings } from "./layers";
import { createGetSourceStatus } from "./source-status";

export const createClipboardActions = (core: ActionCore) => {
  const {
    ref,
    notify,
    notifyError,
    applyCodemod,
    applyPreviewedCodemod,
    resolveNode,
  } = core;
  const getSourceStatus = createGetSourceStatus(core);
  const getLayers = () =>
    ref.current.host?.controller.layers.getSnapshot() ?? [];
  const toNode = ({ sequenceSubscriptionKey }: SequenceNodePathInfo) =>
    resolveNode({
      filePath: sequenceSubscriptionKey.absolutePath,
      nodePath: sequenceSubscriptionKey.nodePath,
    });

  let isWritingCut = false;

  return {
    copyItems: async (selectedItems: readonly EditorSelectionItem[]) => {
      const copy = getTimelineCopy({
        selectedItems,
        layers: getLayers(),
        getSourceStatus,
      });
      if (!copy.canCopy) {
        const text = getCopyReasonText(copy);
        if (text !== null) notify(text);
        return;
      }

      try {
        await navigator.clipboard.writeText(copy.text);
        notify(
          copy.type !== "effects"
            ? "Copied the value."
            : copy.effectCount === 1
              ? "Copied the effect."
              : `Copied ${copy.effectCount} effects.`,
        );
      } catch (error) {
        notifyError(new Error(`Could not copy: ${getErrorMessage(error)}`));
      }
    },
    cutItems: async (
      selectedItems: readonly EditorSelectionItem[],
      deleteItems: (items: readonly EditorSelectionItem[]) => void,
    ) => {
      // Effects are deleted by index, so a second cut would delete the next one.
      if (isWritingCut) return;
      const cut = getTimelineCut({
        selectedItems,
        layers: getLayers(),
        getSourceStatus,
      });
      if (!cut.canCut) {
        const text = getCutReasonText(cut);
        if (text !== null) notify(text);
        return;
      }

      isWritingCut = true;
      try {
        await navigator.clipboard.write([
          new ClipboardItem({
            "text/plain": new Blob([cut.text], { type: "text/plain" }),
            "text/html": new Blob([cut.html], { type: "text/html" }),
          }),
        ]);
        deleteItems(cut.selectedItems);
      } catch (error) {
        notifyError(new Error(`Could not cut: ${getErrorMessage(error)}`));
      } finally {
        isWritingCut = false;
      }
    },
    pasteOntoItems: (
      selectedItems: readonly EditorSelectionItem[],
      clipboard: { text: string; html: string },
    ) => {
      const paste = getTimelinePaste({
        ...clipboard,
        selectedItems,
        layers: getLayers(),
        getSourceStatus,
      });
      if (!paste.canPaste) {
        const text = getPasteReasonText(paste);
        if (text !== null) notify(text);
        return false;
      }

      if (paste.type === "effects") {
        const { nodePathInfo, effects, mode, insertAtIndices } = paste;
        const insertedIndices: number[] = [];
        const pasted = applyCodemod((project) => {
          const result = pasteEffectsCodemod({
            project,
            node: toNode(nodePathInfo),
            effects,
            mode,
            insertAtIndices,
          });
          insertedIndices.push(
            ...result.insertedEffects.map(({ effectIndex }) => effectIndex),
          );
          return result;
        });
        if (pasted) {
          ref.current.host?.controller.selection.setSelectedItems(
            mode === "replace"
              ? [{ type: "sequence", nodePathInfo }]
              : selectedItems.map((item) =>
                  item.type === "sequence-effect"
                    ? {
                        ...item,
                        i: insertedIndices.reduce(
                          (i, inserted) => (inserted <= i ? i + 1 : i),
                          item.i,
                        ),
                      }
                    : item,
                ),
          );
        }

        return pasted;
      }

      const optimisticValues =
        ref.current.host?.sourceVersions.optimisticValues;
      if (paste.type === "layer-prop") {
        for (const { nodePathInfo, update } of paste.changes) {
          if (update.clipboardParam === null) {
            optimisticValues?.set({
              nodePathInfo,
              effectIndex: null,
              key: update.key,
              value: { type: "static", value: update.value },
            });
          }
        }

        return applyPreviewedCodemod(
          paste.changes.map(({ nodePathInfo }) => nodePathInfo),
          (project) =>
            updateMultipleNodeProps({
              project,
              changes: paste.changes.map(
                ({ nodePathInfo, schema, update }) => ({
                  node: toNode(nodePathInfo),
                  updates: [update],
                  schema,
                  videoConfig: nodePathInfo.sequenceSubscriptionKey
                    .videoConfigValues ?? {
                    width: ref.current.compositionWidth,
                    height: ref.current.compositionHeight,
                    fps: ref.current.compositionFps,
                    durationInFrames: ref.current.compositionDurationInFrames,
                  },
                }),
              ),
            }),
        );
      }

      for (const { nodePathInfo, effectIndex, update } of paste.changes) {
        if ("value" in update) {
          optimisticValues?.set({
            nodePathInfo,
            effectIndex,
            key: update.key,
            value: { type: "static", value: update.value },
          });
        }
      }

      return applyPreviewedCodemod(
        paste.changes.map(({ nodePathInfo }) => nodePathInfo),
        (project) => {
          let current = project;
          let nodePathRemappings: NodePathRemapping[] = [];
          for (const change of paste.changes) {
            const node = toNode(change.nodePathInfo);
            // Pasted keyframes can add a hook or an import, which moves the
            // elements of the file.
            const nodePath =
              nodePathRemappings.find(
                ({ filePath, oldNodePath }) =>
                  filePath === node.filePath &&
                  JSON.stringify(oldNodePath) === JSON.stringify(node.nodePath),
              )?.newNodePath ?? node.nodePath;
            const result = updateEffectProps({
              project: current,
              effect: { ...node, nodePath, effectIndex: change.effectIndex },
              updates: [change.update],
              schema: change.schema,
            });
            current = applyCodemodChanges(current, result.changes);
            nodePathRemappings = chainNodePathRemappings([
              nodePathRemappings,
              result.nodePathRemappings,
            ]);
          }

          return {
            changes: getChangedFiles(project.files, current.files).map(
              (filePath) => ({
                filePath,
                previousContents: project.files[filePath],
                nextContents: current.files[filePath],
              }),
            ),
            nodePathRemappings,
          };
        },
      );
    },
  };
};
