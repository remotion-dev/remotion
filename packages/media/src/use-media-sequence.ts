import {useContext, useMemo, useState} from 'react';
import {
	Internals,
	type LoopVolumeCurveBehavior,
	type PlaybackRate,
	useVideoConfig,
	useRemotionEnvironment,
} from 'remotion';
import {getRenderThroughFrame, usePitchedAudioRange} from './media-timing';
import {getLoopDisplay} from './show-in-timeline';
import {
	getMediaTrimAfter,
	getVideoSequenceDuration,
} from './video/get-video-sequence-duration';

// Both media components use a plain Sequence for mounting. Its length is in
// the parent's clock, while the trim and authored length are source frames.
export const useMediaSequence = ({
	type,
	src,
	from,
	durationInFrames,
	playbackRate,
	hasPitch,
	trimBefore,
	trimAfter,
	loop,
	behavior,
	muted,
	name,
}: {
	type: 'audio' | 'video';
	src: string;
	from: number;
	durationInFrames: number | undefined;
	playbackRate: PlaybackRate;
	hasPitch: boolean;
	trimBefore: number | undefined;
	trimAfter: number | undefined;
	loop: boolean;
	behavior: LoopVolumeCurveBehavior;
	muted: boolean;
	name: string | undefined;
}) => {
	const mediaStartsAt = Internals.useMediaStartsAt();
	const extension = Internals.useLoopCallbackOffset(behavior);
	const videoConfig = useVideoConfig();
	const parent = useContext(Internals.SequenceContext);
	const {isRendering} = useRemotionEnvironment();
	const renderRamp =
		isRendering &&
		(typeof playbackRate === 'function' || Boolean(parent?.frameMapping));
	// Studio and preview also need the rest of the bar for editing and scheduling.
	const absoluteFrame =
		Internals.Timeline.useTimelinePositionWithOptionalSubscription(renderRamp);
	const pitchedAudioRange = usePitchedAudioRange();
	const through = renderRamp
		? getRenderThroughFrame(
				absoluteFrame,
				hasPitch && !muted ? pitchedAudioRange : null,
			)
		: Infinity;
	const parentEnd =
		parent?.getLocalFrameEnd(through) ??
		Math.min(videoConfig.durationInFrames, through);
	const available = Math.max(0, parentEnd - from);
	const effectiveTrimAfter = getMediaTrimAfter({
		durationInFrames,
		trimAfter,
		trimBefore,
	});
	const duration = getVideoSequenceDuration({
		maxFrames: available,
		startsAt: Math.min(0, mediaStartsAt + from) + extension,
		durationInFrames,
		loop,
		playbackRate,
		trimAfter: effectiveTrimAfter,
		trimBefore,
	});
	const sequenceDurationInFrames = Math.min(duration ?? Infinity, available);
	const [mediaDurationInSeconds, setMediaDurationInSeconds] = useState<
		number | null
	>(null);

	const data = Internals.useBasicMediaInTimeline({
		src,
		playbackRate,
		trimBefore,
		trimAfter: effectiveTrimAfter,
		sequenceDurationInFrames,
		mediaStartsAt,
		displayName: name ?? (type === 'video' ? '<Video>' : '<Audio>'),
		loop,
		muted,
	});
	const loopDisplay = useMemo(
		() =>
			getLoopDisplay({
				loop,
				mediaDurationInSeconds,
				playbackRate,
				trimAfter: effectiveTrimAfter,
				trimBefore,
				sequenceDurationInFrames,
				compFps: videoConfig.fps,
			}),
		[
			loop,
			mediaDurationInSeconds,
			playbackRate,
			effectiveTrimAfter,
			trimBefore,
			sequenceDurationInFrames,
			videoConfig.fps,
		],
	);
	const isMedia = useMemo(
		() => ({
			type,
			data,
			loopVolumeCurveBehavior: behavior,
		}),
		[type, data, behavior],
	);

	return {
		isMedia,
		setMediaDurationInSeconds,
		effectiveTrimAfter,
		loopDisplay,
		sequenceDurationInFrames,
		duration: type === 'video' || renderRamp ? duration : data.duration,
	};
};
