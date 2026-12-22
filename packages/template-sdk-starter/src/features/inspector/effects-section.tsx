"use client";

import {
  getEditorSelectionItemKey,
  getEffectAddition,
  getEffectCatalog,
  useEditorSelection,
  type EditorSelectionItem,
} from "@remotion/sdk";
import { getNodeProps } from "@remotion/codemods";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon, Trash2Icon } from "lucide-react";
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
import { getEffectMove } from "./effect-move";

const effectCatalog = getEffectCatalog();

export const EffectsSection: React.FC<{ readonly layer: ResolvedLayer }> = ({
  layer,
}) => {
  const { host, project, actions } = useEditor();
  const selection = useEditorSelection(
    host?.controller.selection ?? fallbackSelectionController,
  );
  const { effects } = layer.track.sequence;

  const { editable, effectsSource } = useMemo(() => {
    const node = getNodeReference(layer.selectionItem);
    if (!node) return { editable: [], effectsSource: null };
    try {
      const props = getNodeProps({ project, node, keys: [] });
      return {
        editable: props.effects.map((effect) => effect.canUpdate),
        effectsSource: props.effectsSource,
      };
    } catch {
      return { editable: [], effectsSource: null };
    }
  }, [layer.selectionItem, project]);

  const addition = getEffectAddition({ ...layer.track, effectsSource });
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

  return (
    <section aria-label="Effects" className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-[11px] font-medium">Effects</h3>
      {effects.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {effects.map((effect, i) => {
            const item = items[i];
            const selected = selectedKeys.has(getEditorSelectionItemKey(item));
            const move = {
              nodePathInfo: layer.nodePathInfo,
              effectIndex: i,
              selectedItems: selection.selectedItems,
              effectCount: effects.length,
              editable,
            };
            const up = getEffectMove({ ...move, direction: "up" });
            const down = getEffectMove({ ...move, direction: "down" });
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
                  aria-label={`Duplicate ${effect.label}`}
                  disabled={!editable[i]}
                  onClick={() =>
                    actions.duplicateEffects(
                      selected ? selection.selectedItems : [item],
                    )
                  }
                >
                  <CopyIcon />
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
