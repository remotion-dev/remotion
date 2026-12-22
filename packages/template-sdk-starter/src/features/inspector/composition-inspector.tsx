"use client";

import type { CodemodValue } from "@remotion/codemods";
import { CopyIcon, CodeIcon, Trash2Icon } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/ui/button";
import { getFileName } from "../project/project-files";
import { useEditor } from "../editor/editor-context";
import { ToolbarButton } from "../editor/top-bar";
import { AddLayerMenu } from "../layers/layer-actions";
import { FieldRow, NumberField, TextField } from "./fields";

export const CompositionInspector: React.FC = () => {
  const { activeComposition, composition, compositions, actions, state } =
    useEditor();
  const [propsDraft, setPropsDraft] = useState<string | null>(null);
  const [propsError, setPropsError] = useState<string | null>(null);

  const effectiveProps = useMemo(
    () => state.propsOverride ?? activeComposition?.defaultProps ?? {},
    [activeComposition?.defaultProps, state.propsOverride],
  );
  const propsJson = useMemo(
    () => JSON.stringify(effectiveProps, null, 2),
    [effectiveProps],
  );
  useEffect(() => {
    setPropsDraft(null);
    setPropsError(null);
  }, [propsJson, activeComposition?.id]);

  if (!activeComposition) {
    return (
      <div className="text-muted-foreground p-3 text-xs">
        No composition selected.
      </div>
    );
  }

  const id = activeComposition.id;
  const isStill = activeComposition.tagName === "Still";
  const resolved = composition?.id === id ? composition : null;
  // Until the preview has resolved the composition, it is unknown which
  // fields calculateMetadata() returns, so all of them stay read-only.
  const computed = (field: "width" | "height" | "fps" | "durationInFrames") =>
    activeComposition.hasCalculateMetadata &&
    (resolved === null || resolved.computedByCalculateMetadata[field]);
  const widthIsStatic = !computed("width") && activeComposition.width !== null;
  const heightIsStatic =
    !computed("height") && activeComposition.height !== null;
  const fpsIsStatic = !computed("fps") && activeComposition.fps !== null;
  const durationIsStatic =
    !computed("durationInFrames") &&
    activeComposition.durationInFrames !== null;
  const width = widthIsStatic
    ? activeComposition.width
    : (resolved?.width ?? null);
  const height = heightIsStatic
    ? activeComposition.height
    : (resolved?.height ?? null);
  const fps = fpsIsStatic ? activeComposition.fps : (resolved?.fps ?? null);
  const durationInFrames = durationIsStatic
    ? activeComposition.durationInFrames
    : (resolved?.durationInFrames ?? null);
  const computedFields = [
    widthIsStatic ? null : "Width",
    heightIsStatic ? null : "Height",
    isStill || fpsIsStatic ? null : "FPS",
    isStill || durationIsStatic ? null : "Duration",
  ].filter((field) => field !== null);
  const parseDraft = (): Record<string, CodemodValue> | null => {
    try {
      const parsed: unknown = JSON.parse(propsDraft ?? propsJson);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error("Props must be a JSON object.");
      }

      setPropsError(null);
      return parsed as Record<string, CodemodValue>;
    } catch (error) {
      setPropsError(error instanceof Error ? error.message : String(error));
      return null;
    }
  };

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-[11px]">
            {activeComposition.tagName}
          </span>
          <button
            type="button"
            className="text-muted-foreground-dim hover:text-primary ml-auto truncate text-[11px] tabular-nums"
            onClick={() =>
              actions.reveal(
                activeComposition.filePath,
                activeComposition.line,
                null,
              )
            }
          >
            {getFileName(activeComposition.filePath)}
            {activeComposition.line ? `:${activeComposition.line}` : ""}
          </button>
        </div>
        <TextField
          ariaLabel="Composition ID"
          value={id}
          mono
          onCommit={(newId) => void actions.renameComposition(id, newId)}
        />
        <div className="flex items-center gap-0.5">
          <ToolbarButton
            label="Reveal in code"
            onClick={() =>
              actions.reveal(
                activeComposition.filePath,
                activeComposition.line,
                null,
              )
            }
          >
            <CodeIcon />
          </ToolbarButton>
          <ToolbarButton
            label="Duplicate composition"
            onClick={() => void actions.duplicateComposition(id)}
          >
            <CopyIcon />
          </ToolbarButton>
          <span className="flex-1" />
          <AddLayerMenu />
          <ToolbarButton
            label="Delete composition"
            onClick={() => void actions.deleteComposition(id)}
            disabled={compositions.length <= 1}
            className="hover:text-destructive-foreground"
          >
            <Trash2Icon />
          </ToolbarButton>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="text-muted-foreground text-[11px] font-medium">
          Metadata
        </h3>
        {computedFields.length > 0 ? (
          <p className="text-muted-foreground text-[11px]">
            {computedFields.join(", ")}{" "}
            {computedFields.length === 1 ? "is" : "are"} computed (for example
            via <code className="font-mono">calculateMetadata</code>) and can
            only be changed in the code.
          </p>
        ) : null}
        <FieldRow label="Width">
          <NumberField
            ariaLabel="Width"
            value={width}
            fallbackValue={null}
            min={1}
            integer
            unit="px"
            disabled={!widthIsStatic}
            onCancel={null}
            onCommit={(width) =>
              width !== null &&
              void actions.updateCompositionMetadata(id, { width })
            }
          />
        </FieldRow>
        <FieldRow label="Height">
          <NumberField
            ariaLabel="Height"
            value={height}
            fallbackValue={null}
            min={1}
            integer
            unit="px"
            disabled={!heightIsStatic}
            onCancel={null}
            onCommit={(height) =>
              height !== null &&
              void actions.updateCompositionMetadata(id, { height })
            }
          />
        </FieldRow>
        {!isStill ? (
          <>
            <FieldRow label="FPS">
              <NumberField
                ariaLabel="Frames per second"
                value={fps}
                fallbackValue={null}
                min={1}
                max={240}
                disabled={!fpsIsStatic}
                onCancel={null}
                onCommit={(fps) =>
                  fps !== null &&
                  void actions.updateCompositionMetadata(id, { fps })
                }
              />
            </FieldRow>
            <FieldRow label="Duration">
              <NumberField
                ariaLabel="Duration in frames"
                value={durationInFrames}
                fallbackValue={null}
                min={1}
                integer
                unit="f"
                disabled={!durationIsStatic}
                onCancel={null}
                onCommit={(durationInFrames) =>
                  durationInFrames !== null &&
                  void actions.updateCompositionMetadata(id, {
                    durationInFrames,
                  })
                }
              />
            </FieldRow>
            {durationInFrames !== null && fps ? (
              <div className="text-muted-foreground-dim -mt-1 pl-[96px] text-[10px] tabular-nums">
                {(durationInFrames / fps).toFixed(2)}s
                {composition &&
                composition.durationInFrames !== durationInFrames
                  ? ` · resolved: ${composition.durationInFrames}f`
                  : ""}
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center">
          <h3 className="text-muted-foreground text-[11px] font-medium">
            Props
          </h3>
          {state.propsOverride ? (
            <span className="text-warning ml-2 text-[10px] font-medium">
              unsaved override
            </span>
          ) : null}
        </div>
        <textarea
          aria-label="Composition props (JSON)"
          spellCheck={false}
          className="bg-input border-border focus-visible:border-ring min-h-[120px] w-full resize-y rounded-md border px-2 py-1.5 font-mono text-[11px] leading-relaxed outline-none"
          value={propsDraft ?? propsJson}
          onChange={(event) => setPropsDraft(event.target.value)}
        />
        {propsError ? (
          <p className="text-destructive-foreground text-[11px]">
            {propsError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="xs"
            variant="secondary"
            disabled={propsDraft === null}
            onClick={() => {
              const parsed = parseDraft();
              if (parsed) {
                actions.setPropsOverride(parsed);
              }
            }}
          >
            Preview
          </Button>
          <Button
            size="xs"
            disabled={
              activeComposition.defaultProps === null ||
              (propsDraft === null && state.propsOverride === null)
            }
            title={
              activeComposition.defaultProps === null
                ? "defaultProps must be an inline object to be saved"
                : "Write these props as defaultProps into the code"
            }
            onClick={() => {
              const parsed = parseDraft();
              if (parsed) {
                if (actions.setDefaultProps(id, parsed)) {
                  actions.setPropsOverride(null);
                }
              }
            }}
          >
            Save as defaultProps
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={propsDraft === null && state.propsOverride === null}
            onClick={() => {
              setPropsDraft(null);
              setPropsError(null);
              actions.setPropsOverride(null);
            }}
          >
            Reset
          </Button>
        </div>
        <p className="text-muted-foreground-dim text-[10px] leading-relaxed">
          “Preview” passes the props to the composition without touching the
          code. “Save as defaultProps” writes them into{" "}
          <code className="font-mono">&lt;Composition defaultProps&gt;</code>.
        </p>
      </section>
    </div>
  );
};
