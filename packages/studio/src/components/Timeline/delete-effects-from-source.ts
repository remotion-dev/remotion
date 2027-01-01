import {
	getTimelineEffectDeletion,
	type EditorSelectionItem,
	type TimelineEffectDeletionOptions,
	type TimelineEffectDeletionReason,
} from '@remotion/sdk';
import {useCallback} from 'react';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {deleteEffects} from '../effect-operations-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {useCurrentTimelineSelectionStateAsRef} from './TimelineSelection';

export type EffectDeletionResult =
	| {status: 'success'}
	| {status: 'error'; reason: string};

const deletionReasonTexts: Record<TimelineEffectDeletionReason, string> = {
	'nothing-selected': 'No effects were selected',
	'not-editable': 'The effect source is unavailable for deletion.',
};

export const deleteEffectsFromSource = async (
	selectedItems: readonly EditorSelectionItem[],
	getEffects: TimelineEffectDeletionOptions['getEffects'],
	currentSelection: ReturnType<
		typeof useCurrentTimelineSelectionStateAsRef
	> | null,
): Promise<EffectDeletionResult> => {
	if (
		!canUseEffectOperations() ||
		(currentSelection !== null && !currentSelection.current.canSelect)
	)
		return {status: 'error', reason: 'Effect editing is unavailable'};
	const deletion = getTimelineEffectDeletion({selectedItems, getEffects});
	if (!deletion.canDelete)
		return {status: 'error', reason: deletionReasonTexts[deletion.reason]};
	try {
		const result = await deleteEffects(
			deletion.effects.map(({sequenceSubscriptionKey, effectIndex}) => ({
				type: 'single-effect',
				fileName: sequenceSubscriptionKey.absolutePath,
				sequenceNodePath: sequenceSubscriptionKey,
				effectIndex,
			})),
		);
		if (!result.success) throw new Error(result.reason);
		return {status: 'success'};
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		showNotification(`Could not delete effect: ${reason}`, 4000);
		return {status: 'error', reason};
	}
};

export const useDeleteEffects = () => {
	const currentSelection = useCurrentTimelineSelectionStateAsRef();
	return useCallback(
		(
			selectedItems: readonly EditorSelectionItem[],
			getEffects: TimelineEffectDeletionOptions['getEffects'],
		) => deleteEffectsFromSource(selectedItems, getEffects, currentSelection),
		[currentSelection],
	);
};
