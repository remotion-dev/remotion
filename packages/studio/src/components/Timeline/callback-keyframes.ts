import {EditorInternals} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';

export type CallbackKeyframeRanges = NonNullable<
	ReturnType<typeof EditorInternals.getCallbackTiming>
>;
export const {getCallbackTiming}: typeof EditorInternals = EditorInternals;

export const isCallbackKey = (key: string) =>
	key === 'volume' || key === 'playbackRate' || key === 'toneFrequency';

export const getStudioSequencePropStatus = (
	statuses: PropStatuses,
	path: SequencePropsSubscriptionKey,
	key: string,
	timing: CallbackKeyframeRanges | null,
): CanUpdateSequencePropStatus | null => {
	if (!timing || !isCallbackKey(key)) {
		return Internals.getPropStatusesCtx(statuses, path)?.[key] ?? null;
	}

	const source = statuses[Internals.makeSequencePropsSubscriptionKey(path)];
	if (!source?.canUpdate) return null;
	const status =
		Internals.evaluateSourcePropStatusesWithCallbacks(
			source.props,
			path.videoConfigValues,
		)[key] ?? null;
	if (
		status?.status === 'keyframed' &&
		status.keyframeSyntax === 'frame-callback'
	) {
		const mounted = {...status, callbackKeyframeRanges: timing};
		return mounted;
	}

	if (
		status?.status === 'static' &&
		(key === 'playbackRate' || key === 'toneFrequency')
	) {
		return EditorInternals.getStaticCallbackStatus(status, timing);
	}

	return status;
};
