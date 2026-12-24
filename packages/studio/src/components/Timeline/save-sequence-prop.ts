import {
	optimisticAddSequenceKeyframe,
	optimisticUpdateForEffectPropStatuses,
	optimisticUpdateForPropStatuses,
	type CaptionPatch,
	type SaveSequencePropSourceEdit,
	type SaveSequencePropsResponse,
} from '@remotion/studio-shared';
import type {
	CanUpdateSequencePropsResponse,
	SequencePropsSubscriptionKey,
	InteractivitySchema,
} from 'remotion';
import {
	attachOptimisticEffectPropHistory,
	createOptimisticEffectPropUpdate,
} from '../../helpers/optimistic-effect-props';
import {showNotification} from '../Notifications/NotificationCenter';
import {saveSequenceProps as saveSequencePropsApi} from '../sequence-props-api';
import type {AddSequenceKeyframeChange} from './call-add-keyframe';
import {
	applyOptimisticKeyframeMoves,
	type MoveEffectKeyframeChange,
	type MoveSequenceKeyframeChange,
} from './call-move-keyframe';
import {
	enqueueSavePropChange,
	enqueueSavePropChangeWithResult,
	settleUnsavedStatus,
	trackUnsavedStatus,
	type UnsavedEdit,
} from './save-prop-queue';

export type SetPropStatuses = (
	nodePath: SequencePropsSubscriptionKey,
	values: (
		prev: CanUpdateSequencePropsResponse,
	) => CanUpdateSequencePropsResponse,
) => void;

export type SaveSequencePropChange = {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	value: unknown;
	defaultValue: string | null;
	schema: InteractivitySchema;
	sourceEdit?: SaveSequencePropSourceEdit;
};

type SaveSequencePropsOptions = {
	changes: SaveSequencePropChange[];
	effectChanges:
		| {
				fileName: string;
				nodePath: SequencePropsSubscriptionKey;
				effectIndex: number;
				fieldKey: string;
				value: unknown;
				defaultValue: string | null;
				schema: InteractivitySchema;
		  }[]
		| null;
	addedKeyframes: AddSequenceKeyframeChange[] | null;
	movedKeyframes: {
		sequenceKeyframes: MoveSequenceKeyframeChange[];
		effectKeyframes: MoveEffectKeyframeChange[];
	} | null;
	setPropStatuses: SetPropStatuses;
	clientId: string;
	actionLabel: string;
};

const serializeSequencePropValue = (value: unknown) => {
	if (value === undefined) {
		return {type: 'undefined' as const};
	}

	return {type: 'json' as const, serialized: JSON.stringify(value)};
};

export const saveInlineCaptionPatches = ({
	fileName,
	nodePath,
	schema,
	patches,
	nextCaptions,
	setPropStatuses,
	clientId,
	actionLabel,
}: {
	fileName: string;
	nodePath: SequencePropsSubscriptionKey;
	schema: InteractivitySchema;
	patches: CaptionPatch[];
	nextCaptions: unknown;
	setPropStatuses: SetPropStatuses;
	clientId: string;
	actionLabel: string;
}): Promise<void> => {
	return enqueueSavePropChange({
		nodePath,
		setPropStatuses,
		applyOptimistic: (previous) =>
			optimisticUpdateForPropStatuses({
				previous,
				fieldKey: 'captions',
				value: nextCaptions,
				defaultValue: null,
				schema,
			}),
		apiCall: () =>
			saveSequencePropsApi({
				edits: [],
				captionPatches: [{fileName, nodePath, schema, patches}],
				effectEdits: null,
				addedKeyframes: null,
				movedKeyframes: null,
				clientId,
				actionLabel,
			}),
		errorLabel: 'Could not save captions',
	});
};

const saveSequencePropsInternal = (
	{
		changes,
		effectChanges,
		addedKeyframes,
		movedKeyframes,
		setPropStatuses,
		clientId,
		actionLabel,
	}: SaveSequencePropsOptions,
	reportResult: boolean,
): Promise<SaveSequencePropsResponse | void> => {
	const effectChangesToSave = effectChanges ?? [];
	const keyframesToAdd = addedKeyframes === null ? [] : addedKeyframes;
	const sequenceKeyframes =
		movedKeyframes === null ? [] : movedKeyframes.sequenceKeyframes;
	const effectKeyframes =
		movedKeyframes === null ? [] : movedKeyframes.effectKeyframes;
	if (
		changes.length === 0 &&
		effectChangesToSave.length === 0 &&
		keyframesToAdd.length === 0 &&
		sequenceKeyframes.length === 0 &&
		effectKeyframes.length === 0
	) {
		return Promise.resolve();
	}

	if (
		changes.length === 1 &&
		effectChangesToSave.length === 0 &&
		keyframesToAdd.length === 0 &&
		sequenceKeyframes.length === 0 &&
		effectKeyframes.length === 0
	) {
		const change = changes[0];
		if (change === undefined) {
			throw new Error('Expected a sequence prop change');
		}

		const enqueue = reportResult
			? enqueueSavePropChangeWithResult
			: enqueueSavePropChange;
		return enqueue({
			nodePath: change.nodePath,
			setPropStatuses,
			// Font edits prepare their assets inside the source-mutation queue.
			// Keep the current value until that preparation and persistence finish.
			applyOptimistic: (prev) =>
				change.sourceEdit?.type === 'clipboard-param' ||
				change.sourceEdit?.type === 'google-font'
					? prev
					: optimisticUpdateForPropStatuses({
							previous: prev,
							fieldKey: change.fieldKey,
							value: change.value,
							defaultValue: change.defaultValue,
							schema: change.schema,
						}),
			apiCall: () =>
				saveSequencePropsApi({
					edits: [
						{
							fileName: change.fileName,
							nodePath: change.nodePath,
							key: change.fieldKey,
							value: serializeSequencePropValue(change.value),
							defaultValue: change.defaultValue,
							schema: change.schema,
							sourceEdit: change.sourceEdit ?? null,
						},
					],
					effectEdits: null,
					addedKeyframes: null,
					movedKeyframes: null,
					clientId,
					actionLabel,
				}),
			errorLabel: 'Could not save sequence prop',
		});
	}

	const tracked: {
		nodePath: SequencePropsSubscriptionKey;
		edit: UnsavedEdit;
	}[] = [];
	const setOptimisticPropStatuses: SetPropStatuses = reportResult
		? setPropStatuses
		: (nodePath, update) =>
				setPropStatuses(nodePath, (prev) => {
					const optimistic = update(prev);
					tracked.push({
						nodePath,
						edit: trackUnsavedStatus(nodePath, prev, optimistic),
					});
					return optimistic;
				});

	const effectUpdates = applyOptimisticKeyframeMoves({
		sequenceKeyframes,
		effectKeyframes,
		setPropStatuses: setOptimisticPropStatuses,
	});
	for (const change of effectChangesToSave) {
		const update = createOptimisticEffectPropUpdate({
			nodePath: change.nodePath,
			effectIndex: change.effectIndex,
			fieldKey: change.fieldKey,
			schema: change.schema,
			applyOptimistic: (previous) =>
				optimisticUpdateForEffectPropStatuses({
					previous,
					effectIndex: change.effectIndex,
					fieldKey: change.fieldKey,
					value: change.value,
					schema: change.schema,
				}),
		});
		setOptimisticPropStatuses(change.nodePath, update.applyOptimistic);
		effectUpdates.push(update);
	}

	for (const keyframe of keyframesToAdd) {
		setOptimisticPropStatuses(keyframe.nodePath, (prev) =>
			optimisticAddSequenceKeyframe({
				videoConfigValues: keyframe.nodePath.videoConfigValues,
				previous: prev,
				fieldKey: keyframe.fieldKey,
				frame: keyframe.sourceFrame,
				value: keyframe.value,
				schema: keyframe.schema,
			}),
		);
	}

	for (const change of changes) {
		if (
			change.sourceEdit?.type === 'clipboard-param' ||
			change.sourceEdit?.type === 'google-font'
		) {
			continue;
		}

		setOptimisticPropStatuses(change.nodePath, (prev) =>
			optimisticUpdateForPropStatuses({
				previous: prev,
				fieldKey: change.fieldKey,
				value: change.value,
				defaultValue: change.defaultValue,
				schema: change.schema,
			}),
		);
	}

	return saveSequencePropsApi(
		attachOptimisticEffectPropHistory(
			{
				edits: changes.map((change) => {
					return {
						fileName: change.fileName,
						nodePath: change.nodePath,
						key: change.fieldKey,
						value: serializeSequencePropValue(change.value),
						defaultValue: change.defaultValue,
						schema: change.schema,
						sourceEdit: change.sourceEdit ?? null,
					};
				}),
				effectEdits:
					effectChanges === null
						? null
						: effectChanges.map((change) => ({
								type: 'value' as const,
								fileName: change.fileName,
								sequenceNodePath: change.nodePath,
								effectIndex: change.effectIndex,
								key: change.fieldKey,
								value:
									change.value === undefined
										? null
										: JSON.stringify(change.value),
								defaultValue: change.defaultValue,
								schema: change.schema,
							})),
				addedKeyframes:
					addedKeyframes === null
						? null
						: addedKeyframes.map((keyframe) => ({
								fileName: keyframe.fileName,
								nodePath: keyframe.nodePath,
								key: keyframe.fieldKey,
								frame: keyframe.sourceFrame,
								value: JSON.stringify(keyframe.value),
								schema: keyframe.schema,
							})),
				movedKeyframes:
					movedKeyframes === null
						? null
						: {
								sequenceKeyframes: sequenceKeyframes.map((keyframe) => ({
									fileName: keyframe.fileName,
									nodePath: keyframe.nodePath,
									key: keyframe.fieldKey,
									fromFrame: keyframe.fromFrame,
									toFrame: keyframe.toFrame,
									schema: keyframe.schema,
								})),
								effectKeyframes: effectKeyframes.map((keyframe) => ({
									fileName: keyframe.fileName,
									sequenceNodePath: keyframe.nodePath,
									effectIndex: keyframe.effectIndex,
									key: keyframe.fieldKey,
									fromFrame: keyframe.fromFrame,
									toFrame: keyframe.toFrame,
									schema: keyframe.schema,
								})),
							},
				clientId,
				actionLabel,
			},
			effectUpdates,
		),
	)
		.then((response) => {
			for (const update of effectUpdates) update.acknowledge();
			for (const {nodePath, edit} of tracked) {
				settleUnsavedStatus({
					nodePath,
					edit,
					setPropStatuses,
					failed: false,
				});
			}

			return response;
		})
		.catch((error) => {
			for (const update of effectUpdates) update.rollback();
			if (reportResult) {
				throw error;
			}

			for (const {nodePath, edit} of tracked) {
				settleUnsavedStatus({
					nodePath,
					edit,
					setPropStatuses,
					failed: true,
				});
			}

			showNotification(
				`Could not save sequence props: ${error instanceof Error ? error.message : String(error)}`,
				4000,
			);
		});
};

export const saveSequenceProps = (
	options: SaveSequencePropsOptions,
): Promise<void> =>
	saveSequencePropsInternal(options, false).then(() => undefined);

export const saveSequencePropsWithResult = (
	options: SaveSequencePropsOptions,
): Promise<SaveSequencePropsResponse | null> =>
	saveSequencePropsInternal(options, true).then((result) => result ?? null);
