import type {PropStatuses} from 'remotion';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {getKeyframeAtDisplayFrameInRanges} from './get-timeline-keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {
	isCallbackKey,
	getStudioSequencePropStatus,
	getLayerKeyframeTiming,
} from './sequence-keyframe-timing';
import type {TimelineSelection} from './TimelineSelection';

type KeyframeSelection = Extract<
	TimelineSelection,
	{type: 'keyframe' | 'easing'}
>;

export const getSelectionCallbackRange = (
	item: KeyframeSelection,
	track: EditorLayer,
	field: ReturnType<typeof parseKeyframeFieldFromNodePath>,
	propStatuses: PropStatuses,
) => {
	if (field?.type !== 'sequence' || !isCallbackKey(field.fieldKey)) return null;
	const timing = getLayerKeyframeTiming(track.sequence);
	const ranges = timing?.callback ?? null;
	if (ranges === null) return null;
	const status = getStudioSequencePropStatus(
		propStatuses,
		item.nodePathInfo.sequenceSubscriptionKey,
		field.fieldKey,
		timing,
	);
	if (
		status?.status !== 'keyframed' ||
		status.keyframeSyntax !== 'frame-callback'
	)
		return null;
	if (item.type === 'keyframe') {
		const point = getKeyframeAtDisplayFrameInRanges(
			item.frame,
			ranges(),
			status,
		);
		return point ? {from: point.frame, to: point.frame} : null;
	}

	const from = status.keyframes[item.segmentIndex];
	const to = status.keyframes[item.segmentIndex + 1];
	return from && to ? {from: from.frame, to: to.frame} : null;
};

export const getKeyframeContextName = (
	item: KeyframeSelection,
	track: EditorLayer,
	propStatuses: PropStatuses,
): string | null => {
	const field = parseKeyframeFieldFromNodePath(item.nodePathInfo.auxiliaryKeys);
	if (!field) return null;
	const property = field.type === 'effect' ? 'Effect property' : 'Property';
	const range = getSelectionCallbackRange(item, track, field, propStatuses);
	let timing;
	if (item.type === 'keyframe') {
		timing = `keyframe at frame ${item.frame}`;
		if (range) timing += ` (callback frame ${range.from})`;
	} else {
		timing = `easing from frame ${item.fromFrame} to ${item.toFrame}`;
		if (range) timing += ` (callback frames ${range.from} to ${range.to})`;
	}

	return `${property} "${field.fieldKey}", ${timing}`;
};
