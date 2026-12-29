import {
  applyCodemodChanges,
  pasteEffects as pasteEffectsCodemod,
  updateEffectKeyframes,
  updateEffectProps,
  updateMultipleNodeProps,
  updateNodeKeyframes,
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
    getProject,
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
  const getVideoConfig = ({ sequenceSubscriptionKey }: SequenceNodePathInfo) =>
    sequenceSubscriptionKey.videoConfigValues ?? {
      width: ref.current.compositionWidth,
      height: ref.current.compositionHeight,
      fps: ref.current.compositionFps,
      durationInFrames: ref.current.compositionDurationInFrames,
    };

  /**
   * The cut from the preview that is being written to the clipboard. `null`
   * once it failed.
   */
  let writingCut: Promise<{
    items: readonly EditorSelectionItem[];
    clipboard: { text: string; html: string };
  } | null> | null = null;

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
        if (copy.type === "keyframes") return;
        notify(
          copy.type === "easing"
            ? "Copied the easing."
            : copy.type !== "effects"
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
      /** `null` if the cut happened in the preview. */
      event: ClipboardEvent | null,
    ) => {
      // Effects are deleted by index, so a second cut would delete the next one.
      if (writingCut !== null) return;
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

      const { text, html } = cut;
      if (event?.clipboardData) {
        event.preventDefault();
        event.clipboardData.setData("text/plain", text);
        event.clipboardData.setData("text/html", html);
        deleteItems(cut.selectedItems);
        return;
      }

      // The preview sends its cut event as a message, after the event ended.
      const { files } = getProject();
      const writeAndDelete = async () => {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({
              "text/plain": new Blob([text], { type: "text/plain" }),
              "text/html": new Blob([html], { type: "text/html" }),
            }),
          ]);
          // Another edit can move the effects, and they are deleted by index.
          if (getChangedFiles(files, getProject().files).length > 0) {
            notify(
              "The project changed during the cut. The effects are in the clipboard.",
            );
          } else {
            deleteItems(cut.selectedItems);
          }

          return { items: selectedItems, clipboard: { text, html } };
        } catch (error) {
          notifyError(new Error(`Could not cut: ${getErrorMessage(error)}`));
          return null;
        }
      };
      writingCut = writeAndDelete().finally(() => {
        writingCut = null;
      });
      await writingCut;
    },
    pasteOntoItems: async (
      itemsAtPaste: readonly EditorSelectionItem[],
      clipboardAtPaste: { text: string; html: string },
    ) => {
      const playheadFrame = core.currentFrame();
      // The event still has the older clipboard, and the cut deletes by index.
      const cut = writingCut === null ? null : await writingCut;
      const clipboard = cut?.clipboard ?? clipboardAtPaste;
      // The cut selected the layer instead of the deleted effects.
      const selectedItems =
        cut?.items === itemsAtPaste
          ? (ref.current.host?.controller.selection.getSnapshot()
              .selectedItems ?? [])
          : itemsAtPaste;
      const paste = getTimelinePaste({
        ...clipboard,
        selectedItems,
        playheadFrame,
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
                  videoConfig: getVideoConfig(nodePathInfo),
                }),
              ),
            }),
        );
      }

      for (const change of paste.changes) {
        if ("update" in change && "value" in change.update) {
          const { nodePathInfo, effectIndex, update } = change;
          optimisticValues?.set({
            nodePathInfo,
            effectIndex,
            key: update.key,
            value: { type: "static", value: change.update.value },
          });
        }
      }

      return applyPreviewedCodemod(
        paste.changes.map(({ nodePathInfo }) => nodePathInfo),
        (project) => {
          let current = project;
          let nodePathRemappings: NodePathRemapping[] = [];
          for (const change of paste.changes) {
            const { nodePathInfo, schema } = change;
            const source = toNode(nodePathInfo);
            // Pasted keyframes can add a hook or an import, which moves the
            // elements of the file.
            const nodePath =
              nodePathRemappings.find(
                ({ filePath, oldNodePath }) =>
                  filePath === source.filePath &&
                  JSON.stringify(oldNodePath) ===
                    JSON.stringify(source.nodePath),
              )?.newNodePath ?? source.nodePath;
            const node = { ...source, nodePath };
            let result;
            if ("update" in change) {
              result = updateEffectProps({
                project: current,
                effect: { ...node, effectIndex: change.effectIndex },
                updates: [change.update],
                schema,
              });
            } else {
              const { effectIndex, key, operation } = change;
              const edit = {
                project: current,
                updates: [{ key, operation }],
                schema,
                videoConfig: getVideoConfig(nodePathInfo),
              };
              result =
                effectIndex === null
                  ? updateNodeKeyframes({ ...edit, node })
                  : updateEffectKeyframes({
                      ...edit,
                      effect: { ...node, effectIndex },
                    });
            }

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
