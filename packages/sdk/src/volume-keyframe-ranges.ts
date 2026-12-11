import type {TSequence} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {TimelineTrackData} from './get-timeline-sequence-sort-key';

type FrameRange = {from: number; end: number; source: number; rate: number};
export type VolumeKeyframeRanges = () => readonly FrameRange[];

export const getTrackVolumeKeyframeRanges = (
	sequence: TSequence,
): VolumeKeyframeRanges | null =>
	'volumeKeyframeRanges' in sequence
		? (sequence.volumeKeyframeRanges as VolumeKeyframeRanges)
		: null;

export const getVolumeKeyframeRanges = (
	track: TimelineTrackData,
	ancestors: readonly TSequence[],
): FrameRange[] => {
	const media = track.sequence;
	if (media.type !== 'audio' && media.type !== 'video') return [];
	const repeat = media.loopVolumeCurveBehavior === 'repeat';
	const registeredMedia = ancestors[ancestors.length - 1];
	const mediaPeriod = registeredMedia.loopDisplay?.durationInFrames;
	// For ordinary clips the timeline already resolved clipping, trims and all ancestor rates.
	let windows = [
		{
			from: media.from,
			end: media.from + media.duration,
			rate: media.sequencePlaybackRate,
			local: track.sequenceFrameOffset,
			extension: 0,
		},
	];
	if (ancestors.slice(0, -1).some((s) => s.loopDisplay)) {
		// A registered child describes one mounted iteration. Place that same child
		// inside each visible parent iteration, preserving gaps between occurrences.
		windows = [{from: 0, end: Infinity, rate: 1, local: 0, extension: 0}];
		let loopTimelineRate = 1;
		for (const sequence of ancestors) {
			const parentLoop =
				sequence.type === 'sequence' ? sequence.loopDisplay : undefined;
			const isLoop =
				parentLoop &&
				sequence.documentationLink === 'https://www.remotion.dev/docs/loop';
			if (isLoop) loopTimelineRate = windows[0]?.rate ?? 1;
			const start = sequence.from + (parentLoop?.startOffset ?? 0);
			const duration = parentLoop
				? parentLoop.durationInFrames * parentLoop.numberOfTimes
				: sequence.duration;
			windows = windows.flatMap((parent) => {
				const from = Math.max(
					parent.from,
					parent.from + (start - parent.local) / parent.rate,
				);
				const end = Math.min(
					parent.end,
					parent.from + (start + duration - parent.local) / parent.rate,
				);
				if (end <= from) return [];
				const rate = parent.rate * sequence.sequencePlaybackRate;
				const offset =
					(from - parent.from) * parent.rate + parent.local - start;
				const trim = sequence.trimBefore ?? 0;
				if (!parentLoop)
					return [
						{
							from,
							end,
							rate,
							local: offset * sequence.sequencePlaybackRate + trim,
							extension: parent.extension * sequence.sequencePlaybackRate,
						},
					];
				return NoReactInternals.getLoopDisplaySegments({
					displayDurationInFrames: end - from,
					displayOffsetInFrames: offset / parent.rate,
					loopDurationInFrames: parentLoop.durationInFrames / parent.rate,
				}).map((segment) => {
					const first =
						from + segment.absoluteOffsetInFrames - offset / parent.rate;
					return {
						from: first,
						end: first + segment.durationInFrames,
						rate,
						local: segment.loopOffsetInFrames * rate + trim,
						extension:
							(segment.loopIndex *
								parentLoop.durationInFrames *
								sequence.sequencePlaybackRate *
								rate) /
							loopTimelineRate,
					};
				});
			});
		}
	}

	const ranges: FrameRange[] = [];
	for (const window of windows) {
		const {from, end, local, rate, extension} = window;
		if (end <= from) continue;
		if (media.frozenMediaFrame !== null) {
			// getCurrentFrame also retains the unwrapped local frame when a frozen clip loops.
			const frozen =
				media.getCurrentFrame?.() ??
				(media.frozenMediaFrame - (media.mediaFrameAtSequenceZero ?? 0)) /
					media.playbackRate;
			const value =
				frozen + (media.mediaFrameAtSequenceZero ?? 0) - media.startMediaFrom;
			const source =
				repeat && mediaPeriod
					? Math.max(0, Math.min(value, frozen % mediaPeriod))
					: value + (repeat ? 0 : extension);
			ranges.push({from, end, source, rate: 0});
		} else if (repeat && mediaPeriod && Number.isFinite(mediaPeriod)) {
			for (const segment of NoReactInternals.getLoopDisplaySegments({
				displayDurationInFrames: end - from,
				displayOffsetInFrames: local / rate,
				loopDurationInFrames: mediaPeriod / rate,
			})) {
				const first = from + segment.absoluteOffsetInFrames - local / rate;
				ranges.push({
					from: first,
					end: first + segment.durationInFrames,
					rate,
					source: Math.max(
						0,
						Math.min((first - from) * rate, segment.loopOffsetInFrames * rate),
					),
				});
			}
		} else {
			const source = repeat ? 0 : extension;
			const last = ranges.at(-1);
			if (
				last &&
				last.end === from &&
				last.rate === rate &&
				Math.abs(last.source + (from - last.from) * rate - source) < 1e-9
			)
				last.end = end;
			else ranges.push({from, end, source, rate});
		}
	}

	return ranges;
};
