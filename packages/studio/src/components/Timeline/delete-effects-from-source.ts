import {EditorInternals, type EffectDeletionTarget} from '@remotion/sdk';
import {useCallback} from 'react';
import {canUseEffectOperations} from '../../helpers/browser-studio-operations';
import {deleteEffects} from '../effect-operations-api';
import {showNotification} from '../Notifications/NotificationCenter';
import {useCurrentTimelineSelectionStateAsRef} from './TimelineSelection';

const {getDeleteEffectsFromSourceRequest} = EditorInternals;

export type EffectDeletionResult =
	| {status: 'success'}
	| {status: 'error'; reason: string};

export const deleteEffectsFromSource = async (
	targets: readonly EffectDeletionTarget[],
	currentSelection: ReturnType<
		typeof useCurrentTimelineSelectionStateAsRef
	> | null,
): Promise<EffectDeletionResult> => {
	const deletion = getDeleteEffectsFromSourceRequest({
		targets,
		canUseEffectOperations: canUseEffectOperations(),
		canSelect:
			currentSelection === null ? null : currentSelection.current.canSelect,
	});
	if (deletion.status === 'error') return deletion;
	try {
		const result = await deleteEffects(deletion.request);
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
		(targets: readonly EffectDeletionTarget[]) =>
			deleteEffectsFromSource(targets, currentSelection),
		[currentSelection],
	);
};
