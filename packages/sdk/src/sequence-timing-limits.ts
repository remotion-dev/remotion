import type {TSequence} from 'remotion';
import {Internals} from 'remotion';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {getTimelineSequenceTimingLimits} from './get-timeline-sequence-timing-limits';
import type {EditorSequencePropStatusResolver} from './sequence-props-change';

export type EditorSequenceTimingLimits = {
	/** Convert an absolute composition frame to the enclosing layer's clock. */
	readonly getParentFrame: (compositionFrame: number) => number;
	/** Convert a duration in parent frames to the durationInFrames prop. */
	readonly getSourceDuration: (duration: number) => number;
	/** Duration before the gesture, in parent frames. */
	readonly initialDuration: number;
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
	readonly track: EditorLayer;
	readonly tracks: readonly EditorLayer[];
	readonly sequences: readonly TSequence[];
	readonly compositionDurationInFrames: number;
	readonly movingSequenceIds: ReadonlySet<string> | null;
	readonly getSequencePropStatuses: EditorSequencePropStatusResolver;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}): EditorSequenceTimingLimits | null => {
	const sequence = sequences.find((item) => item.id === track.sequence.id);
	if (!sequence) {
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
		getParentFrame: limits.parentFrame,
		getSourceDuration: limits.sourceDuration,
		initialDuration: limits.initialDuration,
		playbackRate: limits.playbackRate,
		minimumFrom: Math.min(limits.minimumFrom, sequence.from),
		maximumFrom: Math.max(limits.maximumFrom, sequence.from),
		minimumDuration: Math.min(limits.minimumDuration, limits.initialDuration),
		maximumDuration: Math.max(limits.maximumDuration, limits.initialDuration),
		minimumTrimBefore: limits.minimumTrimBefore,
		maximumTrimBefore: limits.maximumTrimBefore,
		minimumTrimAfter: limits.minimumTrimAfter,
		maximumTrimAfter: limits.maximumTrimAfter,
	};
};
