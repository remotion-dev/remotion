import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {
	isAnyClipboardSourceUnknown,
	type ClipboardSource,
} from './clipboard-source-status';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getTimelineKeyframeEasing,
	type TimelineKeyframeEasingReason,
} from './keyframe-easing';
import type {EditorKeyframeEasing} from './keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {readClipboardField} from './read-clipboard-field';
import type {EditorSelectionItem} from './selection';

export type EasingSelection = Extract<EditorSelectionItem, {type: 'easing'}>;

export type SelectedEasingUpdate = {
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly fieldKey: string;
	readonly schema: InteractivitySchema;
	readonly segmentIndex: number;
	readonly currentEasing: EditorKeyframeEasing;
	readonly propStatus: CanUpdateSequencePropStatusKeyframed;
} & (
	| {readonly type: 'sequence'}
	| {readonly type: 'effect'; readonly effectIndex: number}
);

/** The easing that is selected, or why it cannot be read or changed. */
export const getSelectedEasing = (
	source: ClipboardSource,
	selection: EasingSelection,
): SelectedEasingUpdate | TimelineKeyframeEasingReason | 'source-unknown' => {
	const field = parseKeyframeFieldFromNodePath(
		selection.nodePathInfo.auxiliaryKeys,
	);
	const target = field ? readClipboardField(source, selection, field) : null;
	if (!field || !target || target.propStatus?.status !== 'keyframed') {
		return isAnyClipboardSourceUnknown(source, [selection])
			? 'source-unknown'
			: 'not-keyframed';
	}

	const {nodePathInfo, schema, propStatus} = target;
	const easing = getTimelineKeyframeEasing({
		schema,
		key: field.fieldKey,
		propStatus,
		segmentIndex: selection.segmentIndex,
	});
	if (!easing.canEdit) {
		return easing.reason;
	}

	const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
	return {
		...(field.type === 'sequence'
			? {type: 'sequence' as const}
			: {type: 'effect' as const, effectIndex: field.effectIndex}),
		fileName: nodePath.absolutePath,
		nodePath,
		nodePathInfo,
		fieldKey: field.fieldKey,
		schema,
		segmentIndex: selection.segmentIndex,
		currentEasing: easing.easing,
		propStatus,
	};
};
