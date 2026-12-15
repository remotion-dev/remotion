import type {TSequence} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import type {TimelineRanges} from './keyframe-ranges';

// The JSX `from` and split positions are expressed on the parent's clock.
// The child's own playback rate only affects the content after that cut.
export const getTimelineParentFrame = ({
	track,
	frame,
}: {
	track: Pick<
		EditorLayer,
		'sequence' | 'keyframeDisplayOffset' | 'keyframePlaybackRate'
	>;
	frame: number;
}): number =>
	track.sequence.timelineClock?.parent?.toLocal(frame) ??
	(frame - track.keyframeDisplayOffset) * track.keyframePlaybackRate;

type FrameMapping = NonNullable<
	ReturnType<typeof NoReactInternals.createFrameMapping>
>;

// The inverse selects the first occurrence, which anchors the bar. The
// forward direction must wrap the parent's clock before visiting children.
export const createTimelineMapping = ({
	sequence,
	parent,
	parentOrigin,
	parentRate,
}: {
	sequence: TSequence;
	parent: FrameMapping | null;
	parentOrigin: number;
	parentRate: number;
}): FrameMapping | null => {
	const media = sequence.type === 'audio' || sequence.type === 'video';
	const rate = media
		? sequence.sequencePlaybackRate
		: (sequence.playbackRateCurve?.rate ?? sequence.sequencePlaybackRate);
	const trim = sequence.trimBefore ?? 0;
	return NoReactInternals.createFrameMapping({
		parent,
		parentOrigin,
		parentRate,
		from: sequence.from,
		trimBefore: trim,
		playbackRate: rate,
		maxFrames: sequence.duration,
		loop:
			!media && sequence.loopDisplay
				? {
						duration: NoReactInternals.getPlaybackPosition(
							rate,
							sequence.loopDisplay.durationInFrames,
						),
						behavior: sequence.playbackRateCurve?.behavior ?? 'repeat',
					}
				: null,
	});
};

export type TimelineClock = {
	readonly parent: FrameMapping | null;
	readonly local: FrameMapping | null;
	/** Relative display frames in, absolute source frames out. */
	readonly sourceAt: (displayFrame: number) => number;
	/** Unwrapped distance from the start of the trimmed source. */
	readonly distanceAt: (displayFrame: number) => number;
	/** Visible intervals in composition frames, split at each source reset. */
	readonly loopPasses: () => readonly {from: number; end: number}[];
	/** Source intervals relative to the layer, split at enclosing loop resets. */
	readonly waveformRanges: (() => TimelineRanges['waveform']) | null;
	readonly sourceStart: number;
	readonly sourceDuration: number | null;
	readonly displayDuration: (sourceDuration: number) => number;
};

export const createTimelineClock = ({
	sequence,
	getRanges,
	hasLoopingParent,
	parent,
	local,
	visibleStart,
	sequenceFrameOffset,
	sequencePlaybackRate,
}: {
	sequence: TSequence;
	getRanges: () => TimelineRanges;
	hasLoopingParent: boolean;
	parent: FrameMapping | null;
	local: FrameMapping | null;
	visibleStart: number;
	sequenceFrameOffset: number;
	sequencePlaybackRate: number;
}): TimelineClock | null => {
	const curve = sequence.playbackRateCurve;
	if (!local && !curve) return null;
	const media =
		sequence.type === 'audio' || sequence.type === 'video' ? sequence : null;
	const rate =
		curve?.rate ?? media?.playbackRate ?? sequence.sequencePlaybackRate;
	const behavior =
		media?.loopVolumeCurveBehavior ?? curve?.behavior ?? 'repeat';
	const sourceDuration = sequence.loopDisplay
		? NoReactInternals.getPlaybackPosition(
				rate,
				sequence.loopDisplay.durationInFrames,
			)
		: null;
	const sourceStart = media
		? (media.mediaFrameAtSequenceZero ?? media.startMediaFrom)
		: (sequence.trimBefore ?? 0);
	const startsAt = media ? -sequenceFrameOffset : 0;
	const inputAt = (relative: number) => {
		if (media) {
			return local
				? local.toLocal(visibleStart + relative)
				: sequenceFrameOffset + relative * sequencePlaybackRate;
		}

		return parent
			? parent.toLocal(visibleStart + relative) - sequence.from
			: NoReactInternals.getPlaybackDuration(
					rate,
					sequenceFrameOffset - sourceStart,
					sequence.duration,
				) +
					(relative * sequencePlaybackRate) / sequence.sequencePlaybackRate;
	};

	const at = (displayFrame: number) => {
		const frame = inputAt(displayFrame);
		let offset = startsAt;
		// The enclosing loop resets the source but an extended ramp continues
		// on the same callback clock as its keyframes.
		if (hasLoopingParent && media && behavior === 'extend') {
			const ranges = getRanges().callbacks;
			const absolute = visibleStart + displayFrame;
			let left = 0;
			let right = ranges.length;
			while (left < right) {
				const middle = Math.floor((left + right) / 2);
				if (ranges[middle].end <= absolute) left = middle + 1;
				else right = middle;
			}

			const range = ranges[left];
			if (range && absolute >= range.from) {
				offset = range.source + (absolute - range.from) * range.rate - frame;
			}
		}

		return NoReactInternals.getPlaybackState({
			playbackRate: rate,
			frame,
			loopDuration: sourceDuration,
			startsAt: offset,
			behavior,
		});
	};

	return {
		parent,
		local,
		sourceStart,
		sourceDuration,
		loopPasses: () => getRanges().loopPasses,
		waveformRanges: hasLoopingParent ? () => getRanges().waveform : null,
		sourceAt: (frame) => sourceStart + at(frame).sourceFrame,
		distanceAt: (frame) => at(frame).position,
		displayDuration: (distance) => {
			const start = NoReactInternals.getPlaybackPosition(rate, startsAt);
			const end =
				NoReactInternals.getPlaybackDuration(
					rate,
					distance + start,
					Math.max(0, sequence.duration + startsAt),
				) - startsAt;
			if (media)
				return local
					? local.toComposition(end) - visibleStart
					: (end - sequenceFrameOffset) / sequencePlaybackRate;
			return parent
				? parent.toComposition(sequence.from + end) - visibleStart
				: ((end - inputAt(0)) * sequence.sequencePlaybackRate) /
						sequencePlaybackRate;
		},
	};
};
