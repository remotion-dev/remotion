import {EditorInternals} from '@remotion/sdk';
import type {CanUpdateSequencePropStatusKeyframed} from 'remotion';
import {
	getCallbackTiming,
	type VolumeKeyframeRanges,
} from './volume-callback-keyframes';

export type {KeyframeSourceFrame} from '@remotion/sdk';
export const {
	getKeyframeDisplayOffset,
	getKeyframeLocalFrame,
	getKeyframePlaybackRate,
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

export const getTimelineKeyframes: typeof EditorInternals.getTimelineKeyframes =
	(status, offset, rate) => {
		const timing = status?.status === 'keyframed' && getCallbackTiming(status);
		if (!timing)
			return EditorInternals.getTimelineKeyframes(status, offset, rate);
		return timing().flatMap((segment, clockSegment) =>
			status.keyframes.flatMap((point, sourceIndex) => {
				const projectedFrame =
					segment.rate === 0
						? point.frame === segment.source
							? segment.from
							: NaN
						: segment.from + (point.frame - segment.source) / segment.rate;
				const epsilon = Math.min(
					Number.EPSILON *
						Math.max(1, Math.abs(segment.from), Math.abs(projectedFrame)) *
						4,
					(segment.end - segment.from) / 2,
				);
				const frame =
					Math.abs(projectedFrame - segment.from) <= epsilon
						? segment.from
						: projectedFrame;
				return frame >= segment.from && frame + epsilon < segment.end
					? [{frame, value: point.value, clockSegment, sourceIndex}]
					: [];
			}),
		);
	};

export const getEasingSegmentIndex = (
	left: {frame: number},
	right: {frame: number},
	index: number,
): number | null => {
	if (!('sourceIndex' in left) || typeof left.sourceIndex !== 'number')
		return index;
	return 'clockSegment' in left &&
		'clockSegment' in right &&
		left.clockSegment === right.clockSegment &&
		'sourceIndex' in right &&
		right.sourceIndex === left.sourceIndex + 1
		? left.sourceIndex
		: null;
};

export const getKeyframeSegments: typeof EditorInternals.getKeyframeSegments = (
	points,
) =>
	EditorInternals.getKeyframeSegments(points).flatMap((segment) => {
		const index = segment.segmentIndex;
		const segmentIndex = getEasingSegmentIndex(
			points[index],
			points[index + 1],
			index,
		);
		return segmentIndex === null ? [] : [{...segment, segmentIndex}];
	});
