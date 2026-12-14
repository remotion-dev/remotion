import {EditorInternals} from '@remotion/sdk';
import type {CanUpdateSequencePropStatusKeyframed} from 'remotion';
import {
	getCallbackTiming,
	type VolumeKeyframeRanges,
} from './volume-callback-keyframes';

export type {KeyframeSourceFrame} from '@remotion/sdk';
export const {
	getEasingSegmentIndex,
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
	getKeyframeSegments,
	resolveKeyframeSourceFrame,
}: typeof EditorInternals = EditorInternals;

export const getVolumeKeyframeAtDisplayFrame = (
	displayFrame: number,
	ranges: ReturnType<VolumeKeyframeRanges>,
	propStatus: CanUpdateSequencePropStatusKeyframed,
) => {
	const displayTolerance =
		Number.EPSILON * Math.max(1, Math.abs(displayFrame)) * 4;
	const segment = ranges.find(({from, end}) => {
		const epsilon = Math.min(displayTolerance, (end - from) / 2);
		return from <= displayFrame + epsilon && displayFrame + epsilon < end;
	});
	if (!segment) return null;
	const source = segment.source + (displayFrame - segment.from) * segment.rate;
	const tolerance =
		Number.EPSILON *
		Math.max(
			1,
			Math.abs(displayFrame),
			Math.abs(segment.from),
			Math.abs(source),
		) *
		Math.max(1, segment.rate) *
		8;
	const frame =
		propStatus.keyframes.find(
			(point) => Math.abs(point.frame - source) <= tolerance,
		)?.frame ?? source;
	return {frame, segment};
};

export const getKeyframeSourceFrame: typeof EditorInternals.getKeyframeSourceFrame =
	(options) => {
		const {propStatus, displayFrame} = options;
		const timing =
			propStatus?.status === 'keyframed' && getCallbackTiming(propStatus);
		if (!timing) return EditorInternals.getKeyframeSourceFrame(options);
		return (
			getVolumeKeyframeAtDisplayFrame(displayFrame, timing(), propStatus)
				?.frame ?? NaN
		);
	};
