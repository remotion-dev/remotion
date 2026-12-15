import type {TSequence} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';

type FrameRange = {from: number; end: number; source: number; rate: number};
export type CallbackKeyframeRanges = () => readonly FrameRange[];

export const getTrackCallbackKeyframeRanges = (
	sequence: TSequence,
): CallbackKeyframeRanges | null =>
	'callbackKeyframeRanges' in sequence
		? (sequence.callbackKeyframeRanges as CallbackKeyframeRanges)
		: null;

// A parent may visit the same child more than once or change speed while
// the child is visible. Keep each affine portion of the clock, and preserve
// the first visible local frame across speed changes within an occurrence.
type Window = FrameRange & {
	first: number;
	iteration: number;
	loopDuration: number;
};

const appendRange = (
	ranges: FrameRange[],
	{from, end, source, rate}: FrameRange,
) => {
	const last = ranges.at(-1);
	if (
		last &&
		last.end === from &&
		last.rate === rate &&
		Math.abs(last.source + (from - last.from) * rate - source) < 1e-9
	) {
		last.end = end;
	} else {
		ranges.push({from, end, source, rate});
	}
};

export const getTimelineRanges = (
	leaf: TSequence,
	sequencesById: ReadonlyMap<string, TSequence>,
	waveformOrigin: number | null,
) => {
	const ancestors = [leaf];
	let parentId = leaf.parent;
	while (parentId !== null) {
		const parent = sequencesById.get(parentId);
		if (!parent) break;
		ancestors.push(parent);
		parentId = parent.parent;
	}

	ancestors.reverse();
	const media = leaf.type === 'audio' || leaf.type === 'video' ? leaf : null;
	const callbacks: FrameRange[] = [];
	const waveform: FrameRange[] = [];
	let windows: Window[] = [
		{
			from: 0,
			end: Infinity,
			rate: 1,
			source: 0,
			first: 0,
			iteration: 0,
			loopDuration: 0,
		},
	];
	for (const sequence of ancestors) {
		const isLeaf = sequence.id === leaf.id;
		const loop = sequence.loopDisplay;
		const curve = sequence.playbackRateCurve;
		const behavior =
			isLeaf && media
				? media.loopVolumeCurveBehavior
				: (curve?.behavior ?? 'repeat');
		const rate =
			curve?.rate ??
			(isLeaf && media ? media.playbackRate : sequence.sequencePlaybackRate);
		const start = sequence.from + (loop?.startOffset ?? 0);
		const duration = loop
			? loop.durationInFrames * loop.numberOfTimes
			: sequence.duration;
		const period = loop?.durationInFrames ?? Infinity;
		const sourceLength = NoReactInternals.getPlaybackPosition(rate, period);
		const trim = sequence.trimBefore ?? 0;
		const next: Window[] = [];
		for (const parent of windows) {
			const origin = parent.from + (start - parent.source) / parent.rate;
			const from = Math.max(parent.from, origin);
			const end = Math.min(parent.end, origin + duration / parent.rate);
			if (end <= from) continue;
			const offset = Math.max(
				0,
				parent.source + (from - parent.from) * parent.rate - start,
			);
			const first = Math.max(0, parent.first - start);
			const startsAt =
				isLeaf && media
					? -first +
						(behavior === 'extend' ? parent.iteration * parent.loopDuration : 0)
					: 0;
			if (isLeaf && media && media.frozenMediaFrame !== null) {
				const frozen =
					media.getCurrentFrame?.() ??
					(media.frozenMediaFrame - (media.mediaFrameAtSequenceZero ?? 0)) /
						media.playbackRate;
				const {callbackFrame} = NoReactInternals.getPlaybackState({
					playbackRate: rate,
					frame: frozen,
					startsAt,
					loopDuration: loop ? sourceLength : null,
					behavior,
				});
				callbacks.push({from, end, source: callbackFrame, rate: 0});
				continue;
			}

			const segments = NoReactInternals.getPlaybackSegments({
				parent: {from, end, source: offset, rate: parent.rate},
				playbackRate: rate,
				startsAt,
				behavior,
				loopDuration: loop ? sourceLength : null,
				clock: isLeaf
					? waveformOrigin === null
						? 'callback'
						: 'media'
					: 'sequence',
			});
			for (const part of segments) {
				if (isLeaf) {
					appendRange(callbacks, {
						from: part.from,
						end: part.end,
						source: part.callbackFrame,
						rate: parent.rate,
					});
					if (waveformOrigin !== null) {
						appendRange(waveform, {
							from: part.from - waveformOrigin,
							end: part.end - waveformOrigin,
							source: part.position,
							rate: part.rate,
						});
					}

					continue;
				}

				const firstPosition = NoReactInternals.getPlaybackPosition(
					rate,
					Math.min(first, period),
				);
				next.push({
					from: part.from,
					end: part.end,
					rate: part.rate,
					source: trim + part.sourceFrame,
					first: trim + (part.iteration === 0 ? firstPosition : 0),
					iteration: loop ? part.iteration : parent.iteration,
					loopDuration: loop
						? sourceLength
						: NoReactInternals.getPlaybackPosition(rate, parent.loopDuration),
				});
			}
		}

		windows = next;
	}

	return {callbacks, waveform};
};
