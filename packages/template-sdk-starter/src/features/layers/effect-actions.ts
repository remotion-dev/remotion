import {
  getEditorSelectionItemKey,
  getTimelineEffectDeletion,
  getTimelineEffectDuplication,
  type EditorSelectionItem,
  type EffectCatalogItem,
} from "@remotion/sdk";
import {
  addEffect as addEffectCodemod,
  deleteEffects as deleteEffectsCodemod,
  duplicateEffects as duplicateEffectsCodemod,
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
    duplicateEffects: (selectedItems: readonly EditorSelectionItem[]) => {
      const duplication = getTimelineEffectDuplication({
        selectedItems,
        canDuplicateEffect: ({
          sequenceSubscriptionKey: { absolutePath, nodePath },
          effectIndex,
        }) => {
          try {
            return (
              getNodeProps({
                project: getProject(),
                node: resolveNode({ filePath: absolutePath, nodePath }),
                keys: [],
              }).effects[effectIndex]?.canUpdate ?? false
            );
          } catch {
            return false;
          }
        },
      });
      if (!duplication.canDuplicate) return false;
      const copies: EditorSelectionItem[] = [];
      const duplicated = applyCodemod((project) => {
        const effects = duplication.effects.map(
          ({ nodePathInfo, effectIndex }) => ({
            nodePathInfo,
            node: resolveNode({
              filePath: nodePathInfo.sequenceSubscriptionKey.absolutePath,
              nodePath: nodePathInfo.sequenceSubscriptionKey.nodePath,
            }),
            effectIndex,
          }),
        );
        const result = duplicateEffectsCodemod({
          project,
          effects: effects.map(({ node, effectIndex }) => ({
            ...node,
            effectIndex,
          })),
        });
        // Only effects changed, so each layer keeps its node path.
        for (const copy of result.insertedEffects) {
          const source = effects.find(
            ({ node }) =>
              node.filePath === copy.filePath &&
              JSON.stringify(node.nodePath) === JSON.stringify(copy.nodePath),
          );
          if (source) {
            copies.push({
              type: "sequence-effect",
              nodePathInfo: source.nodePathInfo,
              i: copy.effectIndex,
            });
          }
        }

        return result;
      });
      if (duplicated) {
        ref.current.host?.controller.selection.setSelectedItems(copies);
      }

      return duplicated;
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
