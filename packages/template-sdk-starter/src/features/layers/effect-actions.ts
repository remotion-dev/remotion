import {
  getEditorSelectionItemKey,
  getTimelineEffectDeletion,
  type EditorSelectionItem,
  type EffectCatalogItem,
} from "@remotion/sdk";
import {
  addEffect as addEffectCodemod,
  deleteEffects as deleteEffectsCodemod,
  getNodeProps,
  reorderEffects as reorderEffectsCodemod,
} from "@remotion/codemods";
import type { ActionCore } from "../editor/use-editor-actions";
import { getNodeReference, type ResolvedLayer } from "./layers";

export const createEffectActions = ({
  ref,
  getProject,
  applyCodemod,
  resolveNode,
}: ActionCore) => {
  const selectEffects = (layer: ResolvedLayer, indices: readonly number[]) => {
    // The preview still shows the old code, so the selection keeps the node
    // path of the layer. It follows the node when the new code is mounted.
    ref.current.host?.controller.selection.setSelectedItems(
      indices.map((i) => ({
        type: "sequence-effect",
        nodePathInfo: layer.nodePathInfo,
        i,
      })),
    );
  };

  return {
    addEffect: (layer: ResolvedLayer, item: EffectCatalogItem) => {
      const node = getNodeReference(layer.selectionItem);
      if (!node) return false;
      const inserted: { effectIndex: number | null } = { effectIndex: null };
      const added = applyCodemod((project) => {
        const result = addEffectCodemod({
          project,
          node: resolveNode(node),
          importName: item.effect.name,
          importPath: item.effect.importPath,
          props: item.effect.config,
          wrapInHtmlInCanvas: null,
        });
        inserted.effectIndex = result.insertedEffect.effectIndex;
        return result;
      });
      if (added && inserted.effectIndex !== null) {
        selectEffects(layer, [inserted.effectIndex]);
      }

      return added;
    },
    reorderEffects: (
      layer: ResolvedLayer,
      effectIndices: readonly number[],
      toIndex: number,
    ) => {
      const node = getNodeReference(layer.selectionItem);
      if (!node) return false;
      const updated: { effectIndices: number[] } = { effectIndices: [] };
      const reordered = applyCodemod((project) => {
        const resolved = resolveNode(node);
        const result = reorderEffectsCodemod({
          project,
          effects: effectIndices.map((effectIndex) => ({
            ...resolved,
            effectIndex,
          })),
          toIndex,
        });
        updated.effectIndices = result.updatedEffects.map(
          ({ effectIndex }) => effectIndex,
        );
        return result;
      });
      if (reordered) selectEffects(layer, updated.effectIndices);
      return reordered;
    },
    deleteEffects: (selectedItems: readonly EditorSelectionItem[]) => {
      const deletion = getTimelineEffectDeletion({
        selectedItems,
        getEffects: ({ absolutePath, nodePath }) => {
          try {
            return getNodeProps({
              project: getProject(),
              node: resolveNode({ filePath: absolutePath, nodePath }),
              keys: [],
            }).effects.map((effect) => ({ canDelete: effect.canUpdate }));
          } catch {
            return null;
          }
        },
      });
      // Like Remotion Studio, nothing to delete is not an error.
      if (!deletion.canDelete) return false;
      const deleted = applyCodemod((project) =>
        deleteEffectsCodemod({
          project,
          effects: deletion.effects.map(
            ({ sequenceSubscriptionKey, effectIndex }) => ({
              ...resolveNode({
                filePath: sequenceSubscriptionKey.absolutePath,
                nodePath: sequenceSubscriptionKey.nodePath,
              }),
              effectIndex,
            }),
          ),
        }),
      );
      if (deleted) {
        // The layers of the deleted effects stay selected.
        const layers = new Map<string, EditorSelectionItem>();
        for (const item of selectedItems) {
          if (item.type !== "sequence-effect") continue;
          const layer: EditorSelectionItem = {
            type: "sequence",
            nodePathInfo: item.nodePathInfo,
          };
          layers.set(getEditorSelectionItemKey(layer), layer);
        }

        ref.current.host?.controller.selection.setSelectedItems([
          ...layers.values(),
        ]);
      }

      return deleted;
    },
  };
};
