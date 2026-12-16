import {
	optimisticAddEffectKeyframe,
	optimisticAddSequenceKeyframe,
	type AddEffectKeyframeRequest,
	type AddKeyframesRequest,
} from '@remotion/studio-shared';
import type {SequencePropsSubscriptionKey, InteractivitySchema} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {
	createOptimisticEffectPropUpdate,
	attachOptimisticEffectPropHistory,
} from '../../helpers/optimistic-effect-props';
import {callApi} from '../call-api';
import {
	commitKeyframeChanges,
	type KeyframePreviewContext,
} from './preview-keyframe-changes';
import {enqueueSavePropChange} from './save-prop-queue';
import type {SetPropStatuses} from './save-sequence-prop';

export type AddSequenceKeyframeChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	sourceFrame: number;
	value: unknown;
	schema: InteractivitySchema;
};

export type AddEffectKeyframeChange = AddSequenceKeyframeChange & {
	effectIndex: number;
};

const addEffectKeyframe = (request: AddEffectKeyframeRequest) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/add-effect-keyframe', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.addEffectKeyframe(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
};

export const addKeyframes = (request: AddKeyframesRequest) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/add-keyframes', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.addKeyframes(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
};

export const callAddKeyframes = ({
	sequenceKeyframes,
	effectKeyframes,
	setters,
	getSnapshot,
	clientId,
}: {
	sequenceKeyframes: AddSequenceKeyframeChange[];
	effectKeyframes: AddEffectKeyframeChange[];
	clientId: string;
} & KeyframePreviewContext): Promise<void> => {
	return commitKeyframeChanges({
		setters,
		getSnapshot,
		sequenceKeyframes,
		effectKeyframes,
		applySequence: (previous, keyframe) =>
			optimisticAddSequenceKeyframe({
				previous,
				fieldKey: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				value: keyframe.value,
				schema: keyframe.schema,
				videoConfigValues: keyframe.nodePath.videoConfigValues,
			}),
		applyEffect: (previous, keyframe) =>
			optimisticAddEffectKeyframe({
				previous,
				fieldKey: keyframe.fieldKey,
				effectIndex: keyframe.effectIndex,
				frame: keyframe.sourceFrame,
				value: keyframe.value,
				schema: keyframe.schema,
				videoConfigValues: keyframe.nodePath.videoConfigValues,
			}),
		save: addKeyframes,
		request: {
			paste: null,
			sequenceKeyframes: sequenceKeyframes.map((keyframe) => ({
				fileName: keyframe.fileName,
				nodePath: keyframe.nodePath,
				key: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				value: JSON.stringify(keyframe.value),
				schema: keyframe.schema,
			})),
			effectKeyframes: effectKeyframes.map((keyframe) => ({
				fileName: keyframe.fileName,
				sequenceNodePath: keyframe.nodePath,
				effectIndex: keyframe.effectIndex,
				key: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				value: JSON.stringify(keyframe.value),
				schema: keyframe.schema,
			})),
			clientId,
		},
	});
};

export const callAddEffectKeyframe = ({
	fileName,
	nodePath,
	effectIndex,
	fieldKey,
	sourceFrame,
	value,
	schema,
	setPropStatuses,
	clientId,
}: {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	effectIndex: number;
	fieldKey: string;
	sourceFrame: number;
	value: unknown;
	schema: InteractivitySchema;
	setPropStatuses: SetPropStatuses;
	clientId: string;
}): Promise<void> => {
	const update = createOptimisticEffectPropUpdate({
		nodePath,
		effectIndex,
		fieldKey,
		schema,
		applyOptimistic: (prev) =>
			optimisticAddEffectKeyframe({
				videoConfigValues: nodePath.videoConfigValues,
				previous: prev,
				effectIndex,
				fieldKey,
				frame: sourceFrame,
				value,
				schema,
			}),
	});
	return enqueueSavePropChange({
		nodePath,
		setPropStatuses,
		applyOptimistic: update.applyOptimistic,
		applyServerResponse: (previous, response) =>
			update.optimistic ? previous : update.applyResponse(previous, response),
		apiCall: () =>
			addEffectKeyframe(
				attachOptimisticEffectPropHistory(
					{
						fileName,
						sequenceNodePath: nodePath,
						effectIndex,
						key: fieldKey,
						frame: sourceFrame,
						value: JSON.stringify(value),
						schema,
						clientId,
					},
					[update],
				),
			)
				.then((response) => {
					if (update.optimistic)
						setPropStatuses(nodePath, (previous) =>
							update.applyResponse(previous, response),
						);
					return response;
				})
				.catch((error) => {
					update.rollback();
					throw error;
				}),
		errorLabel: 'Could not add keyframe',
	});
};
