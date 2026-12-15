import {EditorInternals} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';

export type LayerKeyframeTiming = NonNullable<
	ReturnType<typeof EditorInternals.getLayerKeyframeTiming>
>;
export const {
	getLayerKeyframeTiming,
	getKeyframeRanges,
	withKeyframeTiming,
}: typeof EditorInternals = EditorInternals;

export const isCallbackKey = (key: string) =>
	key === 'volume' || key === 'playbackRate' || key === 'toneFrequency';

export const getStudioSequencePropStatus = (
	statuses: PropStatuses,
	path: SequencePropsSubscriptionKey,
	key: string,
	timing: LayerKeyframeTiming | null,
): CanUpdateSequencePropStatus | null => {
	if (!timing || !isCallbackKey(key)) {
		return withKeyframeTiming(
			Internals.getPropStatusesCtx(statuses, path)?.[key] ?? null,
			timing,
		);
	}

	const source = statuses[Internals.makeSequencePropsSubscriptionKey(path)];
	if (!source?.canUpdate) return null;
	const status =
		Internals.evaluateSourcePropStatusesWithCallbacks(
			source.props,
			path.videoConfigValues,
		)[key] ?? null;
	if (
		status?.status === 'static' &&
		(key === 'playbackRate' || key === 'toneFrequency')
	) {
		return EditorInternals.getStaticCallbackStatus(status, timing.callback);
	}

	return withKeyframeTiming(status, timing);
};
