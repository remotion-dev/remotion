import {
	Internals,
	type EffectsSource,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';

export const getEffectsSource = (
	propStatuses: PropStatuses,
	nodePath: SequencePropsSubscriptionKey | null,
): EffectsSource | null => {
	const status = nodePath
		? propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)]
		: null;
	return status?.canUpdate ? status.effectsSource : null;
};
