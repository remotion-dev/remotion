"use client";

import {
  getCanvasSelectionHandleMode,
  getEditorKeyframeSourceFrame,
  getEditorKeyframeToggle,
  getEditorKeyframeValueChange,
  getEditorPropEdit,
  getEditorPropReset,
  getEditorPropStatuses,
  getEditorPropValueAtFrame,
  parseEditorRotation,
  parseEditorTranslateWithUnits,
  serializeEditorRotation,
  serializeEditorTranslate,
  useEditorSelection,
} from "@remotion/sdk";
import { getNodeProps, type SequencePropUpdate } from "@remotion/codemods";
import { ChevronLeftIcon, ChevronRightIcon, RotateCcwIcon } from "lucide-react";
import React, { useMemo, useState } from "react";
import type {
  CanUpdateSequencePropStatus,
  InteractivitySchema,
} from "remotion";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/utils";
import { usePlaybackFrame } from "../playback/use-playback";
import { getFileName } from "../project/project-files";
import { getLayerLabel, getNodeReference, type ResolvedLayer } from "../layers/layers";
import {
  fieldGroupLabels,
  fieldGroupOrder,
  getFieldGroup,
  getFieldLabel,
  getLayerSchema,
  getVisibleFields,
  type FieldGroup,
} from "./schemas";
import { parseNumber } from "./values";
import { isTextField } from "../shortcuts/clipboard-events";
import { CopyMenu } from "./copy-menu";
import { EffectsSection } from "./effects-section";
import { useEditor } from "../editor/editor-context";
import { fallbackSelectionController } from "../layers/fallback-selection";
import { KeyframeDiamond } from "../timeline/keyframe-diamond";
import { LayerActionBar } from "../layers/layer-actions";
import { getMoveReasonText } from "../layers/move-reason";
import {
  BooleanField,
  ColorField,
  FieldRow,
  NumberField,
  SelectField,
  StatusBadge,
  TextField,
} from "./fields";

type VisibleField = ReturnType<typeof getVisibleFields>[number];
type PropStatus = CanUpdateSequencePropStatus;

const keyframeNavButtonClass =
  "text-muted-foreground-dim hover:text-foreground disabled:hover:text-muted-foreground-dim flex h-5 w-2 items-center justify-center disabled:opacity-30";

const KeyframeControls: React.FC<{
  readonly layer: ResolvedLayer;
  readonly fieldKey: string;
  readonly schema: InteractivitySchema;
  readonly status: CanUpdateSequencePropStatus;
  readonly defaultValue: unknown | null;
}> = ({ layer, fieldKey, schema, status, defaultValue }) => {
  const { actions, playback, composition } = useEditor();
  const frame = usePlaybackFrame(playback);
  const toggle = getEditorKeyframeToggle({
    nodePathInfo: layer.nodePathInfo,
    effectIndex: null,
    track: layer.track,
    schema,
    key: fieldKey,
    propStatus: status,
    optimisticValue: null,
    defaultValue,
    frame,
    durationInFrames: composition?.durationInFrames ?? 1,
  });
  const keyframed = status.status === "keyframed";
  if (!keyframed && !toggle.keyframable) {
    return null;
  }

  return (
    <div className="flex items-center">
      <button
        type="button"
        className={cn(keyframeNavButtonClass, !keyframed && "invisible")}
        disabled={toggle.previousFrame === null}
        aria-label="Go to previous keyframe"
        onClick={() => {
          if (toggle.previousFrame !== null) {
            actions.seek(toggle.previousFrame);
          }
        }}
      >
        <ChevronLeftIcon className="size-2.5" />
      </button>
      <button
        type="button"
        className={cn(
          "flex size-4 items-center justify-center rounded disabled:opacity-30",
          toggle.hasKeyframe
            ? "text-primary"
            : "text-muted-foreground hover:text-foreground",
        )}
        disabled={toggle.change === null}
        aria-label={toggle.hasKeyframe ? "Remove keyframe" : "Add keyframe"}
        title={
          toggle.hasKeyframe
            ? "Remove the keyframe at the playhead"
            : "Add a keyframe at the playhead"
        }
        onClick={() => {
          if (toggle.change !== null) {
            actions.commitKeyframeChanges([toggle.change]);
          }
        }}
      >
        <KeyframeDiamond filled={toggle.hasKeyframe} />
      </button>
      <button
        type="button"
        className={cn(keyframeNavButtonClass, !keyframed && "invisible")}
        disabled={toggle.nextFrame === null}
        aria-label="Go to next keyframe"
        onClick={() => {
          if (toggle.nextFrame !== null) {
            actions.seek(toggle.nextFrame);
          }
        }}
      >
        <ChevronRightIcon className="size-2.5" />
      </button>
    </div>
  );
};

// Radix Select items cannot have an empty string as value.
const defaultOption = "__default__";

const fontWeights = [
  "normal",
  "bold",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
];

type PropFieldEditorProps = {
  readonly fieldKey: string;
  readonly field: VisibleField["field"];
  readonly codeValue: unknown;
  readonly badge: React.ReactNode;
  readonly keyframe: React.ReactNode;
  readonly onCommit: (value: unknown) => void;
  readonly onPreview: (values: Record<string, unknown>) => void;
  readonly onCancelPreview: () => void;
};

const PropEditor: React.FC<{
  readonly layer: ResolvedLayer;
  readonly schema: InteractivitySchema;
  readonly fieldKey: string;
  readonly field: VisibleField["field"];
  readonly status: PropStatus | undefined;
  readonly onUpdate: (updates: SequencePropUpdate[]) => void;
  readonly onPreview: (values: Record<string, unknown>) => void;
  readonly onCancelPreview: () => void;
}> = ({
  layer,
  schema,
  fieldKey,
  field,
  status,
  onUpdate,
  onPreview,
  onCancelPreview,
}) => {
  const { actions } = useEditor();
  const label = getFieldLabel(fieldKey, field);

  if (status?.status === "computed") {
    return (
      <FieldRow label={label} keyframe={null}>
        <div className="text-muted-foreground-dim flex h-7 flex-1 items-center truncate text-[11px]">
          expression
        </div>
        <StatusBadge status="computed" />
      </FieldRow>
    );
  }

  const keyframe =
    status === undefined ? null : (
      <KeyframeControls
        layer={layer}
        fieldKey={fieldKey}
        schema={schema}
        status={status}
        defaultValue={"default" in field ? (field.default ?? null) : null}
      />
    );

  const reset = getEditorPropReset({
    target: "layer",
    schema,
    field,
    key: fieldKey,
    propStatus: status ?? null,
  });
  const resetButton = reset.canReset ? (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={`Reset ${label}`}
      title="Reset to default"
      onClick={() =>
        onUpdate(
          reset.updates.map((update) => ({
            ...update,
            value: update.value === null ? undefined : update.value,
          })),
        )
      }
    >
      <RotateCcwIcon />
    </Button>
  ) : (
    <span className="size-6 shrink-0" />
  );

  if (status?.status === "keyframed") {
    return (
      <KeyframedPropEditor
        layer={layer}
        schema={schema}
        fieldKey={fieldKey}
        field={field}
        status={status}
        badge={
          <>
            <StatusBadge status="keyframed" />
            {resetButton}
          </>
        }
        keyframe={keyframe}
        onPreview={onPreview}
        onCancelPreview={onCancelPreview}
      />
    );
  }

  const commit = (value: unknown) => {
    if (status === undefined) {
      onCancelPreview();
      actions.notifyError(
        new Error(
          getMoveReasonText("source-unknown", getLayerLabel(layer)),
        ),
      );
      return;
    }

    const { update, unchanged } = getEditorPropEdit({
      field,
      key: fieldKey,
      propStatus: status,
      value,
    });
    if (unchanged) {
      onCancelPreview();
    } else {
      onUpdate([update]);
    }
  };

  return (
    <PropFieldEditor
      fieldKey={fieldKey}
      field={field}
      codeValue={status?.codeValue}
      badge={resetButton}
      keyframe={keyframe}
      onCommit={commit}
      onPreview={onPreview}
      onCancelPreview={onCancelPreview}
    />
  );
};

const KeyframedPropEditor: React.FC<{
  readonly layer: ResolvedLayer;
  readonly schema: InteractivitySchema;
  readonly fieldKey: string;
  readonly field: VisibleField["field"];
  readonly status: Extract<PropStatus, { status: "keyframed" }>;
  readonly badge: React.ReactNode;
  readonly keyframe: React.ReactNode;
  readonly onPreview: (values: Record<string, unknown>) => void;
  readonly onCancelPreview: () => void;
}> = ({
  layer,
  schema,
  fieldKey,
  field,
  status,
  badge,
  keyframe,
  onPreview,
  onCancelPreview,
}) => {
  const { actions, playback } = useEditor();
  const frame = usePlaybackFrame(playback);
  const value = getEditorPropValueAtFrame({
    track: layer.track,
    schema,
    key: fieldKey,
    propStatus: status,
    frame,
  });

  const [editorRevision, setEditorRevision] = useState(0);
  if (value === null && status.keyframeSyntax === "frame-callback") {
    return (
      <FieldRow label={getFieldLabel(fieldKey, field)} keyframe={keyframe}>
        <div className="text-muted-foreground-dim flex h-7 flex-1 items-center truncate text-[11px]">
          Outside layer
        </div>
        {badge}
      </FieldRow>
    );
  }

  const commit = async (next: unknown) => {
    if (next === undefined || next === value) {
      onCancelPreview();
      return;
    }

    const change = getEditorKeyframeValueChange({
      nodePathInfo: layer.nodePathInfo,
      effectIndex: null,
      schema,
      key: fieldKey,
      propStatus: status,
      sourceFrame: getEditorKeyframeSourceFrame({
        track: layer.track,
        propStatus: status,
        frame,
      }),
      value: next,
    });
    const changed = change !== null && actions.commitKeyframeChanges([change]);
    if (!changed) setEditorRevision((revision) => revision + 1);
  };

  return (
    <PropFieldEditor
      key={editorRevision}
      fieldKey={fieldKey}
      codeValue={value ?? undefined}
      field={field}
      badge={badge}
      keyframe={keyframe}
      onCommit={(next) => void commit(next)}
      onPreview={onPreview}
      onCancelPreview={onCancelPreview}
    />
  );
};

export const PropFieldEditor: React.FC<PropFieldEditorProps> = ({
  fieldKey,
  field,
  codeValue,
  badge,
  keyframe,
  onCommit: commit,
  onPreview,
  onCancelPreview,
}) => {
  const label = getFieldLabel(fieldKey, field);
  const ariaLabel = label;
  const preview = (value: unknown) => onPreview({ [fieldKey]: value });
  const schemaDefault = "default" in field ? field.default : undefined;

  switch (field.type) {
    case "number": {
      const current = parseNumber(codeValue);
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <NumberField
            ariaLabel={ariaLabel}
            value={current}
            fallbackValue={
              typeof schemaDefault === "number" ? schemaDefault : null
            }
            placeholder={
              typeof schemaDefault === "number" ? String(schemaDefault) : "auto"
            }
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            integer={field.integer}
            allowEmpty
            onCommit={(value) => commit(value === null ? undefined : value)}
            onLiveChange={preview}
            onCancel={onCancelPreview}
          />
        </FieldRow>
      );
    }

    case "boolean":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <BooleanField
            ariaLabel={ariaLabel}
            value={
              typeof codeValue === "boolean"
                ? codeValue
                : Boolean(schemaDefault)
            }
            onCommit={commit}
          />
        </FieldRow>
      );

    case "translate": {
      const value = codeValue ?? schemaDefault;
      const parsed =
        typeof value === "string" ? parseEditorTranslateWithUnits(value) : null;
      if (
        typeof value === "string" &&
        (parsed === null ||
          parsed[0].unit !== "px" ||
          parsed[1].unit !== "px" ||
          parsed[2] !== null)
      ) {
        return (
          <FieldRow label={label} badge={badge} keyframe={keyframe}>
            <TextField ariaLabel={ariaLabel} value={value} onCommit={commit} />
          </FieldRow>
        );
      }

      const current = { x: parsed?.[0].value ?? 0, y: parsed?.[1].value ?? 0 };
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <NumberField
            ariaLabel={`${label} X`}
            value={current.x}
            fallbackValue={null}
            unit="X"
            step={field.step ?? 1}
            onCommit={(x) =>
              commit(
                serializeEditorTranslate({
                  translate: [x ?? 0, current.y, null],
                  decimalPlaces: 2,
                }),
              )
            }
            onLiveChange={(x) =>
              preview(
                serializeEditorTranslate({
                  translate: [x, current.y, null],
                  decimalPlaces: 2,
                }),
              )
            }
            onCancel={onCancelPreview}
          />
          <NumberField
            ariaLabel={`${label} Y`}
            value={current.y}
            fallbackValue={null}
            unit="Y"
            step={field.step ?? 1}
            onCommit={(y) =>
              commit(
                serializeEditorTranslate({
                  translate: [current.x, y ?? 0, null],
                  decimalPlaces: 2,
                }),
              )
            }
            onLiveChange={(y) =>
              preview(
                serializeEditorTranslate({
                  translate: [current.x, y, null],
                  decimalPlaces: 2,
                }),
              )
            }
            onCancel={onCancelPreview}
          />
        </FieldRow>
      );
    }

    case "scale": {
      const current = codeValue ?? schemaDefault;
      const scalar =
        typeof current === "number"
          ? current
          : typeof current === "string" && current.trim() !== ""
            ? Number(current)
            : 1;
      if (typeof current === "string" && !Number.isFinite(scalar)) {
        return (
          <FieldRow label={label} badge={badge} keyframe={keyframe}>
            <TextField
              ariaLabel={ariaLabel}
              value={current}
              onCommit={(value) => commit(value === "" ? undefined : value)}
            />
          </FieldRow>
        );
      }

      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <NumberField
            ariaLabel={ariaLabel}
            value={scalar}
            fallbackValue={null}
            min={field.min}
            max={field.max}
            step={field.step ?? 0.01}
            onCommit={(value) => commit(value ?? 1)}
            onLiveChange={preview}
            onCancel={onCancelPreview}
          />
        </FieldRow>
      );
    }

    case "rotation-css": {
      const rotation = codeValue ?? schemaDefault;
      const parsed =
        typeof rotation === "string" ? parseEditorRotation(rotation) : null;
      if (
        typeof rotation === "string" &&
        (parsed === null ||
          parsed.axis[0] !== 0 ||
          parsed.axis[1] !== 0 ||
          parsed.axis[2] <= 0)
      ) {
        return (
          <FieldRow label={label} badge={badge} keyframe={keyframe}>
            <TextField
              ariaLabel={ariaLabel}
              value={rotation}
              onCommit={commit}
            />
          </FieldRow>
        );
      }

      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <NumberField
            ariaLabel={ariaLabel}
            value={
              parsed?.degrees ?? (typeof rotation === "number" ? rotation : 0)
            }
            fallbackValue={null}
            unit="°"
            step={field.step ?? 1}
            onCommit={(value) =>
              commit(
                serializeEditorRotation({
                  degrees: value ?? 0,
                  decimalPlaces: 2,
                }),
              )
            }
            onLiveChange={(value) =>
              preview(
                serializeEditorRotation({ degrees: value, decimalPlaces: 2 }),
              )
            }
            onCancel={onCancelPreview}
          />
        </FieldRow>
      );
    }

    case "rotation-degrees":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <NumberField
            ariaLabel={ariaLabel}
            value={parseNumber(codeValue ?? schemaDefault) ?? 0}
            fallbackValue={null}
            unit="°"
            min={field.min}
            max={field.max}
            step={field.step ?? 1}
            onCommit={(value) => commit(value ?? 0)}
            onLiveChange={preview}
            onCancel={onCancelPreview}
          />
        </FieldRow>
      );

    case "color":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <ColorField
            ariaLabel={ariaLabel}
            value={typeof codeValue === "string" ? codeValue : ""}
            placeholder={
              typeof schemaDefault === "string" ? schemaDefault : undefined
            }
            onCommit={(value) => commit(value === "" ? undefined : value)}
            onLiveChange={preview}
          />
        </FieldRow>
      );

    case "string":
    case "text-content":
      return (
        <FieldRow
          label={label}
          badge={badge}
          keyframe={keyframe}
          className="items-start"
        >
          <TextField
            ariaLabel={ariaLabel}
            multiline
            value={typeof codeValue === "string" ? codeValue : ""}
            placeholder="Text"
            onCommit={commit}
          />
        </FieldRow>
      );

    case "font-weight":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <SelectField
            ariaLabel={ariaLabel}
            value={codeValue === undefined ? defaultOption : String(codeValue)}
            options={[
              { value: defaultOption, label: "Default" },
              ...(codeValue !== undefined &&
              !fontWeights.includes(String(codeValue))
                ? [{ value: String(codeValue), label: String(codeValue) }]
                : []),
              ...fontWeights.map((weight) => ({
                value: weight,
                label: weight,
              })),
            ]}
            onCommit={(value) =>
              commit(
                value === defaultOption
                  ? undefined
                  : /^\d+$/.test(value)
                    ? Number(value)
                    : value,
              )
            }
          />
        </FieldRow>
      );

    case "enum":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <SelectField
            ariaLabel={ariaLabel}
            value={
              typeof codeValue === "string" ? codeValue : String(field.default)
            }
            options={Object.keys(field.variants).map((variant) => ({
              value: variant,
              label: variant,
            }))}
            onCommit={commit}
          />
        </FieldRow>
      );

    case "font-family":
    case "transform-origin":
    case "asset":
      return (
        <FieldRow label={label} badge={badge} keyframe={keyframe}>
          <TextField
            ariaLabel={ariaLabel}
            value={typeof codeValue === "string" ? codeValue : ""}
            placeholder={
              typeof schemaDefault === "string" ? schemaDefault : undefined
            }
            onCommit={(value) => commit(value === "" ? undefined : value)}
          />
        </FieldRow>
      );

    default:
      return null;
  }
};

export const LayerInspector: React.FC<{ readonly layer: ResolvedLayer }> = ({
  layer,
}) => {
  const { project, actions, composition, host } = useEditor();
  const { selectedItems } = useEditorSelection(
    host?.controller.selection ?? fallbackSelectionController,
  );
  const cropMode =
    getCanvasSelectionHandleMode({ selectedItems })?.mode === "crop";
  const node = getNodeReference(layer.selectionItem);
  const source = layer.source;
  const schema = getLayerSchema(layer);
  const displayName = layer.track.sequence.displayName;
  const label = getLayerLabel(layer);

  const { fields, statuses } = useMemo(() => {
    if (!node || !schema) {
      return { fields: [] as VisibleField[], statuses: null };
    }

    let visible = getVisibleFields(schema);
    const keys = visible.map(({ key }) => key);
    let props: Record<string, CanUpdateSequencePropStatus> | null = null;
    try {
      props = getEditorPropStatuses({
        props: getNodeProps({
          project,
          node,
          keys,
        }).props,
        videoConfig:
          layer.track.sequence.controls?.videoConfigValues ??
          composition ??
          null,
        includeCallbackKeyframes: true,
      });
    } catch {
      return { fields: visible, statuses: null };
    }

    for (const { key, field } of visible) {
      if (field.type !== "enum") continue;
      const status = props[key];
      const current =
        status?.status === "static" && typeof status.codeValue === "string"
          ? status.codeValue
          : field.default;
      const variantFields = getVisibleFields(field.variants[current] ?? {});
      if (variantFields.length > 0) {
        visible = [...visible, ...variantFields];
        try {
          const extra = getEditorPropStatuses({
            props: getNodeProps({
              project,
              node,
              keys: variantFields.map((item) => item.key),
            }).props,
            videoConfig:
              layer.track.sequence.controls?.videoConfigValues ??
              composition ??
              null,
            includeCallbackKeyframes: true,
          });
          props = { ...props, ...extra };
        } catch {
          // Leave the variant fields without status.
        }
      }
    }

    return { fields: visible, statuses: props };
  }, [
    composition,
    node,
    project,
    schema,
    layer.track.sequence.controls?.videoConfigValues,
  ]);

  const grouped = useMemo(() => {
    const groups = new Map<FieldGroup, VisibleField[]>();
    for (const item of fields) {
      const group = getFieldGroup(item.key);
      groups.set(group, [...(groups.get(group) ?? []), item]);
    }

    return fieldGroupOrder
      .filter((group) => groups.has(group))
      .map((group) => ({ group, items: groups.get(group)! }));
  }, [fields]);

  const onUpdate = (updates: SequencePropUpdate[]) => {
    if (node) {
      void actions.commitLayerProps(layer, updates, schema);
    }
  };
  const onPreview = (values: Record<string, unknown>) => {
    actions.previewLayerProps(layer, values);
  };

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-[11px]">
            {source?.tagName ?? layer.track.sequence.type}
          </span>
          {source ? (
            <button
              type="button"
              className="text-muted-foreground-dim hover:text-primary ml-auto truncate text-[11px] tabular-nums"
              onClick={() =>
                actions.reveal(
                  source.filePath,
                  source.location?.line ?? null,
                  source.location?.column ?? null,
                )
              }
            >
              {getFileName(source.filePath)}
              {source.location ? `:${source.location.line}` : ""}
            </button>
          ) : null}
        </div>
        {node ? (
          <TextField
            ariaLabel="Layer name"
            value={displayName.startsWith("<") ? "" : displayName}
            placeholder={label}
            onCommit={(name) => void actions.renameNode(node, name)}
          />
        ) : (
          <div className="text-sm font-medium">{label}</div>
        )}
      </div>
      {source ? (
        <LayerActionBar layer={layer} />
      ) : (
        <p className="text-muted-foreground bg-muted/50 rounded-md p-2 text-[11px] leading-relaxed">
          This layer is not linked to a JSX element in the source code, so it
          cannot be edited here. Elements rendered by dependencies do not carry
          a source location.
        </p>
      )}
      {source && !schema ? (
        <p className="text-muted-foreground bg-muted/50 rounded-md p-2 text-[11px] leading-relaxed">
          <code className="font-mono">&lt;{source.tagName}&gt;</code> is a
          custom component. Its props are edited in the code — use “Reveal in
          code” to jump there.
        </p>
      ) : null}
      <EffectsSection layer={layer} />
      {grouped.map(({ group, items }) => (
        <section key={group} className="flex flex-col gap-2">
          {group === "crop" ? (
            <button
              type="button"
              aria-pressed={cropMode}
              title="Show crop handles on the canvas"
              className={cn(
                "self-start text-[11px] font-medium",
                cropMode
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() =>
                host?.controller.selection.setSelectedItems([
                  cropMode
                    ? layer.selectionItem
                    : {
                        type: "sequence-prop",
                        nodePathInfo: {
                          ...layer.nodePathInfo,
                          auxiliaryKeys: ["controls", "cropLeft"],
                        },
                        key: "cropLeft",
                      },
                ])
              }
            >
              {fieldGroupLabels[group]}
            </button>
          ) : (
            <h3 className="text-muted-foreground text-[11px] font-medium">
              {fieldGroupLabels[group]}
            </h3>
          )}
          {items.map(({ key, field }) => (
            <CopyMenu
              key={key}
              props={[
                {
                  label: getFieldLabel(key, field),
                  item: {
                    type: "sequence-prop",
                    nodePathInfo: layer.nodePathInfo,
                    key,
                  },
                },
              ]}
            >
              <div
                onContextMenuCapture={(event) => {
                  if (isTextField(event.target)) event.stopPropagation();
                }}
              >
                <PropEditor
                  layer={layer}
                  schema={schema ?? {}}
                  fieldKey={key}
                  field={field}
                  status={statuses?.[key]}
                  onUpdate={onUpdate}
                  onPreview={onPreview}
                  onCancelPreview={() => actions.cancelLayerPreview(layer)}
                />
              </div>
            </CopyMenu>
          ))}
        </section>
      ))}
    </div>
  );
};
