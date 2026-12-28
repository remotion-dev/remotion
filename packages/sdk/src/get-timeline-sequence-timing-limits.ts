import type {
	CanUpdateSequencePropStatus,
	PropStatuses,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {getKeyframeDurationLimits} from './get-keyframe-duration-limits';
import {getTimelineSequenceNaturalDuration} from './get-timeline-sequence-natural-duration';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {sortItemsByCommitOrder} from './sort-by-commit-order';
import {
	getTimelineTrimLimitReason,
	type TimelineTrimLimitReason,
} from './timeline-trim-limit-reason';

const isTransitionSeriesTransition = (sequence: TSequence | undefined) =>
	sequence?.controls?.componentIdentity ===
	'dev.remotion.transitions.TransitionSeries.Transition';
export const getTransitionSeriesDurationLimits = ({
	sequence,
	sequences,
}: {
	readonly sequence: TSequence;
	readonly sequences: readonly TSequence[];
}) => {
	if (
		!isTransitionSeriesTransition(sequence) &&
		sequence.controls?.componentIdentity !==
			'dev.remotion.transitions.TransitionSeries.Sequence'
	) {
		return {minimum: 1, maximum: Infinity};
	}

	const siblings = sortItemsByCommitOrder(
		sequences.filter(
			(candidate) =>
				candidate.parent === sequence.parent &&
				(candidate.controls?.componentIdentity ===
					'dev.remotion.transitions.TransitionSeries.Sequence' ||
					isTransitionSeriesTransition(candidate)),
		),
		(candidate) => candidate.timelineOrder,
	);
	const sequenceIndex = siblings.findIndex(
		(candidate) => candidate.id === sequence.id,
	);
	if (sequenceIndex === -1) {
		return {minimum: 1, maximum: Infinity};
	}

	const previous = siblings[sequenceIndex - 1];
	const next = siblings[sequenceIndex + 1];

	if (isTransitionSeriesTransition(sequence)) {
		let maximum = Infinity;
		for (const direction of [-1, 1]) {
			const clip = siblings[sequenceIndex + direction];
			if (!clip) continue;
			const other = siblings[sequenceIndex + 2 * direction];
			const reserved =
				isTransitionSeriesTransition(other) &&
				(sequence.controls?.runtimeValues.getSnapshot().motionBlur ||
					other.controls?.runtimeValues.getSnapshot().motionBlur)
					? (other.unclippedDuration ?? other.duration)
					: 0;
			maximum = Math.min(
				maximum,
				Math.floor((clip.unclippedDuration ?? clip.duration) - reserved),
			);
		}

		return {minimum: 1, maximum};
	}

	return {
		minimum: Math.max(
			1,
			isTransitionSeriesTransition(previous) ? previous.duration : 1,
			isTransitionSeriesTransition(next) ? next.duration : 1,
		),
		maximum: Infinity,
	};
};

const playbackRateComponentIdentities = new Set([
	'dev.remotion.gif.Gif',
	'dev.remotion.media.Audio',
	'dev.remotion.media.Video',
	'dev.remotion.remotion.AnimatedImage',
]);

export const getTrimPlaybackRate = ({
	sequence,
	runtimeValues,
}: {
	readonly sequence: TSequence;
	readonly runtimeValues: Readonly<Record<string, unknown>>;
}) => {
	const componentIdentity = sequence.controls?.componentIdentity;
	if (
		componentIdentity === null ||
		componentIdentity === undefined ||
		!playbackRateComponentIdentities.has(componentIdentity)
	) {
		return sequence.sequencePlaybackRate;
	}

	const runtimePlaybackRate = runtimeValues.playbackRate;
	return typeof runtimePlaybackRate === 'number' ? runtimePlaybackRate : 1;
};

export const getEffectiveSequenceTimingValues = ({
	sequence,
	propStatus,
}: {
	readonly sequence: TSequence;
	readonly propStatus: Record<string, CanUpdateSequencePropStatus> | null;
}) => {
	const {controls} = sequence;
	if (!controls) return {};
	// Saved Studio edits live in code overrides until JSX runtime values refresh.
	return Internals.computeEffectiveSchemaValuesDotNotation({
		schema: controls.schema,
		currentValue: controls.runtimeValues.getSnapshot(),
		overrideValues: {},
		propStatus: propStatus ?? undefined,
		frame: sequence.getCurrentFrame?.() ?? null,
	}).merged;
};

export const getTimelineSequenceTimingLimits = ({
	track,
	tracks,
	sequences,
	timelineDurationInFrames,
	movingSequenceIds,
	propStatuses,
	getMediaDurationInSeconds,
}: {
	readonly track: EditorLayer;
	readonly tracks: readonly EditorLayer[];
	readonly sequences: readonly TSequence[];
	readonly timelineDurationInFrames: number;
	readonly propStatuses: PropStatuses;
	readonly movingSequenceIds: ReadonlySet<string> | null;
	readonly getMediaDurationInSeconds: (src: string) => number | null;
}) => {
	const sequence = sequences.find((item) => item.id === track.sequence.id)!;
	const runtimeValues = getEffectiveSequenceTimingValues({
		sequence,
		propStatus: track.nodePathInfo
			? (Internals.getPropStatusesCtx(
					propStatuses,
					track.nodePathInfo.sequenceSubscriptionKey,
				) ?? null)
			: null,
	});
	const playbackRate = getTrimPlaybackRate({sequence, runtimeValues});
	const trimBefore =
		typeof runtimeValues.trimBefore === 'number'
			? runtimeValues.trimBefore
			: (sequence.trimBefore ?? 0);
	const parentEnd = Math.min(
		timelineDurationInFrames,
		track.parentVisibleEnd ?? Infinity,
	);
	const parent = track.sequence.timelineClock?.parent;
	const parentFrame = (frame: number) =>
		!Number.isFinite(frame)
			? frame
			: parent
				? parent.toLocal(frame)
				: sequence.from +
					(frame - track.cascadedStart) * track.keyframePlaybackRate;
	const rate = sequence.playbackRateCurve?.rate ?? playbackRate;
	const isMedia = sequence.type === 'audio' || sequence.type === 'video';
	const localRate = isMedia ? sequence.sequencePlaybackRate : rate;
	const parentLength = parentFrame(parentEnd) - sequence.from;
	const available = Number.isFinite(parentLength)
		? Math.max(0, parentLength, sequence.duration)
		: sequence.duration;
	// A clipped media callback starts at zero even though the source has
	// already advanced. Trimming a Sequence instead changes its source origin.
	const startsAt =
		isMedia && typeof rate === 'function' ? -track.sequenceFrameOffset : 0;
	const initialPosition = NoReactInternals.getPlaybackPosition(rate, startsAt);
	const sourceDuration = (frames: number) =>
		NoReactInternals.getPlaybackPosition(rate, frames + startsAt) -
		initialPosition;
	const outputDuration = (distance: number) =>
		NoReactInternals.getPlaybackDuration(
			rate,
			distance + initialPosition,
			Math.max(0, available + startsAt),
		) - startsAt;
	const keyframeLimits = getKeyframeDurationLimits({
		sequence,
		sequences,
		tracks,
		propStatuses,
	});
	const transitionLimits = getTransitionSeriesDurationLimits({
		sequence,
		sequences,
	});
	const keyframeMinimumDuration = Math.ceil(
		NoReactInternals.getPlaybackDuration(
			localRate,
			keyframeLimits.minimumEnd - trimBefore,
			available,
		),
	);
	const keyframeMaximumDuration = Math.floor(
		NoReactInternals.getPlaybackDuration(
			localRate,
			keyframeLimits.maximumEnd - trimBefore,
			available,
		),
	);
	const minimumDuration = isTransitionSeriesTransition(sequence)
		? 1
		: Math.max(
				parentFrame(track.sequence.from + 1) - sequence.from,
				transitionLimits.minimum,
				keyframeMinimumDuration,
			);
	let initialDuration =
		typeof runtimeValues.durationInFrames === 'number' &&
		Number.isFinite(runtimeValues.durationInFrames)
			? outputDuration(runtimeValues.durationInFrames)
			: sequence.autoDuration
				? parentFrame(track.sequence.from + track.sequence.duration) -
					sequence.from
				: sequence.duration;
	if (!Number.isFinite(initialDuration)) initialDuration = sequence.duration;
	let maximumEnd = parentEnd;
	let minimumNeighbourStart = -Infinity;
	let maximumNeighbourEnd = Infinity;
	// Only normal Track clips exclude their neighbours. Series manages overlaps itself.
	if (
		sequence.timelineTrack?.role === 'clip' &&
		tracks.some(
			(item) =>
				item.sequence.timelineTrack?.id === sequence.timelineTrack?.id &&
				item.sequence.timelineTrack?.role === 'track' &&
				item.sequence.controls?.componentIdentity ===
					'dev.remotion.remotion.Track',
		)
	) {
		for (const item of tracks) {
			const sibling = item.sequence;
			if (
				sibling.id === sequence.id ||
				movingSequenceIds?.has(sibling.id) ||
				sibling.timelineTrack?.role !== 'clip' ||
				sibling.timelineTrack.id !== sequence.timelineTrack.id ||
				(!sibling.showInTimeline && sibling.type === 'sequence') ||
				sibling.duration <= 0
			) {
				continue;
			}

			if (sibling.from < track.sequence.from) {
				minimumNeighbourStart = Math.max(
					minimumNeighbourStart,
					sibling.from + sibling.duration,
				);
			} else {
				maximumNeighbourEnd = Math.min(maximumNeighbourEnd, sibling.from);
				maximumEnd = Math.min(maximumEnd, maximumNeighbourEnd);
			}
		}
	}

	const naturalDuration = getTimelineSequenceNaturalDuration({
		sequence,
		sequences,
	});
	let sourceEnd =
		naturalDuration === null
			? Infinity
			: trimBefore + sourceDuration(naturalDuration);
	if (isMedia) {
		const mediaDurationInSeconds = getMediaDurationInSeconds(sequence.src);
		const fps = sequence.controls?.videoConfigValues?.fps;
		// Until metadata is available, keep source edits within the known range.
		sourceEnd =
			mediaDurationInSeconds !== null && fps
				? Math.ceil(mediaDurationInSeconds * fps)
				: Infinity;
	}

	const sourceMaximumTrimAfter = sourceEnd;
	if (typeof runtimeValues.trimAfter === 'number') {
		sourceEnd = Math.min(sourceEnd, runtimeValues.trimAfter);
	}

	const loops = Boolean(sequence.loopDisplay) || runtimeValues.loop === true;
	if (
		isMedia &&
		runtimeValues.durationInFrames === undefined &&
		!loops &&
		Number.isFinite(sourceEnd)
	) {
		initialDuration = Math.min(
			initialDuration,
			outputDuration(sourceEnd - trimBefore),
		);
	}

	const inferredDuration =
		sequence.autoDuration ||
		(isMedia && runtimeValues.durationInFrames === undefined);
	const spatialMaximumDuration = parentFrame(maximumEnd) - sequence.from;
	const reservedDuration =
		inferredDuration || loops ? minimumDuration : initialDuration;
	const maximumDuration = isTransitionSeriesTransition(sequence)
		? transitionLimits.maximum
		: Math.min(
				keyframeMaximumDuration,
				spatialMaximumDuration,
				loops
					? Infinity
					: isMedia
						? Math.max(initialDuration, outputDuration(sourceEnd - trimBefore))
						: outputDuration(sourceEnd - trimBefore),
			);
	// Preserve authored clipping: an already hidden edge may move farther outside
	// its parent, provided one frame remains visible. Neighbours still exclude it.
	const minimumFrom = Math.max(
		parentFrame(minimumNeighbourStart),
		parentFrame(track.parentVisibleStart) -
			(track.cascadedStart < track.parentVisibleStart
				? initialDuration - 1
				: 0),
	);
	const maximumFrom = Math.min(
		parentFrame(maximumNeighbourEnd) - initialDuration,
		parentFrame(parentEnd) -
			(sequence.from + initialDuration > parentFrame(parentEnd)
				? 1
				: initialDuration),
	);
	const localDuration = NoReactInternals.getPlaybackPosition(
		localRate,
		initialDuration,
	);
	// A parent may already clip an inferred media source. Preserve the current
	// trim in the allowed range instead of normalizing it when a drag begins.
	const minimumTrimBefore = Math.min(
		trimBefore,
		Math.max(
			keyframeLimits.minimumEnd - localDuration,
			isMedia && inferredDuration && !Number.isFinite(sourceEnd)
				? trimBefore
				: inferredDuration && !loops && Number.isFinite(sourceEnd)
					? Math.max(0, sourceEnd - sourceDuration(spatialMaximumDuration))
					: 0,
		),
	);
	const maximumTrimBefore = Math.max(
		trimBefore,
		Math.min(
			keyframeLimits.maximumEnd - localDuration,
			isMedia && !Number.isFinite(sourceEnd)
				? trimBefore
				: Math.max(0, sourceEnd - sourceDuration(reservedDuration)),
		),
	);
	const spatialLimitReason: TimelineTrimLimitReason =
		maximumEnd === maximumNeighbourEnd
			? 'adjacent-clip'
			: parentEnd === timelineDurationInFrames
				? 'composition-edge'
				: 'parent-edge';
	const minimumDurationReason =
		getTimelineTrimLimitReason(minimumDuration, [
			[keyframeMinimumDuration, keyframeLimits.minimumReason],
			[
				transitionLimits.minimum,
				transitionLimits.minimum > 1 ? 'transition-limit' : 'minimum-duration',
			],
			[minimumDuration, 'minimum-duration'],
		]) ?? 'trim-limit';
	const minimumFromReason: TimelineTrimLimitReason =
		minimumFrom === parentFrame(minimumNeighbourStart)
			? 'adjacent-clip'
			: sequence.parent === null
				? 'composition-edge'
				: 'parent-edge';
	return {
		playbackRate,
		parentFrame,
		sourceDuration,
		maximumEnd,
		keyframes: {
			minimumDuration: keyframeMinimumDuration,
			maximumDuration: keyframeMaximumDuration,
			minimumReason: keyframeLimits.minimumReason,
			maximumReason: keyframeLimits.maximumReason,
		},
		initialDuration,
		minimumDuration,
		maximumDuration: Math.max(minimumDuration, maximumDuration),
		minimumFrom,
		maximumFrom,
		minimumTrimBefore,
		maximumTrimBefore,
		limitReasons: {
			minimumDuration: minimumDurationReason,
			maximumDuration:
				getTimelineTrimLimitReason(Math.max(minimumDuration, maximumDuration), [
					[keyframeMaximumDuration, keyframeLimits.maximumReason],
					[spatialMaximumDuration, spatialLimitReason],
					[minimumDuration, minimumDurationReason],
					[maximumDuration, isMedia ? 'source-end' : 'content-end'],
				]) ?? 'trim-limit',
			minimumFrom: minimumFromReason,
			minimumTrimBefore:
				getTimelineTrimLimitReason(minimumTrimBefore, [
					[
						keyframeLimits.minimumEnd - localDuration,
						keyframeLimits.minimumReason,
					],
					[0, 'source-start'],
					[
						minimumTrimBefore,
						isMedia && !Number.isFinite(sourceEnd)
							? 'unknown-media-duration'
							: spatialLimitReason,
					],
				]) ?? 'trim-limit',
			maximumTrimBefore:
				getTimelineTrimLimitReason(maximumTrimBefore, [
					[
						keyframeLimits.maximumEnd - localDuration,
						keyframeLimits.maximumReason,
					],
					[
						maximumTrimBefore,
						isMedia && !Number.isFinite(sourceEnd)
							? 'unknown-media-duration'
							: 'source-end',
					],
				]) ?? 'trim-limit',
		},
		maximumTrimAfter:
			inferredDuration && !loops
				? Math.min(
						keyframeLimits.maximumEnd,
						sourceMaximumTrimAfter,
						trimBefore + sourceDuration(spatialMaximumDuration),
					)
				: sourceMaximumTrimAfter,
		minimumTrimAfter: trimBefore + sourceDuration(reservedDuration),
	};
};

export type TimelineSequenceTimingLimits = ReturnType<
	typeof getTimelineSequenceTimingLimits
>;
