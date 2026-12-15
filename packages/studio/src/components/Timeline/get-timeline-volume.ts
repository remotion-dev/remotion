import type {CanUpdateSequencePropStatusKeyframed} from 'remotion';
import {Internals} from 'remotion';
import type {CallbackKeyframeRanges} from './callback-keyframes';
import {
	getKeyframeDisplayOffset,
	getKeyframePlaybackRate,
} from './get-timeline-keyframes';

export type TimelineVolume =
	| {readonly type: 'constant'; readonly value: number}
	| {readonly type: 'sampled'; readonly samples: readonly number[]}
	| {
			readonly type: 'linear';
			readonly points: readonly {
				readonly frame: number;
				readonly value: number;
			}[];
	  };

export const getTimelineVolume = ({
	volume,
	callbackKeyframeRanges,
	displayDurationInFrames,
	firstDisplayFrame,
	keyframeDisplayOffset,
	keyframePlaybackRate,
}: {
	readonly volume: CanUpdateSequencePropStatusKeyframed | number | null;
	readonly callbackKeyframeRanges: CallbackKeyframeRanges | null;
	readonly displayDurationInFrames: number;
	readonly firstDisplayFrame: number;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
}): TimelineVolume => {
	if (volume === null || typeof volume === 'number') {
		return {
			type: 'constant',
			value:
				volume === null || !Number.isFinite(volume) ? 1 : Math.max(0, volume),
		};
	}

	if (
		!Number.isFinite(displayDurationInFrames) ||
		displayDurationInFrames <= 0
	) {
		return {type: 'sampled', samples: []};
	}

	const ranges =
		volume.keyframeSyntax === 'frame-callback' && callbackKeyframeRanges
			? callbackKeyframeRanges()
			: null;
	const continuous =
		ranges?.length === 1 &&
		ranges[0].rate > 0 &&
		ranges[0].from <= firstDisplayFrame &&
		ranges[0].end >= firstDisplayFrame + displayDurationInFrames
			? ranges[0]
			: null;
	const resolvedDisplayOffset = continuous
		? continuous.from - continuous.source / continuous.rate
		: getKeyframeDisplayOffset({
				propStatus: volume,
				keyframeDisplayOffset,
				keyframePlaybackRate,
			});
	const resolvedPlaybackRate = continuous
		? continuous.rate
		: getKeyframePlaybackRate(volume, keyframePlaybackRate);
	const evaluateVolume = Internals.prepareNumericKeyframedStatus({
		forceSpringAllowTail: null,
		status: volume,
	});
	if (evaluateVolume === null) {
		return {type: 'constant', value: 1};
	}

	if (
		(ranges === null || continuous !== null) &&
		volume.easing.every((easing) => easing.type === 'linear') &&
		volume.posterize === undefined &&
		(volume.output === undefined || volume.output === 'linear') &&
		volume.clamping.left !== 'identity' &&
		volume.clamping.right !== 'identity' &&
		volume.clamping.left !== 'wrap' &&
		volume.clamping.right !== 'wrap' &&
		Number.isFinite(resolvedPlaybackRate) &&
		resolvedPlaybackRate > 0
	) {
		// Include the clip boundaries for clamping/extrapolation, and keep exact
		// keyframe positions even when playback rate puts them between frames.
		const frames = [
			0,
			...volume.keyframes
				.map(
					(keyframe) =>
						keyframe.frame / resolvedPlaybackRate +
						resolvedDisplayOffset -
						firstDisplayFrame,
				)
				.filter((frame) => frame > 0 && frame < displayDurationInFrames),
			displayDurationInFrames,
		].sort((a, b) => a - b);
		const points: {frame: number; value: number}[] = [];
		let previousValue = 0;
		for (const frame of frames) {
			const value = evaluateVolume(
				(firstDisplayFrame + frame - resolvedDisplayOffset) *
					resolvedPlaybackRate,
			);
			if (value === null || !Number.isFinite(value)) {
				return {type: 'constant', value: 1};
			}

			const previousPoint = points.at(-1);
			if (previousPoint && previousValue * value < 0) {
				// Clamping negative volumes adds a corner where the line crosses zero.
				points.push({
					frame:
						previousPoint.frame +
						((frame - previousPoint.frame) * -previousValue) /
							(value - previousValue),
					value: 0,
				});
			}

			points.push({frame, value: Math.max(0, value)});
			previousValue = value;
		}

		return {type: 'linear', points};
	}

	const curve: number[] = [];
	let rangeIndex = 0;
	for (let index = 0; index < Math.ceil(displayDurationInFrames); index++) {
		const frame = firstDisplayFrame + index;
		let sourceFrame = (frame - resolvedDisplayOffset) * resolvedPlaybackRate;
		if (ranges !== null) {
			while (rangeIndex < ranges.length && frame >= ranges[rangeIndex].end)
				rangeIndex++;
			const range = ranges[rangeIndex];
			if (!range || frame < range.from) {
				curve.push(0);
				continue;
			}

			sourceFrame = range.source + (frame - range.from) * range.rate;
		}

		const value = evaluateVolume(sourceFrame);
		if (value === null || !Number.isFinite(value)) {
			return {type: 'constant', value: 1};
		}

		curve.push(Math.max(0, value));
	}

	return {type: 'sampled', samples: curve};
};
