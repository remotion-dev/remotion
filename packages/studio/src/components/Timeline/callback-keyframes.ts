import {EditorInternals} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';

export type CallbackKeyframeRanges = NonNullable<
	ReturnType<typeof EditorInternals.getTrackCallbackKeyframeRanges>
>;
export const {getTrackCallbackKeyframeRanges}: typeof EditorInternals =
	EditorInternals;

export const isCallbackKey = (key: string) =>
	key === 'volume' || key === 'playbackRate' || key === 'toneFrequency';

export const getStudioSequencePropStatus = (
	statuses: PropStatuses,
	path: SequencePropsSubscriptionKey,
	key: string,
	timing: CallbackKeyframeRanges | null,
): CanUpdateSequencePropStatus | null => {
	const source = statuses[Internals.makeSequencePropsSubscriptionKey(path)];
	if (
		isCallbackKey(key) &&
		timing &&
		source?.canUpdate &&
		source.props[key]?.status === 'keyframed' &&
		source.props[key].keyframeSyntax === 'frame-callback'
	) {
		const callbackStatus = Internals.evaluateSourcePropStatusesWithCallbacks(
			source.props,
			path.videoConfigValues,
		)[key];
		if (callbackStatus.status === 'keyframed') {
			const mountedStatus = {...callbackStatus, callbackKeyframeRanges: timing};
			return mountedStatus;
		}
	}

	const status = Internals.getPropStatusesCtx(statuses, path)?.[key] ?? null;
	if (
		timing &&
		(key === 'playbackRate' || key === 'toneFrequency') &&
		status?.status === 'static'
	) {
		const {canKeyframe: _canKeyframe, ...localStatus} = status;
		const mounted = {...localStatus, callbackKeyframeRanges: timing};
		return mounted;
	}

	return status;
};

export const getCallbackTiming = (
	status: CanUpdateSequencePropStatus,
): CallbackKeyframeRanges | null =>
	'callbackKeyframeRanges' in status
		? (status.callbackKeyframeRanges as CallbackKeyframeRanges)
		: null;
