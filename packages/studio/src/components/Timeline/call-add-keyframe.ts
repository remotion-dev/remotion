import {
	optimisticAddEffectKeyframe,
	optimisticAddSequenceKeyframe,
	type AddEffectKeyframeRequest,
	type AddKeyframesRequest,
	type AddSequenceKeyframeRequest,
} from '@remotion/studio-shared';
import type {SequencePropsSubscriptionKey, InteractivitySchema} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {
	createOptimisticEffectPropUpdate,
	attachOptimisticEffectPropHistory,
} from '../../helpers/optimistic-effect-props';
import {callApi} from '../call-api';
import {
	previewKeyframeChanges,
	type KeyframePreviewContext,
	type KeyframePreviewChange,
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

const addSequenceKeyframe = (request: AddSequenceKeyframeRequest) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/add-sequence-keyframe', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.addSequenceKeyframe(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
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

const groupByNodePath = <T extends {nodePath: SequencePropsSubscriptionKey}>(
	keyframes: T[],
): T[][] => {
	const groups = new Map<string, T[]>();
	for (const keyframe of keyframes) {
		const key = JSON.stringify([
			keyframe.nodePath,
			'effectIndex' in keyframe ? keyframe.effectIndex : null,
		]);
		const group = groups.get(key) ?? [];
		group.push(keyframe);
		groups.set(key, group);
	}

	return [...groups.values()];
};

export const callAddSequenceKeyframe = ({
	fileName,
	nodePath,
	fieldKey,
	sourceFrame,
	value,
	schema,
	setPropStatuses,
	clientId,
}: {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	sourceFrame: number;
	value: unknown;
	schema: InteractivitySchema;
	setPropStatuses: SetPropStatuses;
	clientId: string;
}): Promise<void> => {
	return enqueueSavePropChange({
		nodePath,
		setPropStatuses,
		applyOptimistic: (prev) =>
			optimisticAddSequenceKeyframe({
				videoConfigValues: nodePath.videoConfigValues,
				previous: prev,
				fieldKey,
				frame: sourceFrame,
				value,
				schema,
			}),
		apiCall: () =>
			addSequenceKeyframe({
				fileName,
				nodePath,
				key: fieldKey,
				frame: sourceFrame,
				value: JSON.stringify(value),
				schema,
				clientId,
			}),
		errorLabel: 'Could not add keyframe',
	});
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
	if (sequenceKeyframes.length === 0 && effectKeyframes.length === 0) {
		return Promise.resolve();
	}

	const changes: KeyframePreviewChange[] = [];
	for (const keyframes of groupByNodePath(sequenceKeyframes)) {
		const [firstKeyframe] = keyframes;
		if (!firstKeyframe) {
			continue;
		}

		changes.push({
			nodePath: firstKeyframe.nodePath,
			fields: keyframes.map(({fieldKey}) => ({
				key: fieldKey,
				effectIndex: null,
			})),
			update: (prev) =>
				keyframes.reduce(
					(current, keyframe) =>
						optimisticAddSequenceKeyframe({
							videoConfigValues: keyframe.nodePath.videoConfigValues,
							previous: current,
							fieldKey: keyframe.fieldKey,
							frame: keyframe.sourceFrame,
							value: keyframe.value,
							schema: keyframe.schema,
						}),
					prev,
				),
		});
	}

	const effectUpdates: ReturnType<typeof createOptimisticEffectPropUpdate>[] =
		[];
	for (const keyframes of groupByNodePath(effectKeyframes)) {
		const [firstKeyframe] = keyframes;
		if (!firstKeyframe) {
			continue;
		}

		const update = createOptimisticEffectPropUpdate({
			nodePath: firstKeyframe.nodePath,
			effectIndex: firstKeyframe.effectIndex,
			fieldKey: firstKeyframe.fieldKey,
			schema: firstKeyframe.schema,
			applyOptimistic: (prev) =>
				keyframes.reduce(
					(current, keyframe) =>
						optimisticAddEffectKeyframe({
							videoConfigValues: keyframe.nodePath.videoConfigValues,
							previous: current,
							effectIndex: keyframe.effectIndex,
							fieldKey: keyframe.fieldKey,
							frame: keyframe.sourceFrame,
							value: keyframe.value,
							schema: keyframe.schema,
						}),
					prev,
				),
		});
		if (update.optimistic) {
			setters.setPropStatuses(firstKeyframe.nodePath, update.applyOptimistic);
			effectUpdates.push(update);
		} else {
			changes.push({
				nodePath: firstKeyframe.nodePath,
				fields: keyframes.map(({fieldKey, effectIndex}) => ({
					key: fieldKey,
					effectIndex,
				})),
				update: update.applyOptimistic,
			});
		}
	}

	const preview = previewKeyframeChanges({changes, setters, getSnapshot});
	return addKeyframes(
		attachOptimisticEffectPropHistory(
			{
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
			effectUpdates,
		),
	)
		.then((response) => {
			for (const update of effectUpdates) update.acknowledge();
			preview.acknowledgeKeyframes(response.results);
		})
		.catch((error) => {
			for (const update of effectUpdates) update.rollback();
			preview.fail();
			throw error;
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
