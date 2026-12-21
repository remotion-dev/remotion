import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {
	getKeyframeDisplayOffset,
	getKeyframePlaybackRate,
} from './keyframe-frames';
import {hasKeyframeAtSourceFrame} from './keyframe-navigation';
import {getKeyframeRanges} from './keyframe-ranges';
import type {EditorKeyframeChange, EditorKeyframeOperation} from './keyframes';
import {getEditorKeyframeSourceFrame, withTrackTiming} from './keyframes';
import type {TimelineKeyframeProp} from './timeline-keyframe-drag';

const getValueAtPlayhead = (
	{track, effectIndex, propStatus: sourceStatus}: TimelineKeyframeProp,
	playheadFrame: number,
): unknown | null => {
	const propStatus = withTrackTiming(track, sourceStatus);
	if (propStatus?.status !== 'keyframed') {
		return null;
	}

	const {keyframePlaybackRate} = track;
	// A prop of the element is read at the keyframe next to the playhead if
	// only rounding separates them, a parameter of an effect is not.
	const frame =
		effectIndex === null || getKeyframeRanges(propStatus)
			? getEditorKeyframeSourceFrame({track, propStatus, frame: playheadFrame})
			: (playheadFrame -
					getKeyframeDisplayOffset({
						propStatus,
						keyframeDisplayOffset: track.keyframeDisplayOffset,
						keyframePlaybackRate,
					})) *
				getKeyframePlaybackRate(propStatus, keyframePlaybackRate);
	if (!Number.isFinite(frame)) {
		return null;
	}

	const value =
		Internals.interpolateKeyframedStatus({
			forceSpringAllowTail: null,
			frame,
			status: propStatus,
		}) ?? null;
	if (
		propStatus.interpolationFunction !== 'interpolateColors' ||
		typeof value !== 'string'
	) {
		return value;
	}

	// interpolateColors() returns rgba(). On a keyframe, or clamped to the
	// first or the last one, the color is kept as the code writes it.
	const keyframes = [...propStatus.keyframes].sort((a, b) => a.frame - b.frame);
	const writtenKeyframe =
		frame <= keyframes[0].frame
			? keyframes[0]
			: frame >= keyframes[keyframes.length - 1].frame
				? keyframes[keyframes.length - 1]
				: keyframes.find((keyframe) => keyframe.frame === frame);
	if (writtenKeyframe) {
		return writtenKeyframe.value;
	}

	return keyframes.every(
		(keyframe) =>
			typeof keyframe.value === 'string' &&
			/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(keyframe.value),
	)
		? `#${(NoReactInternals.processColor(value) & 0xffffff)
				.toString(16)
				.padStart(6, '0')}`
		: value;
};

/**
 * Describes the changes that delete keyframes of the timeline, usually the
 * selected ones. A prop that loses all of its keyframes keeps the value that it
 * has at the playhead.
 */
export const getTimelineKeyframeDeletions = ({
	keyframes,
	getKeyframeProp,
	playheadFrame,
}: {
	readonly keyframes: readonly {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly frame: number;
	}[];
	/** A keyframe is left out if this returns `null`. */
	readonly getKeyframeProp: (keyframe: {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly frame: number;
	}) => TimelineKeyframeProp | null;
	readonly playheadFrame: number;
}): EditorKeyframeChange<
	Extract<EditorKeyframeOperation, {type: 'remove'}>
>[] => {
	const changes = new Map<
		string,
		EditorKeyframeChange<Extract<EditorKeyframeOperation, {type: 'remove'}>>
	>();
	for (const keyframe of keyframes) {
		const prop = getKeyframeProp(keyframe);
		if (prop === null) {
			continue;
		}

		const {nodePathInfo, effectIndex, key, schema} = prop;
		const frame = getEditorKeyframeSourceFrame({
			...prop,
			frame: keyframe.frame,
		});
		const changeKey = JSON.stringify([
			Internals.makeSequencePropsSubscriptionKey(
				nodePathInfo.sequenceSubscriptionKey,
			),
			effectIndex,
			key,
			frame,
		]);
		if (!Number.isFinite(frame) || changes.has(changeKey)) {
			continue;
		}

		// The code can change after a keyframe was selected.
		if (
			prop.propStatus?.status === 'keyframed' &&
			!hasKeyframeAtSourceFrame(prop.propStatus.keyframes, frame)
		) {
			continue;
		}

		changes.set(changeKey, {
			nodePathInfo,
			effectIndex,
			key,
			schema,
			operation: {
				type: 'remove',
				frame,
				valueWhenLastKeyframeDeleted: getValueAtPlayhead(prop, playheadFrame),
			},
		});
	}

	return [...changes.values()];
};
