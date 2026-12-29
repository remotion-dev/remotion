import {hasSequenceTimingTraits} from '@remotion/studio-shared';
import type {CanUpdateSequencePropSource, TSequence} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';

export type EditorSequenceActions = {
	readonly canMove: boolean;
	readonly canTrimStart: boolean;
	readonly canTrimEnd: boolean;
	readonly canDuplicate: boolean;
	readonly canDelete: boolean;
	readonly canReorder: boolean;
	readonly canSplit: boolean;
};

export type EditorSequenceSplitReason =
	| 'track-container'
	| 'frame-not-an-integer'
	| 'inside-series'
	| 'looped'
	| 'not-linked-to-source'
	| 'no-timing-props'
	| 'repeated-element'
	| 'timing-props-not-static'
	| 'at-or-before-start'
	| 'at-or-after-end';

export type TimelineLayerMoveReason =
	| 'mixed-selection'
	| 'not-linked-to-source'
	| 'inside-series'
	| 'track-container'
	| 'source-unknown'
	| 'no-from-prop'
	| 'from-not-static';

export type TimelineLayerTrimReason =
	| 'mixed-selection'
	| 'not-linked-to-source'
	| 'track-container'
	| 'inside-series'
	| 'looped'
	| 'unsupported-layer-type'
	| 'source-unknown'
	| 'no-from-prop'
	| 'from-not-static'
	| 'no-duration-prop'
	| 'duration-not-static'
	| 'no-trim-before-prop'
	| 'trim-before-not-static'
	| 'unknown-media-duration';

type EditorSequenceSplitEligibility =
	| {
			readonly canSplit: true;
	  }
	| {
			readonly canSplit: false;
			readonly reason: EditorSequenceSplitReason;
	  };

export const isTransitionSeriesSequence = (sequence: TSequence) =>
	sequence.controls?.componentIdentity ===
	'dev.remotion.transitions.TransitionSeries.Sequence';

export const isSeriesSequence = (sequence: TSequence) =>
	sequence.controls?.componentIdentity ===
	'dev.remotion.remotion.Series.Sequence';

export const isCascadingSequence = (sequence: TSequence) =>
	isSeriesSequence(sequence) || isTransitionSeriesSequence(sequence);

export const isTimelineSequenceDurationDraggable = (sequence: TSequence) => {
	const isInteractiveCascadingSequence = isCascadingSequence(sequence);
	if (sequence.loopDisplay || sequence.timelineTrack?.role === 'track') {
		return false;
	}

	return (
		(sequence.type === 'sequence' ||
			sequence.type === 'image' ||
			sequence.type === 'audio' ||
			sequence.type === 'video') &&
		(!sequence.isInsideSeries || isInteractiveCascadingSequence) &&
		Boolean(sequence.controls)
	);
};

export const isTimelineSequenceLeftEdgeDraggable = (sequence: TSequence) => {
	return (
		sequence.timelineTrack?.role !== 'track' &&
		(!sequence.isInsideSeries || isCascadingSequence(sequence)) &&
		Boolean(sequence.controls) &&
		(sequence.type === 'sequence' ||
			sequence.type === 'image' ||
			sequence.type === 'audio' ||
			sequence.type === 'video')
	);
};

const staticNumberish = (
	status: CanUpdateSequencePropSource | undefined,
): boolean => {
	if (!status) {
		return true;
	}

	return (
		status.status === 'static' &&
		(typeof status.codeValue === 'number' || status.codeValue === undefined)
	);
};

/** Whether the source code of a layer allows splitting it, and at which frame. */
export const getEditorSequenceSplitEligibility = ({
	track,
	propStatuses,
	splitFrame = null,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
		readonly keyframeDisplayOffset?: number;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
	readonly splitFrame?: number | null;
}): EditorSequenceSplitEligibility => {
	const {sequence, nodePathInfo} = track;

	if (
		sequence.timelineTrack?.role === 'track' ||
		sequence.controls?.componentIdentity === 'dev.remotion.remotion.Track'
	) {
		return {
			canSplit: false,
			reason: 'track-container',
		};
	}

	if (splitFrame !== null && !Number.isInteger(splitFrame)) {
		return {
			canSplit: false,
			reason: 'frame-not-an-integer',
		};
	}

	if (sequence.isInsideSeries) {
		return {
			canSplit: false,
			reason: 'inside-series',
		};
	}

	// `trimBefore` is both where playback starts and where the loop restarts,
	// so the right half could not resume mid-cycle.
	if (sequence.loopDisplay) {
		return {
			canSplit: false,
			reason: 'looped',
		};
	}

	if (!nodePathInfo || !sequence.controls) {
		return {
			canSplit: false,
			reason: 'not-linked-to-source',
		};
	}

	if (
		!hasSequenceTimingTraits(nodePathInfo.sequenceSubscriptionKey.sequenceKeys)
	) {
		return {
			canSplit: false,
			reason: 'no-timing-props',
		};
	}

	if (nodePathInfo.numberOfSequencesWithThisNodePath > 1) {
		return {
			canSplit: false,
			reason: 'repeated-element',
		};
	}

	if (propStatuses === null) {
		return {
			canSplit: false,
			reason: 'timing-props-not-static',
		};
	}

	if (
		!staticNumberish(propStatuses.from) ||
		!staticNumberish(propStatuses.durationInFrames) ||
		!staticNumberish(propStatuses.trimBefore) ||
		!staticNumberish(propStatuses.playbackRate)
	) {
		return {
			canSplit: false,
			reason: 'timing-props-not-static',
		};
	}

	if (splitFrame !== null) {
		const start = sequence.from;
		const end =
			sequence.duration === Infinity
				? Infinity
				: sequence.from + sequence.duration;
		const offsetMagnitude = Math.abs(track.keyframeDisplayOffset ?? 0);
		const startTolerance =
			Number.EPSILON *
			Math.max(1, Math.abs(splitFrame), Math.abs(start), offsetMagnitude) *
			64;

		if (splitFrame <= start + startTolerance) {
			return {
				canSplit: false,
				reason: 'at-or-before-start',
			};
		}

		if (end !== Infinity) {
			const endTolerance =
				Number.EPSILON *
				Math.max(1, Math.abs(splitFrame), Math.abs(end), offsetMagnitude) *
				64;
			if (splitFrame >= end - endTolerance) {
				return {
					canSplit: false,
					reason: 'at-or-after-end',
				};
			}
		}
	}

	return {canSplit: true};
};

export const getTimelineLayerMoveReason = ({
	track: {sequence, nodePathInfo},
	propStatuses,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
}): TimelineLayerMoveReason | null => {
	if (nodePathInfo === null || !sequence.controls) {
		return 'not-linked-to-source';
	}

	if (sequence.isInsideSeries) {
		return 'inside-series';
	}

	if (sequence.timelineTrack?.role === 'track') {
		return 'track-container';
	}

	if (propStatuses === null) {
		return 'source-unknown';
	}

	if (!propStatuses.from) {
		return 'no-from-prop';
	}

	return propStatuses.from.status === 'static' ? null : 'from-not-static';
};

export const getTimelineLayerTrimEndReason = ({
	track: {sequence, nodePathInfo},
	propStatuses,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
}): TimelineLayerTrimReason | null => {
	if (nodePathInfo === null || !sequence.controls) {
		return 'not-linked-to-source';
	}

	if (sequence.timelineTrack?.role === 'track') {
		return 'track-container';
	}

	if (sequence.isInsideSeries && !isCascadingSequence(sequence)) {
		return 'inside-series';
	}

	if (sequence.loopDisplay) {
		return 'looped';
	}

	if (
		sequence.type !== 'sequence' &&
		sequence.type !== 'image' &&
		sequence.type !== 'audio' &&
		sequence.type !== 'video'
	) {
		return 'unsupported-layer-type';
	}

	if (propStatuses === null) {
		return 'source-unknown';
	}

	if (!propStatuses.durationInFrames) {
		return 'no-duration-prop';
	}

	return propStatuses.durationInFrames.status === 'static'
		? null
		: 'duration-not-static';
};

export const getTimelineLayerTrimStartReason = ({
	track: {sequence, nodePathInfo},
	propStatuses,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
}): TimelineLayerTrimReason | null => {
	if (nodePathInfo === null || !sequence.controls) {
		return 'not-linked-to-source';
	}

	if (sequence.timelineTrack?.role === 'track') {
		return 'track-container';
	}

	if (sequence.isInsideSeries && !isCascadingSequence(sequence)) {
		return 'inside-series';
	}

	if (
		sequence.type !== 'sequence' &&
		sequence.type !== 'image' &&
		sequence.type !== 'audio' &&
		sequence.type !== 'video'
	) {
		return 'unsupported-layer-type';
	}

	if (propStatuses === null) {
		return 'source-unknown';
	}

	if (!isCascadingSequence(sequence)) {
		if (!propStatuses.from) {
			return 'no-from-prop';
		}

		if (propStatuses.from.status !== 'static') {
			return 'from-not-static';
		}
	}

	if (!propStatuses.durationInFrames) {
		return 'no-duration-prop';
	}

	if (propStatuses.durationInFrames.status !== 'static') {
		return 'duration-not-static';
	}

	if (!propStatuses.trimBefore) {
		return 'no-trim-before-prop';
	}

	return propStatuses.trimBefore.status === 'static'
		? null
		: 'trim-before-not-static';
};

/** The actions that the source code of a layer allows. */
export const getEditorSequenceActions = ({
	track,
	propStatuses,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
}): EditorSequenceActions => {
	const {sequence, nodePathInfo} = track;
	const canDelete = Boolean(sequence.controls) && nodePathInfo !== null;

	return {
		canMove: getTimelineLayerMoveReason({track, propStatuses}) === null,
		canTrimStart:
			getTimelineLayerTrimStartReason({track, propStatuses}) === null,
		canTrimEnd: getTimelineLayerTrimEndReason({track, propStatuses}) === null,
		canDuplicate:
			canDelete && nodePathInfo.numberOfSequencesWithThisNodePath <= 1,
		canDelete,
		canReorder: nodePathInfo?.numberOfSequencesWithThisNodePath === 1,
		canSplit: getEditorSequenceSplitEligibility({
			track,
			propStatuses,
		}).canSplit,
	};
};
