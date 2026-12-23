"use client";

import {
  areTimelineKeyframeEasingsEqual,
  editorKeyframeEasingPresets,
  getEditorKeyframeSettings,
  getEditorKeyframeSettingsChange,
  getTimelineKeyframeEasing,
  getTimelineKeyframeEasingFields,
  getTimelineKeyframeEasingToWrite,
  timelineKeyframeEasingLimits,
  type EditorKeyframeEasing,
  type EditorKeyframeSettings,
} from "@remotion/sdk";
import { ChevronLeftIcon } from "lucide-react";
import React, { useState } from "react";
import type { ExtrapolateType, InterpolateOutputOption } from "remotion";
import { cn } from "../../lib/utils";
import {
  findKeyframedProp,
  getEasingChanges,
  type EasingSelectionItem,
  type KeyframedProp,
} from "../timeline/keyframes";
import { getLayerLabel } from "../layers/layers";
import { useEditor } from "../editor/editor-context";
import { EasingCurve } from "../timeline/easing-curve";
import { BooleanField, FieldRow, NumberField, SelectField } from "./fields";

type BezierEasing = Extract<EditorKeyframeEasing, { type: "bezier" }>;
type SpringEasing = Extract<EditorKeyframeEasing, { type: "spring" }>;

type EasingFieldsProps<Easing extends EditorKeyframeEasing> = {
  readonly easing: Easing;
  readonly onPreview: (easing: Easing) => void;
  readonly onCommit: (easing: Easing) => void;
  readonly onCancel: () => void;
};

const BezierFields: React.FC<EasingFieldsProps<BezierEasing>> = ({
  easing,
  onPreview,
  onCommit,
  onCancel,
}) => {
  const { x, y } = timelineKeyframeEasingLimits.bezier;
  const coordinate = (key: keyof Omit<BezierEasing, "type">, label: string) => (
    <NumberField
      ariaLabel={label}
      unit={label}
      value={easing[key]}
      fallbackValue={null}
      {...(key.startsWith("x") ? x : y)}
      step={0.01}
      onLiveChange={(value) => onPreview({ ...easing, [key]: value })}
      onCommit={(value) => onCommit({ ...easing, [key]: value ?? easing[key] })}
      onCancel={onCancel}
    />
  );

  return (
    <>
      <FieldRow label="Handle 1">
        {coordinate("x1", "X1")}
        {coordinate("y1", "Y1")}
      </FieldRow>
      <FieldRow label="Handle 2">
        {coordinate("x2", "X2")}
        {coordinate("y2", "Y2")}
      </FieldRow>
    </>
  );
};

const SpringFields: React.FC<EasingFieldsProps<SpringEasing>> = ({
  easing,
  onPreview,
  onCommit,
  onCancel,
}) => {
  const parameter = (
    key: "damping" | "mass" | "stiffness",
    label: string,
  ) => (
    <FieldRow label={label}>
      <NumberField
        ariaLabel={label}
        value={easing[key]}
        fallbackValue={null}
        min={timelineKeyframeEasingLimits.spring[key].min}
        max={timelineKeyframeEasingLimits.spring[key].max}
        step={timelineKeyframeEasingLimits.spring[key].step}
        onLiveChange={(value) => onPreview({ ...easing, [key]: value })}
        onCommit={(value) =>
          onCommit({ ...easing, [key]: value ?? easing[key] })
        }
        onCancel={onCancel}
      />
    </FieldRow>
  );

  return (
    <>
      {parameter("damping", "Damping")}
      {parameter("mass", "Mass")}
      {parameter("stiffness", "Stiffness")}
      <FieldRow label="Clamp overshoot">
        <BooleanField
          ariaLabel="Clamp overshoot"
          value={easing.overshootClamping}
          onCommit={(overshootClamping) =>
            onCommit({ ...easing, overshootClamping })
          }
        />
      </FieldRow>
    </>
  );
};

const capitalize = (value: string) => value[0].toUpperCase() + value.slice(1);

const InterpolationSettings: React.FC<{ readonly prop: KeyframedProp }> = ({
  prop,
}) => {
  const { actions } = useEditor();
  const settings = getEditorKeyframeSettings(prop.propStatus);
  const { clamping } = settings;
  const apply = (next: EditorKeyframeSettings) => {
    const change = getEditorKeyframeSettingsChange({
      nodePathInfo: prop.nodePathInfo,
      effectIndex: prop.effectIndex,
      schema: prop.schema,
      key: prop.key,
      propStatus: prop.propStatus,
      settings: next,
    });
    const { operation } = change;
    if (
      operation.clamping?.left === clamping?.left &&
      operation.clamping?.right === clamping?.right &&
      (operation.posterize ?? null) === settings.posterize &&
      (operation.output ?? null) === settings.output
    ) {
      return;
    }

    void actions.applyKeyframeChanges([change]);
  };
  const extrapolateOptions = settings.extrapolateTypes.map((type) => ({
    value: type,
    label: capitalize(type),
  }));

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-[11px] font-medium">
        Interpolation
      </h3>
      {clamping ? (
        <>
          <FieldRow label={<span title="extrapolateLeft">Before start</span>}>
            <SelectField
              ariaLabel="Extrapolate left"
              value={clamping.left}
              options={extrapolateOptions}
              onCommit={(left) =>
                apply({
                  ...settings,
                  clamping: { ...clamping, left: left as ExtrapolateType },
                })
              }
            />
          </FieldRow>
          <FieldRow label={<span title="extrapolateRight">After end</span>}>
            <SelectField
              ariaLabel="Extrapolate right"
              value={clamping.right}
              options={extrapolateOptions}
              onCommit={(right) =>
                apply({
                  ...settings,
                  clamping: { ...clamping, right: right as ExtrapolateType },
                })
              }
            />
          </FieldRow>
        </>
      ) : null}
      {settings.output ? (
        <FieldRow label="Output">
          <SelectField
            ariaLabel="Output"
            value={settings.output}
            options={[
              { value: "linear", label: "Linear" },
              { value: "perceptual-scale", label: "Perceptual scale" },
            ]}
            onCommit={(output) =>
              apply({ ...settings, output: output as InterpolateOutputOption })
            }
          />
        </FieldRow>
      ) : null}
      <FieldRow label="Posterize">
        <NumberField
          ariaLabel="Posterize"
          value={settings.posterize}
          fallbackValue={null}
          placeholder="Every frame"
          unit="frames"
          min={0}
          step={1}
          integer
          allowEmpty
          onCommit={(posterize) =>
            apply({
              ...settings,
              posterize:
                posterize === null || posterize <= 0 ? null : posterize,
            })
          }
          onCancel={null}
        />
      </FieldRow>
    </section>
  );
};

export const EasingInspector: React.FC<{
  readonly items: readonly EasingSelectionItem[];
}> = ({ items }) => {
  const { keyframedProps, actions } = useEditor();
  const [draft, setDraft] = useState<EditorKeyframeEasing | null>(null);
  const targets = items.flatMap((item) => {
    const prop = findKeyframedProp(keyframedProps, item);
    // All passes of a loop share a segmentIndex, so prefer the clicked pass.
    const segments = prop?.easingSegments.filter(
      (candidate) => candidate.segmentIndex === item.segmentIndex,
    );
    const segment =
      segments?.find((candidate) => candidate.fromFrame === item.fromFrame) ??
      segments?.[0];
    const current =
      prop &&
      getTimelineKeyframeEasing({
        schema: prop.schema,
        key: prop.key,
        propStatus: prop.propStatus,
        segmentIndex: item.segmentIndex,
      });
    return prop && segment && current?.canEdit
      ? [{ prop, segment, easing: current.easing }]
      : [];
  });
  const first = targets[0];
  if (!first) {
    return (
      <p className="text-muted-foreground p-3 text-[11px] leading-relaxed">
        The selected easing is no longer in the source.
      </p>
    );
  }

  const { prop, segment } = first;
  const easing = draft ?? first.easing;
  const fields = getTimelineKeyframeEasingFields(easing);
  const changesFor = (next: EditorKeyframeEasing) =>
    getEasingChanges({ items, keyframedProps, easing: next });
  const preview = (next: EditorKeyframeEasing) => {
    setDraft(next);
    actions.previewKeyframeChanges(
      changesFor(getTimelineKeyframeEasingToWrite(next)),
    );
  };
  const cancel = () => {
    setDraft(null);
    actions.cancelKeyframePreviews(changesFor(easing));
  };
  const commit = (next: EditorKeyframeEasing) => {
    const written = getTimelineKeyframeEasingToWrite(next);
    if (
      targets.every((target) =>
        areTimelineKeyframeEasingsEqual({
          first: target.easing,
          second: written,
        }),
      )
    ) {
      cancel();
      return;
    }

    setDraft(null);
    void actions.applyEasing(items, written);
  };

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex flex-col gap-1">
        <button
          type="button"
          className="text-muted-foreground hover:text-foreground flex items-center gap-1 self-start text-[11px]"
          onClick={() =>
            actions.selectLayer(prop.layer, { mode: "replace" })
          }
        >
          <ChevronLeftIcon className="size-3" />
          {getLayerLabel(prop.layer)}
        </button>
        <div className="text-sm font-medium">
          {prop.label} easing
        </div>
        <div className="text-muted-foreground-dim text-[10px]">
          Frames {segment.fromFrame} – {segment.toFrame}
          {targets.length > 1 ? ` · ${targets.length} segments selected` : ""}
        </div>
      </div>
      <div className="border-border text-primary rounded-md border p-2">
        <EasingCurve
          easing={easing}
          width={240}
          height={140}
          guides
          className="h-auto w-full"
        />
      </div>
      <section className="flex flex-col gap-2">
        <h3 className="text-muted-foreground text-[11px] font-medium">
          Presets
        </h3>
        <div className="grid grid-cols-4 gap-1.5">
          {editorKeyframeEasingPresets.map((preset) => {
            const selected = areTimelineKeyframeEasingsEqual({
              first: easing,
              second: preset.easing,
            });
            return (
              <button
                key={preset.id}
                type="button"
                title={preset.label}
                aria-label={`Apply ${preset.label} easing`}
                aria-pressed={selected}
                className={cn(
                  "flex h-9 items-center justify-center rounded-md border",
                  selected
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:bg-accent hover:text-foreground",
                )}
                onClick={() => commit(preset.easing)}
              >
                <EasingCurve easing={preset.easing} width={32} height={22} />
              </button>
            );
          })}
        </div>
      </section>
      {easing.type === "bezier" ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-muted-foreground text-[11px] font-medium">
            Bezier
          </h3>
          <BezierFields
            easing={{
              type: "bezier",
              x1: fields.bezier[0],
              y1: fields.bezier[1],
              x2: fields.bezier[2],
              y2: fields.bezier[3],
            }}
            onPreview={preview}
            onCommit={commit}
            onCancel={cancel}
          />
        </section>
      ) : easing.type === "spring" ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-muted-foreground text-[11px] font-medium">
            Spring
          </h3>
          <SpringFields
            easing={fields.spring}
            onPreview={preview}
            onCommit={commit}
            onCancel={cancel}
          />
        </section>
      ) : null}
      <InterpolationSettings prop={prop} />
    </div>
  );
};
