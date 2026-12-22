import {
  getEditorKeyframeChangeOptimisticValue,
  getEditorKeyframeEasingChange,
  getEditorKeyframeEasingSegments,
  getEditorKeyframes,
  getEditorKeyframeSourceFrame,
  getEditorKeyframeValueChange,
  getEditorPropStatuses,
  getEditorSelectionItemKey,
  type EditorKeyframe,
  type EditorKeyframeChange,
  type EditorKeyframeEasing,
  type EditorKeyframeEasingSegment,
  type EditorOptimisticValue,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
  type TimelineKeyframeProp,
} from "@remotion/sdk";
import {
  getNodeProps,
  type CodemodProject,
  type NodeProps,
} from "@remotion/codemods";
import {
  Internals,
  type CanUpdateSequencePropStatus,
  type CanUpdateSequencePropStatusKeyframed,
  type InteractivitySchema,
  type InteractivitySchemaField,
  type VideoConfigValues,
} from "remotion";
import { getNodeReference, type ResolvedLayer } from "../layers/layers";
import {
  getFieldLabel,
  getLayerSchema,
  getVisibleFields,
} from "../inspector/schemas";

export type KeyframedProp = TimelineKeyframeProp & {
  layer: ResolvedLayer;
  label: string;
  field: InteractivitySchemaField;
  propStatus: CanUpdateSequencePropStatusKeyframed;
  keyframes: EditorKeyframe[];
  easingSegments: EditorKeyframeEasingSegment[];
  rowNodePathInfo: SequenceNodePathInfo;
};

export type KeyframeSelectionItem = Extract<
  EditorSelectionItem,
  { type: "keyframe" }
>;

export type EasingSelectionItem = Extract<
  EditorSelectionItem,
  { type: "easing" }
>;

export const getKeyframeSelectionItem = (
  prop: Pick<KeyframedProp, "rowNodePathInfo">,
  frame: number,
): KeyframeSelectionItem => ({
  type: "keyframe",
  nodePathInfo: prop.rowNodePathInfo,
  frame,
});

export const getEasingSelectionItem = (
  prop: Pick<KeyframedProp, "rowNodePathInfo">,
  segment: EditorKeyframeEasingSegment,
): EasingSelectionItem => ({
  type: "easing",
  nodePathInfo: prop.rowNodePathInfo,
  fromFrame: segment.fromFrame,
  toFrame: segment.toFrame,
  segmentIndex: segment.segmentIndex,
});

const findField = (
  schema: InteractivitySchema,
  key: string,
): InteractivitySchemaField | null => {
  if (schema[key]) {
    return schema[key];
  }

  for (const field of Object.values(schema)) {
    if (field.type !== "enum") continue;
    for (const variant of Object.values(field.variants)) {
      const nested = findField(variant, key);
      if (nested) return nested;
    }
  }

  return null;
};

export const getKeyframedProps = ({
  layers,
  project,
  videoConfig,
}: {
  layers: readonly ResolvedLayer[];
  project: CodemodProject;
  videoConfig: VideoConfigValues;
}): KeyframedProp[] => {
  return layers.flatMap((layer): KeyframedProp[] => {
    const node = getNodeReference(layer.selectionItem);
    if (!node) {
      return [];
    }

    const { track, nodePathInfo } = layer;
    const { controls, effects } = track.sequence;
    const layerSchema = getLayerSchema(layer) ?? {};
    const layerVideoConfig = controls?.videoConfigValues ?? videoConfig;
    let source: NodeProps;
    try {
      const fields = getVisibleFields(layerSchema);
      source = getNodeProps({
        project,
        node,
        keys: fields.map(({ key }) => key),
      });
      // Like the inspector, also read the fields of the current enum variant,
      // such as `style` under the `layout` of a `<Sequence>`.
      const statuses = getEditorPropStatuses({
        props: source.props,
        videoConfig: layerVideoConfig,
        includeCallbackKeyframes: true,
      });
      const variantKeys = fields.flatMap(({ key, field }) => {
        if (field.type !== "enum") return [];
        const status = statuses[key];
        const current =
          status?.status === "static" && typeof status.codeValue === "string"
            ? status.codeValue
            : field.default;
        return getVisibleFields(field.variants[current] ?? {}).map(
          (item) => item.key,
        );
      });
      if (variantKeys.length > 0) {
        source = {
          ...source,
          props: {
            ...source.props,
            ...getNodeProps({ project, node, keys: variantKeys }).props,
          },
        };
      }
    } catch {
      return [];
    }

    const groups = [
      {
        effectIndex: null,
        schema: layerSchema,
        props: source.props,
        auxiliaryKeys: ["controls"],
        labelPrefix: "",
      },
      ...source.effects.flatMap((effect) => {
        const definition = effects[effect.effectIndex];
        return effect.canUpdate && definition
          ? [
              {
                effectIndex: effect.effectIndex,
                schema: definition.schema,
                props: effect.props,
                auxiliaryKeys: ["effects", String(effect.effectIndex)],
                labelPrefix: `${definition.label} `,
              },
            ]
          : [];
      }),
    ];

    return groups.flatMap(
      ({ effectIndex, schema, props, auxiliaryKeys, labelPrefix }) =>
        Object.entries(
          getEditorPropStatuses({
            props,
            videoConfig: layerVideoConfig,
            includeCallbackKeyframes: true,
          }),
        ).flatMap(([key, propStatus]): KeyframedProp[] => {
          const field = findField(schema, key);
          if (
            propStatus.status !== "keyframed" ||
            !field ||
            field.type === "hidden"
          ) {
            return [];
          }

          return [
            {
              layer,
              nodePathInfo,
              effectIndex,
              track,
              schema,
              key,
              propStatus,
              field,
              label: `${labelPrefix}${getFieldLabel(key, field)}`,
              keyframes: getEditorKeyframes({ track, propStatus }),
              easingSegments: getEditorKeyframeEasingSegments({
                track,
                schema,
                key,
                propStatus,
              }),
              rowNodePathInfo: {
                ...nodePathInfo,
                auxiliaryKeys: [...auxiliaryKeys, key],
              },
            },
          ];
        }),
    );
  });
};

export const getSelectedKeyframes = (
  selectedItems: readonly EditorSelectionItem[],
): KeyframeSelectionItem[] =>
  selectedItems.filter(
    (item): item is KeyframeSelectionItem => item.type === "keyframe",
  );

export const getSelectedEasings = (
  selectedItems: readonly EditorSelectionItem[],
): EasingSelectionItem[] =>
  selectedItems.filter(
    (item): item is EasingSelectionItem => item.type === "easing",
  );

export const findKeyframedProp = (
  props: readonly KeyframedProp[],
  item: Pick<KeyframeSelectionItem, "nodePathInfo">,
): KeyframedProp | null => {
  const getRowKey = (rowNodePathInfo: SequenceNodePathInfo) =>
    getEditorSelectionItemKey(getKeyframeSelectionItem({ rowNodePathInfo }, 0));
  const rowKey = getRowKey(item.nodePathInfo);
  return (
    props.find((prop) => getRowKey(prop.rowNodePathInfo) === rowKey) ?? null
  );
};

const normalizeFontWeight = (value: unknown): number | null => {
  if (value === "normal") return 400;
  if (value === "bold") return 700;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)) {
    return Number(value);
  }
  return null;
};

type KeyframeAddChange = NonNullable<
  ReturnType<typeof getEditorKeyframeValueChange>
>;

export const getWritableKeyframeAdd = ({
  field,
  propStatus,
  change,
}: {
  field: InteractivitySchemaField | null;
  propStatus: CanUpdateSequencePropStatus;
  change: KeyframeAddChange;
}): {
  change: KeyframeAddChange;
  optimisticValue: Extract<EditorOptimisticValue, { type: "keyframed" }>;
} | null => {
  const { operation } = change;
  const value =
    field?.type === "font-weight"
      ? normalizeFontWeight(operation.value)
      : operation.value;
  if (value === undefined || value === null) {
    return null;
  }

  const written = { ...change, operation: { ...operation, value } };
  const optimisticValue = getEditorKeyframeChangeOptimisticValue({
    propStatus,
    change: written,
  });
  if (
    optimisticValue?.type !== "keyframed" ||
    (optimisticValue.status.interpolationFunction === "interpolatePaths"
      ? typeof value !== "string"
      : Internals.interpolateKeyframedStatus({
          status: optimisticValue.status,
          frame: operation.frame,
          forceSpringAllowTail: null,
        }) === null)
  ) {
    return null;
  }

  return { change: written, optimisticValue };
};

export const getKeyframeValueChange = ({
  prop,
  frame,
  value,
}: {
  prop: KeyframedProp;
  frame: number;
  value: unknown;
}): KeyframeAddChange | null => {
  const { propStatus } = prop;
  const sourceFrame = getEditorKeyframeSourceFrame({
    track: prop.track,
    propStatus,
    frame,
  });
  const change = propStatus.keyframes.some(
    (keyframe) => keyframe.frame === sourceFrame,
  )
    ? getEditorKeyframeValueChange({
        nodePathInfo: prop.nodePathInfo,
        effectIndex: prop.effectIndex,
        schema: prop.schema,
        key: prop.key,
        propStatus,
        sourceFrame,
        value,
      })
    : null;
  return change
    ? (getWritableKeyframeAdd({ field: prop.field, propStatus, change })
        ?.change ?? null)
    : null;
};

export const getEasingChanges = ({
  items,
  keyframedProps,
  easing,
}: {
  items: readonly EasingSelectionItem[];
  keyframedProps: readonly KeyframedProp[];
  easing: EditorKeyframeEasing;
}): EditorKeyframeChange[] =>
  items.flatMap((item) => {
    const prop = findKeyframedProp(keyframedProps, item);
    const result =
      prop &&
      getEditorKeyframeEasingChange({
        nodePathInfo: prop.nodePathInfo,
        effectIndex: prop.effectIndex,
        schema: prop.schema,
        key: prop.key,
        propStatus: prop.propStatus,
        segmentIndex: item.segmentIndex,
        easing,
      });
    return result?.canEdit ? [result.change] : [];
  });
