import {EditorInternals, findEditorLayers} from '@remotion/sdk';
import type {PropStatuses} from 'remotion';
import {Internals} from 'remotion';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from '../../helpers/get-timeline-sequence-sort-key';
import {getProjectedEffectPropStatuses} from '../../helpers/optimistic-effect-projection';
import {
	type useDeleteKeyframes,
	type DeleteEffectKeyframeChange,
	type DeleteSequenceKeyframeChange,
} from './call-delete-keyframe';
import {
	getKeyframePlaybackRate,
	getKeyframeDisplayOffset,
	getKeyframeSourceFrame,
} from './get-timeline-keyframes';
import {parseKeyframeFieldFromNodePath} from './parse-keyframe-field-from-node-path';
import {getLayerKeyframeTiming} from './sequence-keyframe-timing';
import {getStudioSequencePropStatus} from './sequence-keyframe-timing';

const {deduplicateTimelineKeyframeDeletions, getValueWhenLastKeyframeDeleted} =
	EditorInternals;

type SelectedKeyframeDeletion =
	| ({type: 'sequence'} & DeleteSequenceKeyframeChange)
	| ({type: 'effect'} & DeleteEffectKeyframeChange);

const getSelectedKeyframeDeletion = ({
	nodePathInfo,
	frame,
	tracks,
	propStatuses,
	timelinePosition,
}: {
	nodePathInfo: SequenceNodePathInfo;
	frame: number;
	readonly tracks: readonly EditorLayer[];
	propStatuses: PropStatuses;
	timelinePosition: number;
}): SelectedKeyframeDeletion | null => {
	const field = parseKeyframeFieldFromNodePath(nodePathInfo.auxiliaryKeys);
	if (field === null) {
		return null;
	}

	const [track] = findEditorLayers({
		layers: tracks,
		nodePathInfos: [nodePathInfo],
	});
	const sequence = track?.sequence ?? null;
	if (!sequence?.controls) {
		return null;
	}

	const nodePath = nodePathInfo.sequenceSubscriptionKey;
	const fileName = nodePath.absolutePath;

	if (field.type === 'effect') {
		const effect = Internals.OptimisticEffects.getItems(
			nodePath,
			sequence.effects,
		)[field.effectIndex]?.definition;
		if (!effect) {
			return null;
		}

		const effectStatus = getProjectedEffectPropStatuses({
			propStatuses,
			nodePath,
			effectIndex: field.effectIndex,
		});
		const effectPropStatus =
			effectStatus?.type === 'can-update-effect'
				? effectStatus.props[field.fieldKey]
				: null;
		const effectKeyframeDisplayOffset = getKeyframeDisplayOffset({
			propStatus: effectPropStatus,
			keyframeDisplayOffset: track?.keyframeDisplayOffset ?? 0,
			keyframePlaybackRate: track?.keyframePlaybackRate ?? 1,
		});
		const effectSourceFrame = getKeyframeSourceFrame({
			displayFrame: frame,
			keyframeDisplayOffset: effectKeyframeDisplayOffset,
			keyframePlaybackRate: track?.keyframePlaybackRate ?? 1,
			propStatus: effectPropStatus,
		});
		const effectPlayheadSourceFrame =
			(timelinePosition - effectKeyframeDisplayOffset) *
			getKeyframePlaybackRate(
				effectPropStatus,
				track?.keyframePlaybackRate ?? 1,
			);
		const effectValueWhenLastKeyframeDeleted = getValueWhenLastKeyframeDeleted({
			propStatus: effectPropStatus,
			playheadSourceFrame: effectPlayheadSourceFrame,
		});

		return {
			type: 'effect',
			fileName,
			nodePath,
			effectIndex: field.effectIndex,
			fieldKey: field.fieldKey,
			sourceFrame: effectSourceFrame,
			schema: effect.schema,
			valueWhenLastKeyframeDeleted: effectValueWhenLastKeyframeDeleted,
		};
	}

	const sequencePropStatus = getStudioSequencePropStatus(
		propStatuses,
		nodePath,
		field.fieldKey,
		getLayerKeyframeTiming(sequence),
	);
	const keyframeDisplayOffset = getKeyframeDisplayOffset({
		propStatus: sequencePropStatus ?? null,
		keyframeDisplayOffset: track?.keyframeDisplayOffset ?? 0,
		keyframePlaybackRate: track?.keyframePlaybackRate ?? 1,
	});
	const sourceFrame = getKeyframeSourceFrame({
		displayFrame: frame,
		keyframeDisplayOffset,
		keyframePlaybackRate: track?.keyframePlaybackRate ?? 1,
		propStatus: sequencePropStatus ?? null,
	});
	const playheadSourceFrame = getKeyframeSourceFrame({
		displayFrame: timelinePosition,
		propStatus: sequencePropStatus,
		keyframeDisplayOffset,
		keyframePlaybackRate: track?.keyframePlaybackRate ?? 1,
	});
	if (!Number.isFinite(sourceFrame)) return null;
	const sequenceValueWhenLastKeyframeDeleted = getValueWhenLastKeyframeDeleted({
		propStatus: sequencePropStatus ?? null,
		playheadSourceFrame,
	});

	return {
		type: 'sequence',
		fileName,
		nodePath,
		fieldKey: field.fieldKey,
		sourceFrame,
		schema: sequence.controls.schema,
		valueWhenLastKeyframeDeleted: sequenceValueWhenLastKeyframeDeleted,
	};
};

export const deleteSelectedKeyframes = ({
	keyframes,
	tracks,
	deleteKeyframes,
	clientId,
	propStatuses,
	timelinePosition,
}: {
	keyframes: {
		nodePathInfo: SequenceNodePathInfo;
		frame: number;
	}[];
	readonly tracks: readonly EditorLayer[];
	deleteKeyframes: ReturnType<typeof useDeleteKeyframes>;
	clientId: string;
	propStatuses: PropStatuses;
	timelinePosition: number;
}): Promise<void> | null => {
	const deletions = deduplicateTimelineKeyframeDeletions(
		keyframes
			.map((keyframe) =>
				getSelectedKeyframeDeletion({
					nodePathInfo: keyframe.nodePathInfo,
					frame: keyframe.frame,
					tracks,
					propStatuses,
					timelinePosition,
				}),
			)
			.filter(
				(deletion): deletion is SelectedKeyframeDeletion => deletion !== null,
			),
	);

	if (deletions.length === 0) {
		return null;
	}

	return deleteKeyframes({
		sequenceKeyframes: deletions.filter(
			(
				deletion,
			): deletion is SelectedKeyframeDeletion & {
				type: 'sequence';
			} => deletion.type === 'sequence',
		),
		effectKeyframes: deletions.filter(
			(
				deletion,
			): deletion is SelectedKeyframeDeletion & {
				type: 'effect';
			} => deletion.type === 'effect',
		),
		clientId,
	});
};
