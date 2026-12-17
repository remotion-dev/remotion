import {findEditorLayers} from '@remotion/sdk';
import {getEffectFieldsToShow} from '@remotion/studio-shared';
import {unstable_batchedUpdates} from 'react-dom';
import type {
	CanUpdateSequencePropStatus,
	PropStatuses,
	InteractivitySchemaField,
	SequencePropsSubscriptionKey,
	InteractivitySchema,
} from 'remotion';
import {Internals} from 'remotion';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {
	getProjectedEffectPropStatuses,
	projectEffectPropStatuses,
} from '../../helpers/optimistic-effect-projection';
import {showNotification} from '../Notifications/NotificationCenter';
import {getSequencePropResetChanges} from './get-sequence-prop-reset-changes';
import {saveMultipleEffectProps} from './save-effect-prop';
import type {SetPropStatuses} from './save-sequence-prop';
import {
	saveSequenceProps,
	saveSequencePropsWithResult,
} from './save-sequence-prop';
import {
	getStudioSequencePropStatus,
	getLayerKeyframeTiming,
} from './sequence-keyframe-timing';
import type {TimelineSelection} from './TimelineSelection';
import type {usePlaybackRatePreview} from './use-playback-rate-preview';
import type {useSequencePropPreview} from './use-sequence-prop-preview';

type SequencePropResetTarget = {
	readonly type: 'sequence-prop';
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly value: unknown;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
};

type EffectPropResetTarget = {
	readonly type: 'effect-prop';
	readonly fileName: string;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly effectIndex: number;
	readonly fieldKey: string;
	readonly value: unknown;
	readonly defaultValue: string | null;
	readonly schema: InteractivitySchema;
};

type TimelinePropResetTarget = SequencePropResetTarget | EffectPropResetTarget;

type PropResetSelection = TimelineSelection & {
	type: 'sequence-prop' | 'sequence-effect-prop';
};

const isPropResetSelection = (
	selection: TimelineSelection,
): selection is PropResetSelection =>
	selection.type === 'sequence-prop' ||
	selection.type === 'sequence-effect-prop';

function assertPropResetSelections(
	selections: readonly TimelineSelection[],
): asserts selections is readonly PropResetSelection[] {
	for (const selection of selections) {
		if (!isPropResetSelection(selection)) {
			throw new Error(
				`Assertion failed: Cannot reset timeline selection of type ${selection.type}`,
			);
		}
	}
}

const isVisibleFieldSchema = (
	fieldSchema: InteractivitySchemaField | undefined,
): fieldSchema is Exclude<InteractivitySchemaField, {type: 'hidden'}> =>
	fieldSchema !== undefined && fieldSchema.type !== 'hidden';

const isNonDefaultCodeValue = ({
	propStatus,
	defaultValue,
}: {
	readonly propStatus: unknown;
	readonly defaultValue: unknown;
}) =>
	JSON.stringify(propStatus ?? defaultValue) !== JSON.stringify(defaultValue);

const isResettablePropStatus = ({
	propStatus,
	defaultValue,
	canResetToUndefined,
}: {
	readonly propStatus: CanUpdateSequencePropStatus | null | undefined;
	readonly defaultValue: unknown;
	readonly canResetToUndefined: boolean;
}) => {
	if (!propStatus) {
		return false;
	}

	if (defaultValue === undefined) {
		return (
			canResetToUndefined &&
			propStatus.status === 'static' &&
			propStatus.codeValue !== undefined
		);
	}

	if (propStatus.status === 'keyframed') {
		return true;
	}

	if (propStatus.status === 'computed') {
		return false;
	}

	return isNonDefaultCodeValue({
		propStatus: propStatus.codeValue,
		defaultValue,
	});
};

const getDefaultValue = (
	fieldSchema: Exclude<InteractivitySchemaField, {type: 'hidden'}>,
) =>
	fieldSchema.default !== undefined
		? JSON.stringify(fieldSchema.default)
		: null;

const getActiveFieldSchema = ({
	schema,
	key,
	resolveValue,
}: {
	readonly schema: InteractivitySchema;
	readonly key: string;
	readonly resolveValue: (key: string) => unknown;
}) => {
	return Internals.flattenActiveSchema(schema, resolveValue)[key];
};

export const getTimelinePropResetTargets = ({
	selections,
	tracks,
	propStatuses,
}: {
	readonly selections: readonly TimelineSelection[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
}): TimelinePropResetTarget[] | null => {
	const propSelections = selections.filter(isPropResetSelection);
	if (propSelections.length === 0) {
		return null;
	}

	if (propSelections.length !== selections.length) {
		return null;
	}

	assertPropResetSelections(selections);

	const resetTargets: TimelinePropResetTarget[] = [];
	for (const selection of selections) {
		const [track] = findEditorLayers({
			layers: tracks,
			nodePathInfos: [selection.nodePathInfo],
		});
		const sequence = track?.sequence ?? null;
		if (!sequence) {
			continue;
		}

		const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
		if (selection.type === 'sequence-prop') {
			if (!sequence.controls) {
				continue;
			}

			const sequencePropStatus = Internals.getPropStatusesCtx(
				propStatuses,
				nodePath,
			);
			const {merged: sequenceValuesDotNotation} =
				Internals.computeEffectiveSchemaValuesDotNotation({
					schema: sequence.controls.schema,
					currentValue: sequence.controls.runtimeValues.getSnapshot(),
					overrideValues: {},
					propStatus: sequencePropStatus,
					frame: null,
				});
			const sequenceFieldSchema = getActiveFieldSchema({
				schema: sequence.controls.schema,
				key: selection.key,
				resolveValue: (key) => sequenceValuesDotNotation[key],
			});
			const selectedPropStatus = getStudioSequencePropStatus(
				propStatuses,
				nodePath,
				selection.key,
				getLayerKeyframeTiming(sequence),
			);
			if (
				!isVisibleFieldSchema(sequenceFieldSchema) ||
				!isResettablePropStatus({
					propStatus: selectedPropStatus,
					defaultValue: sequenceFieldSchema.default,
					canResetToUndefined: selection.key === 'premountFor',
				})
			) {
				continue;
			}

			resetTargets.push({
				type: 'sequence-prop',
				fileName: nodePath.absolutePath,
				nodePath,
				fieldKey: selection.key,
				value: sequenceFieldSchema.default,
				defaultValue: getDefaultValue(sequenceFieldSchema),
				schema: sequence.controls.schema,
			});
			continue;
		}

		const effect = Internals.OptimisticEffects.getItems(
			nodePath,
			sequence.effects,
		)[selection.i]?.definition;
		const field = effect
			? getEffectFieldsToShow({
					effect,
					effectIndex: selection.i,
					nodePath,
					propStatuses: projectEffectPropStatuses(propStatuses, nodePath),
					getEffectDragOverrides: () => ({}),
				}).find((candidate) => candidate.key === selection.key)
			: null;
		const fieldSchema = field?.fieldSchema;
		const effectStatus = getProjectedEffectPropStatuses({
			propStatuses,
			nodePath,
			effectIndex: selection.i,
		});
		const propStatus =
			effectStatus.type === 'can-update-effect'
				? effectStatus.props[selection.key]
				: null;
		if (
			!effect ||
			!isVisibleFieldSchema(fieldSchema) ||
			!isResettablePropStatus({
				propStatus,
				defaultValue: fieldSchema.default,
				canResetToUndefined: false,
			})
		) {
			continue;
		}

		resetTargets.push({
			type: 'effect-prop',
			fileName: nodePath.absolutePath,
			nodePath,
			effectIndex: selection.i,
			fieldKey: selection.key,
			value: fieldSchema.default,
			defaultValue: getDefaultValue(fieldSchema),
			schema: effect.schema,
		});
	}

	return resetTargets;
};

export const resetSelectedTimelineProps = ({
	selections,
	tracks,
	propStatuses,
	setPropStatuses,
	clientId,
	takePreview,
	takePlaybackRatePreview,
}: {
	readonly selections: readonly TimelineSelection[];
	readonly tracks: readonly EditorLayer[];
	readonly propStatuses: PropStatuses;
	readonly setPropStatuses: SetPropStatuses;
	readonly clientId: string;
	readonly takePreview: ReturnType<
		typeof useSequencePropPreview
	>['takePreview'];
	readonly takePlaybackRatePreview: ReturnType<
		typeof usePlaybackRatePreview
	>['take'];
}): Promise<void> | null => {
	const resetTargets = getTimelinePropResetTargets({
		selections,
		tracks,
		propStatuses,
	});
	if (resetTargets === null || resetTargets.length === 0) {
		return null;
	}

	const sequencePropTargets = resetTargets.filter(
		(target): target is SequencePropResetTarget =>
			target.type === 'sequence-prop',
	);
	const effectPropTargets = resetTargets.filter(
		(target): target is EffectPropResetTarget => target.type === 'effect-prop',
	);

	const resetPromises: Promise<void>[] = [];

	if (sequencePropTargets.length > 0) {
		const changes = [
			...new Map(
				sequencePropTargets
					.flatMap((target) => getSequencePropResetChanges(target))
					.map((change) => [
						JSON.stringify([
							Internals.makeSequencePropsSubscriptionKey(change.nodePath),
							change.fieldKey,
						]),
						change,
					]),
			).values(),
		];
		const options = {
			addedKeyframes: null,
			movedKeyframes: null,
			clientId,
			undoLabel:
				sequencePropTargets.length > 1
					? 'Reset selected sequence props'
					: 'Reset sequence prop',
			redoLabel:
				sequencePropTargets.length > 1
					? 'Reapply selected sequence props'
					: 'Reapply sequence prop',
		};
		if (changes.some((change) => change.fieldKey === 'playbackRate')) {
			const preview = takePreview();
			const retiming = takePlaybackRatePreview(
				changes.map((change) => ({...change, defaultValue: change.value})),
				(keyframe) =>
					effectPropTargets.some(
						(target) =>
							target.effectIndex === keyframe.effectIndex &&
							target.fieldKey === keyframe.fieldKey &&
							Internals.makeSequencePropsSubscriptionKey(target.nodePath) ===
								Internals.makeSequencePropsSubscriptionKey(keyframe.nodePath),
					),
			);
			if (retiming === null) {
				preview.cancel();
			} else {
				for (const change of changes)
					preview.setDragOverrides(
						change.nodePath,
						change.fieldKey,
						Internals.makeStaticDragOverride(change.value),
					);
				resetPromises.push(
					unstable_batchedUpdates(() => {
						retiming.commit();
						return saveSequencePropsWithResult({
							...options,
							changes: changes.map((change) =>
								change.fieldKey === 'playbackRate'
									? {...change, sourceEdit: {type: 'playback-rate' as const}}
									: change,
							),
							setPropStatuses: preview.setPropStatuses,
						});
					})
						.then((response) => {
							if (response && !response.canUpdate)
								throw new Error(
									'The layer could not be updated. Try the edit again.',
								);
							preview.acknowledge(response);
							retiming.preview.acknowledge(response);
						})
						.catch((error) => {
							preview.fail();
							retiming.preview.fail();
							showNotification(
								`Could not reset Playback rate: ${error instanceof Error ? error.message : String(error)}`,
								4000,
							);
						}),
				);
			}
		} else {
			resetPromises.push(
				saveSequenceProps({...options, changes, setPropStatuses}),
			);
		}
	}

	if (effectPropTargets.length > 0) {
		resetPromises.push(
			saveMultipleEffectProps({
				changes: effectPropTargets.map((target) => ({
					type: 'value',
					fileName: target.fileName,
					nodePath: target.nodePath,
					effectIndex: target.effectIndex,
					fieldKey: target.fieldKey,
					value: target.value,
					defaultValue: target.defaultValue,
					schema: target.schema,
				})),
				setPropStatuses,
				clientId,
				undoLabel:
					effectPropTargets.length > 1
						? 'Reset selected effect props'
						: 'Reset effect prop',
				redoLabel:
					effectPropTargets.length > 1
						? 'Reapply selected effect props'
						: 'Reapply effect prop',
			}),
		);
	}

	return Promise.all(resetPromises).then(() => undefined);
};
