import {findEditorLayers, type TimelineKeyframeProp} from '@remotion/sdk';
import {Internals, type PropStatuses} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from '../../helpers/get-timeline-sequence-sort-key';
import {getProjectedEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {
	getLayerKeyframeTiming,
	getStudioSequencePropStatus,
} from './sequence-keyframe-timing';

export const getTimelineKeyframeProp = ({
	nodePathInfo,
	tracks,
	propStatuses,
	preferLayerVideoConfig,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	/** Whether the current video config of the layer replaces the one in `nodePathInfo`. */
	readonly preferLayerVideoConfig: boolean;
}): TimelineKeyframeProp | null => {
	const field = parseKeyframeFieldFromNodePath(nodePathInfo.auxiliaryKeys);
	const [layer] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [nodePathInfo],
	});
	if (field === null || !layer?.sequence.controls) {
		return null;
	}

	const {sequence, keyframeDisplayOffset, keyframePlaybackRate} = layer;
	const {controls} = layer.sequence;
	const nodePath = {
		...nodePathInfo.sequenceSubscriptionKey,
		videoConfigValues:
			(preferLayerVideoConfig ? controls.videoConfigValues : null) ??
			nodePathInfo.sequenceSubscriptionKey.videoConfigValues,
	};
	const base = {
		nodePathInfo: {...nodePathInfo, sequenceSubscriptionKey: nodePath},
		key: field.fieldKey,
		// The status of a layer prop carries the timing of the layer.
		track: {keyframeDisplayOffset, keyframePlaybackRate},
	};

	if (field.type === 'sequence') {
		return {
			...base,
			effectIndex: null,
			schema: controls.schema,
			propStatus: getStudioSequencePropStatus(
				propStatuses,
				nodePath,
				field.fieldKey,
				getLayerKeyframeTiming(sequence),
			),
		};
	}

	const {effectIndex} = field;
	const effect = Internals.OptimisticEffects.getItems(
		nodePath,
		sequence.effects,
	)[effectIndex]?.definition;
	if (!effect) {
		return null;
	}

	const effectStatus = getProjectedEffectPropStatuses({
		propStatuses,
		nodePath,
		effectIndex,
	});
	return {
		...base,
		effectIndex,
		schema: effect.schema,
		propStatus:
			effectStatus.type === 'can-update-effect'
				? (effectStatus.props[field.fieldKey] ?? null)
				: null,
	};
};
