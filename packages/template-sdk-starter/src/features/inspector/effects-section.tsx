"use client";

import {
  getEditorSelectionItemKey,
  getEditorSequenceReorderInsertionIndex,
  getEffectAddition,
  getEffectCatalog,
  getTimelineEffectReorderSelection,
  useEditorSelection,
  type EditorSelectionItem,
} from "@remotion/sdk";
import { getNodeProps } from "@remotion/codemods";
import { ArrowDownIcon, ArrowUpIcon, Trash2Icon } from "lucide-react";
import React, { useMemo } from "react";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { useEditor } from "../editor/editor-context";
import { fallbackSelectionController } from "../layers/fallback-selection";
import {
  getLayerLabel,
  getNodeReference,
  type ResolvedLayer,
} from "../layers/layers";
import { getEffectAdditionText } from "./effect-addition-text";

const effectCatalog = getEffectCatalog();

export const EffectsSection: React.FC<{ readonly layer: ResolvedLayer }> = ({
  layer,
}) => {
  const { host, project, actions } = useEditor();
  const selection = useEditorSelection(
    host?.controller.selection ?? fallbackSelectionController,
  );
  const { effects } = layer.track.sequence;

  const editable = useMemo(() => {
    const node = getNodeReference(layer.selectionItem);
    if (!node) return [];
    try {
      return getNodeProps({ project, node, keys: [] }).effects.map(
        (effect) => effect.canUpdate,
      );
    } catch {
      return [];
    }
  }, [layer.selectionItem, project]);

  const addition = getEffectAddition(layer.track);
  const additionText = !addition.canAdd
    ? getEffectAdditionText(addition.reason, getLayerLabel(layer))
    : layer.nodePathInfo.supportsEffects === false
      ? getEffectAdditionText("needs-html-in-canvas", getLayerLabel(layer))
      : null;

  const items = effects.map(
    (_, i): EditorSelectionItem => ({
      type: "sequence-effect",
      nodePathInfo: layer.nodePathInfo,
      i,
    }),
  );
  const selectedKeys = new Set(
    selection.selectedItems.map(getEditorSelectionItemKey),
  );

  // The effects that move with this one, and where they go. `null` if they
  // cannot move further, or if one end of the move cannot be edited.
  const getMove = (effectIndex: number, direction: "up" | "down") => {
    const effectIndices = getTimelineEffectReorderSelection({
      draggedItem: {
        type: "sequence-effect",
        nodePathInfo: layer.nodePathInfo,
        i: effectIndex,
      },
      selectedItems: selection.selectedItems,
    });
    const targetIndex =
      direction === "up"
        ? Math.min(...effectIndices) - 1
        : Math.max(...effectIndices) + 1;
    if (
      targetIndex >= effects.length ||
      !editable[effectIndex] ||
      !editable[targetIndex]
    ) {
      return null;
    }

    const toIndex = getEditorSequenceReorderInsertionIndex({
      sourceIndexes: effectIndices,
      targetIndex,
      position: direction === "up" ? "before" : "after",
    });
    return toIndex === null ? null : { effectIndices, toIndex };
  };

  return (
    <section aria-label="Effects" className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-[11px] font-medium">Effects</h3>
      {effects.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {effects.map((effect, i) => {
            const item = items[i];
            const selected = selectedKeys.has(getEditorSelectionItemKey(item));
            const up = getMove(i, "up");
            const down = getMove(i, "down");
            return (
              <li
                key={i}
                className={cn(
                  "flex items-center gap-1 rounded pl-2",
                  selected ? "bg-primary/15" : "hover:bg-muted/50",
                )}
              >
                <button
                  type="button"
                  aria-pressed={selected}
                  className="h-6 min-w-0 flex-1 truncate text-left text-xs"
                  onClick={(event) =>
                    host?.controller.selection.select({
                      item,
                      mode: event.shiftKey
                        ? "range"
                        : event.metaKey || event.ctrlKey
                          ? "toggle"
                          : "replace",
                      allSelectableItems: items,
                    })
                  }
                >
                  {effect.label}
                </button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move ${effect.label} up`}
                  disabled={up === null}
                  onClick={() => {
                    if (up !== null) {
                      actions.reorderEffects(
                        layer,
                        up.effectIndices,
                        up.toIndex,
                      );
                    }
                  }}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Move ${effect.label} down`}
                  disabled={down === null}
                  onClick={() => {
                    if (down !== null) {
                      actions.reorderEffects(
                        layer,
                        down.effectIndices,
                        down.toIndex,
                      );
                    }
                  }}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Delete ${effect.label}`}
                  disabled={!editable[i]}
                  onClick={() =>
                    actions.deleteEffects(
                      selected ? selection.selectedItems : [item],
                    )
                  }
                >
                  <Trash2Icon />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <select
        aria-label="Add effect"
        className="border-input bg-background h-7 rounded-md border px-2 text-xs disabled:opacity-50"
        disabled={additionText !== null}
        value=""
        onChange={(event) => {
          const picked = effectCatalog.find(
            ({ id }) => id === event.target.value,
          );
          if (picked) actions.addEffect(layer, picked);
        }}
      >
        <option value="" disabled>
          Add effect…
        </option>
        {effectCatalog.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {additionText !== null ? (
        <p className="text-muted-foreground text-[11px] leading-relaxed">
          {additionText}
        </p>
      ) : null}
    </section>
  );
};
