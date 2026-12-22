import {useCallback, useContext} from 'react';
import {
	Internals,
	type EffectsSource,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';
import {useSyncExternalStore} from './use-sync-external-store';

export const getEffectsSource = (
	propStatuses: PropStatuses,
	nodePath: SequencePropsSubscriptionKey | null,
): EffectsSource | null => {
	const status = nodePath
		? propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)]
		: null;
	return status?.canUpdate ? status.effectsSource : null;
};

// Rerenders only when the effects source of this layer changes, not when any
// other status in the project changes.
export const useEffectsSource = (
	nodePath: SequencePropsSubscriptionKey | null,
): EffectsSource | null => {
	const store = useContext(Internals.VisualModePropStatusesSubscriptionContext);
	const key =
		nodePath === null
			? null
			: Internals.makeSequencePropsSubscriptionKey(nodePath);
	const subscribe = useCallback(
		(listener: () => void) => store.subscribe(key, listener),
		[key, store],
	);
	const getSnapshot = useCallback(() => {
		const status = store.getSnapshot(key);
		return status?.canUpdate ? status.effectsSource : null;
	}, [key, store]);
	return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
};
