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
} from "@remotion/sdk";
import { getNodeProps, type CodemodProject } from "@remotion/codemods";
import type {
  CanUpdateSequencePropStatus,
  CanUpdateSequencePropStatusKeyframed,
  InteractivitySchema,
  InteractivitySchemaField,
  VideoConfigValues,
} from "remotion";
import { getNodeReference, type ResolvedLayer } from "../layers/layers";
import { getLayerSchema, getVisibleFields } from "../inspector/schemas";

export type KeyframedProp = {
  layer: ResolvedLayer;
  key: string;
  field: InteractivitySchemaField;
  schema: InteractivitySchema;
  propStatus: CanUpdateSequencePropStatusKeyframed;
  keyframes: EditorKeyframe[];
  easingSegments: EditorKeyframeEasingSegment[];
  nodePathInfo: SequenceNodePathInfo;
};

export type KeyframeSelectionItem = Extract<
  EditorSelectionItem,
  { type: "keyframe" }
>;

export type EasingSelectionItem = Extract<
  EditorSelectionItem,
  { type: "easing" }
>;

/**
 * The selection identity of a prop's keyframe row. The controller keeps keyframe
 * selection items under the sequence with the schema key as auxiliary path,
 * like the Remotion Studio does.
 */
export const getKeyframedPropNodePathInfo = (
  layer: ResolvedLayer,
  key: string,
): SequenceNodePathInfo => ({
  ...layer.nodePathInfo,
  auxiliaryKeys: ["controls", key],
});

export const getKeyframeSelectionItem = (
  prop: Pick<KeyframedProp, "nodePathInfo">,
  frame: number,
): KeyframeSelectionItem => ({
  type: "keyframe",
  nodePathInfo: prop.nodePathInfo,
  frame,
});

export const getEasingSelectionItem = (
  prop: Pick<KeyframedProp, "nodePathInfo">,
  segment: EditorKeyframeEasingSegment,
): EasingSelectionItem => ({
  type: "easing",
  nodePathInfo: prop.nodePathInfo,
  fromFrame: segment.fromFrame,
  toFrame: segment.toFrame,
  segmentIndex: segment.segmentIndex,
});

const getKeyframedPropKey = (prop: Pick<KeyframedProp, "nodePathInfo">) =>
  getEditorSelectionItemKey({
    type: "sequence-prop",
    nodePathInfo: prop.nodePathInfo,
    key: prop.nodePathInfo.auxiliaryKeys.slice(1).join("."),
  });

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
    const schema = getLayerSchema(layer);
    if (!node || !schema) {
      return [];
    }

    const fields = getVisibleFields(schema);
    let props: Record<string, CanUpdateSequencePropStatus>;
    try {
      props = getEditorPropStatuses({
        props: getNodeProps({
          project,
          node,
          keys: fields.map(({ key }) => key),
        }).props,
        videoConfig:
          layer.track.sequence.controls?.videoConfigValues ?? videoConfig,
        includeCallbackKeyframes: true,
      });
    } catch {
      return [];
    }

    return fields.flatMap(({ key, field }): KeyframedProp[] => {
      const propStatus = props[key];
      if (propStatus?.status !== "keyframed") {
        return [];
      }

      const nodePathInfo = getKeyframedPropNodePathInfo(layer, key);
      return [
        {
          layer,
          key,
          field,
          schema,
          propStatus,
          keyframes: getEditorKeyframes({ track: layer.track, propStatus }),
          easingSegments: getEditorKeyframeEasingSegments({
            track: layer.track,
            schema,
            key,
            propStatus,
          }),
          nodePathInfo,
        },
      ];
    });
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
  item: Pick<KeyframedProp, "nodePathInfo">,
): KeyframedProp | null => {
  const key = getKeyframedPropKey(item);
  return props.find((prop) => getKeyframedPropKey(prop) === key) ?? null;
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
        nodePathInfo: prop.layer.nodePathInfo,
        effectIndex: null,
        schema: prop.schema,
        key: prop.key,
        propStatus: prop.propStatus,
        segmentIndex: item.segmentIndex,
        easing,
      });
    return change ? [change] : [];
  });
