import {
  getEditorKeyframeEasingChange,
  getEditorKeyframeEasingSegments,
  getEditorKeyframes,
  getEditorPropStatuses,
  getEditorSelectionItemKey,
  type EditorKeyframe,
  type EditorKeyframeChange,
  type EditorKeyframeEasing,
  type EditorKeyframeEasingSegment,
  type EditorSelectionItem,
  type SequenceNodePathInfo,
  type TimelineKeyframeProp,
} from "@remotion/sdk";
import {
  getNodeProps,
  type CodemodProject,
  type NodeProps,
} from "@remotion/codemods";
import type {
  CanUpdateSequencePropStatusKeyframed,
  InteractivitySchema,
  InteractivitySchemaField,
  VideoConfigValues,
} from "remotion";
import { getNodeReference, type ResolvedLayer } from "../layers/layers";
import {
  getFieldLabel,
  getLayerSchema,
  getVisibleFields,
} from "../inspector/schemas";

/** A keyframed prop of a layer, or a keyframed parameter of one of its effects. */
export type KeyframedProp = TimelineKeyframeProp & {
  layer: ResolvedLayer;
  label: string;
  field: InteractivitySchemaField;
  propStatus: CanUpdateSequencePropStatusKeyframed;
  keyframes: EditorKeyframe[];
  easingSegments: EditorKeyframeEasingSegment[];
  /**
   * The selection identity of the keyframe row: the layer with the path of the
   * prop, like the Remotion Studio does.
   */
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
    let source: NodeProps;
    try {
      source = getNodeProps({
        project,
        node,
        keys: getVisibleFields(layerSchema).map(({ key }) => key),
      });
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
            videoConfig: controls?.videoConfigValues ?? videoConfig,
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
    const change =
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
    return change ? [change] : [];
  });
