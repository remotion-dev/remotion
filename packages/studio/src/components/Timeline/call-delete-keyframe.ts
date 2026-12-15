import {
	optimisticDeleteEffectKeyframes,
	optimisticDeleteSequenceKeyframes,
	type DeleteKeyframesRequest,
} from '@remotion/studio-shared';
import {useCallback, useContext} from 'react';
import type {SequencePropsSubscriptionKey, InteractivitySchema} from 'remotion';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {
	createOptimisticEffectPropUpdate,
	attachOptimisticEffectPropHistory,
} from '../../helpers/optimistic-effect-props';
import {callApi} from '../call-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {
	previewKeyframeChanges,
	type KeyframePreviewContext,
	type KeyframePreviewChange,
} from './preview-keyframe-changes';

export type DeleteSequenceKeyframeChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	sourceFrame: number;
	schema: InteractivitySchema;
	valueWhenLastKeyframeDeleted: unknown | null;
};

export type DeleteEffectKeyframeChange = DeleteSequenceKeyframeChange & {
	effectIndex: number;
};

const deleteKeyframes = (request: DeleteKeyframesRequest) => {
	const browserStudioOperations = getBrowserStudioOperations();
	if (!browserStudioOperations) {
		return callApi('/api/delete-keyframes', request);
	}

	return browserStudioOperations.keyframes
		? browserStudioOperations.keyframes.deleteKeyframes(request)
		: Promise.reject(new Error('Keyframe editing is unavailable'));
};

type DeleteKeyframesAction = {
	sequenceKeyframes: DeleteSequenceKeyframeChange[];
	effectKeyframes: DeleteEffectKeyframeChange[];
	clientId: string;
};

const isEffectChange = (
	change: DeleteSequenceKeyframeChange | DeleteEffectKeyframeChange,
): change is DeleteEffectKeyframeChange => 'effectIndex' in change;

export const callDeleteKeyframes = ({
	sequenceKeyframes,
	effectKeyframes,
	clientId,
	setters,
	getSnapshot,
}: DeleteKeyframesAction & KeyframePreviewContext): Promise<void> => {
	if (sequenceKeyframes.length === 0 && effectKeyframes.length === 0)
		return Promise.resolve();
	const effectGroups = new Map<string, DeleteEffectKeyframeChange[]>();
	for (const change of effectKeyframes) {
		const key = JSON.stringify([change.nodePath, change.effectIndex]);
		const group = effectGroups.get(key) ?? [];
		group.push(change);
		effectGroups.set(key, group);
	}

	const effectUpdates = [...effectGroups.values()].flatMap((group) => {
		const first = group[0];
		const update = createOptimisticEffectPropUpdate({
			nodePath: first.nodePath,
			effectIndex: first.effectIndex,
			fieldKey: first.fieldKey,
			schema: first.schema,
			applyOptimistic: (previous) =>
				optimisticDeleteEffectKeyframes({
					previous,
					videoConfigValues: first.nodePath.videoConfigValues,
					keyframes: group.map((change) => ({
						effectIndex: change.effectIndex,
						fieldKey: change.fieldKey,
						frame: change.sourceFrame,
						valueWhenLastKeyframeDeleted: change.valueWhenLastKeyframeDeleted,
					})),
				}),
		});
		if (!update.optimistic) return [];
		setters.setPropStatuses(first.nodePath, update.applyOptimistic);
		return [update];
	});
	const changes: KeyframePreviewChange[] = [];
	const groups = new Map<
		string,
		{
			nodePath: SequencePropsSubscriptionKey;
			sequence: DeleteSequenceKeyframeChange[];
			effects: DeleteEffectKeyframeChange[];
		}
	>();
	for (const change of [
		...sequenceKeyframes,
		...effectKeyframes.filter(
			(keyframe) =>
				!Internals.OptimisticEffects.getItems(keyframe.nodePath, null)[
					keyframe.effectIndex
				],
		),
	]) {
		const key = Internals.makeSequencePropsSubscriptionKey(change.nodePath);
		let group = groups.get(key);
		if (!group) {
			group = {nodePath: change.nodePath, sequence: [], effects: []};
			groups.set(key, group);
		}

		if (isEffectChange(change)) group.effects.push(change);
		else group.sequence.push(change);
	}

	for (const group of groups.values()) {
		const update: Parameters<typeof setters.setPropStatuses>[1] = (status) =>
			optimisticDeleteEffectKeyframes({
				previous: optimisticDeleteSequenceKeyframes({
					previous: status,
					videoConfigValues: group.nodePath.videoConfigValues,
					keyframes: group.sequence.map((change) => ({
						fieldKey: change.fieldKey,
						frame: change.sourceFrame,
						valueWhenLastKeyframeDeleted: change.valueWhenLastKeyframeDeleted,
					})),
				}),
				videoConfigValues: group.nodePath.videoConfigValues,
				keyframes: group.effects.map((change) => ({
					effectIndex: change.effectIndex,
					fieldKey: change.fieldKey,
					frame: change.sourceFrame,
					valueWhenLastKeyframeDeleted: change.valueWhenLastKeyframeDeleted,
				})),
			});
		const fields = new Map<string, {key: string; effectIndex: number | null}>();
		for (const change of [...group.sequence, ...group.effects]) {
			const effectIndex = isEffectChange(change) ? change.effectIndex : null;
			fields.set(JSON.stringify([effectIndex, change.fieldKey]), {
				key: change.fieldKey,
				effectIndex,
			});
		}

		changes.push({
			nodePath: group.nodePath,
			fields: [...fields.values()],
			update,
		});
	}

	const preview = previewKeyframeChanges({changes, setters, getSnapshot});
	return deleteKeyframes(
		attachOptimisticEffectPropHistory(
			{
				sequenceKeyframes: sequenceKeyframes.map((keyframe) => ({
					fileName: keyframe.fileName,
					nodePath: keyframe.nodePath,
					key: keyframe.fieldKey,
					frame: keyframe.sourceFrame,
					schema: keyframe.schema,
					valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
				})),
				effectKeyframes: effectKeyframes.map((keyframe) => ({
					fileName: keyframe.fileName,
					sequenceNodePath: keyframe.nodePath,
					effectIndex: keyframe.effectIndex,
					key: keyframe.fieldKey,
					frame: keyframe.sourceFrame,
					schema: keyframe.schema,
					valueWhenLastKeyframeDeleted: keyframe.valueWhenLastKeyframeDeleted,
				})),
				clientId,
			},
			effectUpdates,
		),
	)
		.then((response) => {
			for (const update of effectUpdates) update.acknowledge();
			preview.acknowledgeKeyframes(
				response.results.filter(
					(result) =>
						result.effectIndex === null ||
						Internals.OptimisticEffects.get(result.nodePath) === null,
				),
			);
		})
		.catch((error) => {
			for (const update of effectUpdates) update.rollback();
			preview.fail();
			throw error;
		});
};

export const useDeleteKeyframes = ({
	notifyOnError,
}: {
	notifyOnError: boolean;
}) => {
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	return useCallback(
		(action: DeleteKeyframesAction) =>
			callDeleteKeyframes({...action, setters, getSnapshot}).catch((error) => {
				if (notifyOnError)
					showNotification(
						`Could not delete keyframe: ${error instanceof Error ? error.message : String(error)}`,
						4000,
					);
				throw error;
			}),
		[getSnapshot, notifyOnError, setters],
	);
};
