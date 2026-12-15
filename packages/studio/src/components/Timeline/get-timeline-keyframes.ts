import {EditorInternals} from '@remotion/sdk';
import type {
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
} from 'remotion';
import {
	getCallbackTiming,
	type CallbackKeyframeRanges,
} from './callback-keyframes';

export type {KeyframeSourceFrame} from '@remotion/sdk';
export const {
	getEasingSegmentIndex,
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
	getKeyframeSegments,
	resolveKeyframeSourceFrame,
}: typeof EditorInternals = EditorInternals;

export const getCallbackKeyframeAtDisplayFrame = (
	displayFrame: number,
	ranges: ReturnType<CallbackKeyframeRanges>,
	propStatus:
		| CanUpdateSequencePropStatusKeyframed
		| CanUpdateSequencePropStatusStatic,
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
		propStatus.status === 'static'
			? source
			: (propStatus.keyframes.find(
					(point) => Math.abs(point.frame - source) <= tolerance,
				)?.frame ?? source);
	return {frame, segment};
};

export const getKeyframeSourceFrame: typeof EditorInternals.getKeyframeSourceFrame =
	(options) => {
		const {propStatus, displayFrame} = options;
		const timing = propStatus && getCallbackTiming(propStatus);
		if (!timing || propStatus.status === 'computed')
			return EditorInternals.getKeyframeSourceFrame(options);
		return (
			getCallbackKeyframeAtDisplayFrame(displayFrame, timing(), propStatus)
				?.frame ?? NaN
		);
	};
