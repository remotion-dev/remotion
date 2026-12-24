import type {
	KeyframeMutationResult,
	SequenceNodePathMutation,
} from '@remotion/studio-shared';
import type {ContextType} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {
	Internals,
	type CanUpdateSequencePropsResponse,
	type InteractivitySchema,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {
	attachOptimisticEffectPropHistory,
	createOptimisticEffectPropUpdate,
} from '../../helpers/optimistic-effect-props';
import {createCanvasDragPreview} from '../canvas-drag-preview';

type KeyframeSetters = Pick<
	ContextType<typeof Internals.VisualModeSettersContext>,
	| 'setPropStatuses'
	| 'setPropStatusesBatch'
	| 'updateDragOverrides'
	| 'updateDragOverridesBatch'
	| 'updateEffectDragOverridesBatch'
>;

export type KeyframePreviewContext = {
	setters: KeyframeSetters;
	getSnapshot: ContextType<
		typeof Internals.VisualModePropStatusesSubscriptionContext
	>['getSnapshot'];
};

type KeyframePreviewChange = {
	nodePath: SequencePropsSubscriptionKey;
	update: Parameters<KeyframeSetters['setPropStatuses']>[1];
	fields: {key: string; effectIndex: number | null}[];
};

// Give an edit ownership of the status and the canvas override together.
// The preview keeps later edits intact when an earlier write fails or HMR
// arrives before its acknowledgement.
const previewKeyframeChanges = ({
	setters,
	getSnapshot,
	changes,
}: KeyframePreviewContext & {
	changes: KeyframePreviewChange[];
}) => {
	const preview = createCanvasDragPreview({
		updateDragOverrides: setters.updateDragOverrides,
		setPropStatuses: setters.setPropStatuses,
		setPropStatusesBatch: setters.setPropStatusesBatch,
		getPropStatuses: (nodePath) =>
			getSnapshot(Internals.makeSequencePropsSubscriptionKey(nodePath)) ??
			undefined,
	});
	const updates: Parameters<typeof setters.setPropStatusesBatch>[0][number][] =
		[];
	const sequenceOverrides: Parameters<
		typeof preview.setDragOverridesBatch
	>[0][number][] = [];
	const effectOverrides: Parameters<
		typeof preview.setEffectDragOverridesBatch
	>[0][number][] = [];
	for (const {nodePath, update, fields} of changes) {
		const previous = getSnapshot(
			Internals.makeSequencePropsSubscriptionKey(nodePath),
		);
		if (!previous?.canUpdate) continue;
		const next = update(previous);
		if (!next.canUpdate) continue;
		for (const {key, effectIndex} of fields) {
			const effect =
				effectIndex === null
					? null
					: next.effects.find((item) => item.effectIndex === effectIndex);
			const source =
				effectIndex === null
					? next.props[key]
					: effect?.canUpdate
						? effect.props[key]
						: null;
			if (!source) continue;
			const status = Internals.evaluateSourcePropStatusesWithCallbacks(
				{value: source},
				nodePath.videoConfigValues,
			).value;
			const value =
				status.status === 'keyframed'
					? {type: 'keyframed' as const, status}
					: status.status === 'static'
						? Internals.makeStaticDragOverride(status.codeValue)
						: null;
			if (value === null) continue;
			if (effectIndex === null) sequenceOverrides.push({nodePath, key, value});
			else
				effectOverrides.push({
					nodePath,
					effectIndex,
					key,
					value,
				});
		}

		updates.push({nodePath, update});
	}

	unstable_batchedUpdates(() => {
		preview.setDragOverridesBatch(
			sequenceOverrides,
			setters.updateDragOverridesBatch,
		);
		preview.setEffectDragOverridesBatch(
			effectOverrides,
			setters.updateEffectDragOverridesBatch,
		);
		preview.setPropStatusesBatch(updates);
	});
	return preview;
};

type KeyframeTarget = {
	nodePath: SequencePropsSubscriptionKey;
	fieldKey: string;
	schema: InteractivitySchema;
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

export const commitKeyframeChanges = async <
	T extends KeyframeTarget,
	Request extends object,
>({
	setters,
	getSnapshot,
	sequenceKeyframes,
	effectKeyframes,
	applySequence,
	applyEffect,
	request,
	save,
}: KeyframePreviewContext & {
	sequenceKeyframes: T[];
	effectKeyframes: (T & {effectIndex: number})[];
	applySequence: (
		previous: CanUpdateSequencePropsResponse,
		keyframe: T,
	) => CanUpdateSequencePropsResponse;
	applyEffect: (
		previous: CanUpdateSequencePropsResponse,
		keyframe: T & {effectIndex: number},
	) => CanUpdateSequencePropsResponse;
	request: Request;
	save: (request: Request) => Promise<{
		results: KeyframeMutationResult[];
		nodePathMutation: SequenceNodePathMutation | null;
	}>;
}): Promise<void> => {
	if (sequenceKeyframes.length === 0 && effectKeyframes.length === 0) return;
	const changes: KeyframePreviewChange[] = [];
	for (const group of groupByNodePath(sequenceKeyframes)) {
		const {nodePath} = group[0];
		changes.push({
			nodePath,
			fields: [...new Set(group.map((item) => item.fieldKey))].map((key) => ({
				key,
				effectIndex: null,
			})),
			update: (previous) => group.reduce(applySequence, previous),
		});
	}

	const effectUpdates: ReturnType<typeof createOptimisticEffectPropUpdate>[] =
		[];
	for (const group of groupByNodePath(effectKeyframes)) {
		const {nodePath, effectIndex, fieldKey, schema} = group[0];
		const update = createOptimisticEffectPropUpdate({
			nodePath,
			effectIndex,
			fieldKey,
			schema,
			applyOptimistic: (previous) => group.reduce(applyEffect, previous),
		});
		if (update.optimistic) {
			setters.setPropStatuses(nodePath, update.applyOptimistic);
			effectUpdates.push(update);
		} else {
			changes.push({
				nodePath,
				fields: [...new Set(group.map((item) => item.fieldKey))].map((key) => ({
					key,
					effectIndex,
				})),
				update: update.applyOptimistic,
			});
		}
	}

	const preview = previewKeyframeChanges({changes, setters, getSnapshot});
	try {
		const response = await save(
			attachOptimisticEffectPropHistory(request, effectUpdates),
		);
		for (const update of effectUpdates) update.acknowledge();
		preview.acknowledgeKeyframes(response.results, response.nodePathMutation);
	} catch (error) {
		for (const update of effectUpdates) update.rollback();
		preview.fail();
		throw error;
	}
};
