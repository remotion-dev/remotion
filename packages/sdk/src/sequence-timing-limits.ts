import type {TSequence} from 'remotion';
import {Internals} from 'remotion';
import type {TimelineTrackData} from './get-timeline-sequence-sort-key';
import {getTimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
import type {EditorSequencePropStatusResolver} from './sequence-props-change';

export type EditorSequenceTimingLimits = {
	readonly playbackRate: number;
	readonly minimumFrom: number;
	readonly maximumFrom: number;
	readonly minimumDuration: number;
	readonly maximumDuration: number;
	readonly minimumTrimBefore: number;
	readonly maximumTrimBefore: number;
	readonly minimumTrimAfter: number;
	readonly maximumTrimAfter: number;
};

export const getEditorSequenceTimingLimits = ({
	track,
	tracks,
	sequences,
	compositionDurationInFrames,
	movingSequenceIds,
	getSequencePropStatuses,
	getMediaDurationInSeconds,
}: {
	readonly track: TimelineTrackData;
	readonly tracks: readonly TimelineTrackData[];
	readonly sequences: readonly TSequence[];
	readonly compositionDurationInFrames: number;
	readonly movingSequenceIds: ReadonlySet<string> | null;
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): EditorSequenceTimingLimits | null => {
	if (!sequences.some((sequence) => sequence.id === track.sequence.id)) {
		return null;
	}

	const props = track.nodePathInfo
		? getSequencePropStatuses(track.nodePathInfo, [
				'durationInFrames',
				'trimBefore',
				'trimAfter',
				'playbackRate',
				'loop',
			])
		: null;
	const limits = getTimelineSequenceTimingLimits({
		track,
		tracks,
		sequences,
		timelineDurationInFrames: compositionDurationInFrames,
		movingSequenceIds,
		propStatuses:
			track.nodePathInfo && props
				? {
						[Internals.makeSequencePropsSubscriptionKey(
							track.nodePathInfo.sequenceSubscriptionKey,
						)]: {
							canUpdate: true,
							props,
							effects: [],
							durationDependentKeyframes: null,
						},
					}
				: {},
		getMediaDurationInSeconds,
	});

	return {
		playbackRate: limits.playbackRate,
		minimumFrom: limits.minimumFrom,
		maximumFrom: limits.maximumFrom,
		minimumDuration: limits.minimumDuration,
		maximumDuration: limits.maximumDuration,
		minimumTrimBefore: limits.minimumTrimBefore,
		maximumTrimBefore: limits.maximumTrimBefore,
		minimumTrimAfter: limits.minimumTrimAfter,
		maximumTrimAfter: limits.maximumTrimAfter,
	};
};
