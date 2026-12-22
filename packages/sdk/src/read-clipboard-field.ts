import type {CanUpdateSequencePropStatus, InteractivitySchema} from 'remotion';
import {
	findClipboardEffect,
	getClipboardLayer,
	readClipboardSource,
	type ClipboardSource,
} from './clipboard-source-status';
import {getUnwrittenParamStatus} from './effect-prop-clipboard';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';
import {getLayerKeyframeTiming, withKeyframeTiming} from './keyframe-ranges';
import type {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {getEditorPropStatuses} from './prop-statuses';
import type {EditorSelectionItem} from './selection';
import {getLayerPropStatus} from './sequence-prop-clipboard';

/** The prop of the layer or the param of the effect that a selection item belongs to. */
export const readClipboardField = (
	source: ClipboardSource,
	selection: Exclude<EditorSelectionItem, {type: 'guide'}>,
	field: NonNullable<ReturnType<typeof parseKeyframeFieldFromNodePath>>,
): {
	readonly layer: EditorLayer;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly schema: InteractivitySchema;
	readonly propStatus: CanUpdateSequencePropStatus | null;
} | null => {
	const layer = getClipboardLayer(source, selection.nodePathInfo);
	if (!layer?.nodePathInfo) {
		return null;
	}

	const {sequence, nodePathInfo} = layer;
	if (field.type === 'sequence') {
		return sequence.controls
			? {
					layer,
					nodePathInfo,
					schema: sequence.controls.schema,
					propStatus: getLayerPropStatus(
						{sequence, nodePathInfo: selection.nodePathInfo},
						readClipboardSource(source, selection, [field.fieldKey]),
						field.fieldKey,
					),
				}
			: null;
	}

	const status = readClipboardSource(source, selection, []);
	const effect = findClipboardEffect(status, field.effectIndex);
	const effectSchemas = status?.canUpdate ? status.effectSchemas : null;
	const schema = effectSchemas
		? effectSchemas[field.effectIndex]
		: sequence.effects[field.effectIndex]?.schema;
	if (!schema || !effect?.canUpdate) {
		return null;
	}

	return {
		layer,
		nodePathInfo,
		schema,
		propStatus: withKeyframeTiming(
			getEditorPropStatuses({
				props: effect.props,
				videoConfig:
					selection.nodePathInfo.sequenceSubscriptionKey.videoConfigValues,
				includeCallbackKeyframes: false,
			})[field.fieldKey] ?? getUnwrittenParamStatus(effect, effectSchemas),
			getLayerKeyframeTiming(sequence),
		),
	};
};
