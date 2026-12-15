import type {ContextType} from 'react';
import {unstable_batchedUpdates} from 'react-dom';
import {Internals, type SequencePropsSubscriptionKey} from 'remotion';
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

export type KeyframePreviewChange = {
	nodePath: SequencePropsSubscriptionKey;
	update: Parameters<KeyframeSetters['setPropStatuses']>[1];
	fields: {key: string; effectIndex: number | null}[];
};

// Give an edit ownership of the status and the canvas override together.
// The preview keeps later edits intact when an earlier write fails or HMR
// arrives before its acknowledgement.
export const previewKeyframeChanges = ({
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
