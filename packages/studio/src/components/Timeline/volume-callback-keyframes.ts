import {EditorInternals} from '@remotion/sdk';
import {
	Internals,
	type CanUpdateSequencePropStatus,
	type CanUpdateSequencePropStatusKeyframed,
	type PropStatuses,
	type SequencePropsSubscriptionKey,
} from 'remotion';

export type VolumeKeyframeRanges = NonNullable<
	ReturnType<typeof EditorInternals.getTrackVolumeKeyframeRanges>
>;
export const {getTrackVolumeKeyframeRanges}: typeof EditorInternals =
	EditorInternals;

export const getStudioSequencePropStatus = (
	statuses: PropStatuses,
	path: SequencePropsSubscriptionKey,
	key: string,
	timing: VolumeKeyframeRanges | null,
): CanUpdateSequencePropStatus | null => {
	const source = statuses[Internals.makeSequencePropsSubscriptionKey(path)];
	if (
		key === 'volume' &&
		timing &&
		source?.canUpdate &&
		source.props[key]?.status === 'keyframed' &&
		source.props[key].keyframeSyntax === 'frame-callback'
	) {
		const status = Internals.evaluateSourcePropStatusesWithCallbacks(
			source.props,
			path.videoConfigValues,
		)[key];
		if (status.status === 'keyframed') {
			const mountedStatus = {...status, volumeKeyframeRanges: timing};
			return mountedStatus;
		}
	}

	return Internals.getPropStatusesCtx(statuses, path)?.[key] ?? null;
};

export const getCallbackTiming = (
	status: CanUpdateSequencePropStatusKeyframed,
): VolumeKeyframeRanges | null =>
	'volumeKeyframeRanges' in status
		? (status.volumeKeyframeRanges as VolumeKeyframeRanges)
		: null;
