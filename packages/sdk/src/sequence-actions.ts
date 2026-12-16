import {hasSequenceTimingTraits} from '@remotion/studio-shared';
import type {CanUpdateSequencePropSource, TSequence} from 'remotion';
import type {
	EditorLayer,
	SequenceNodePathInfo,
} from './get-timeline-sequence-sort-key';

export type EditorSequenceActions = {
	readonly canMove: boolean;
	readonly canTrimStart: boolean;
	readonly canTrimEnd: boolean;
	readonly canDuplicate: boolean;
	readonly canDelete: boolean;
	readonly canReorder: boolean;
	readonly canSplit: boolean;
};

export type EditorSequenceSplitEligibility =
	| {
			readonly canSplit: true;
	  }
	| {
			readonly canSplit: false;
			readonly reason: string;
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
			reason: 'Track containers cannot be split from the Studio',
		};
	}

	if (splitFrame !== null && !Number.isInteger(splitFrame)) {
		return {
			canSplit: false,
			reason: 'Split frame must be an integer',
		};
	}

	if (sequence.isInsideSeries) {
		return {
			canSplit: false,
			reason: 'Series.Sequence clips cannot be split from source',
		};
	}

	// `trimBefore` is both where playback starts and where the loop restarts,
	// so the right half could not resume mid-cycle.
	if (sequence.loopDisplay) {
		return {
			canSplit: false,
			reason: 'Looping sequences cannot be split',
		};
	}

	if (!nodePathInfo || !sequence.controls) {
		return {
			canSplit: false,
			reason: 'Sequence has no editable source node',
		};
	}

	if (
		!hasSequenceTimingTraits(nodePathInfo.sequenceSubscriptionKey.sequenceKeys)
	) {
		return {
			canSplit: false,
			reason: 'Sequence does not expose timing traits that can be split',
		};
	}

	if (nodePathInfo.numberOfSequencesWithThisNodePath > 1) {
		return {
			canSplit: false,
			reason: 'Programmatically duplicated sequences cannot be split',
		};
	}

	if (propStatuses === null) {
		return {
			canSplit: false,
			reason: 'Sequence timing props must be static numbers',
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
			reason: 'Sequence timing props must be static numbers',
		};
	}

	if (splitFrame !== null) {
		const start = sequence.from;
		const end =
			sequence.duration === Infinity
				? Infinity
				: sequence.from + sequence.duration;

		if (splitFrame <= start) {
			return {
				canSplit: false,
				reason: 'Cannot split at the sequence start',
			};
		}

		if (splitFrame >= end) {
			return {
				canSplit: false,
				reason: 'Cannot split at the sequence end',
			};
		}
	}

	return {canSplit: true};
};

export const getSequenceSourceSplitFrame = ({
	timelineFrame,
	keyframeDisplayOffset,
	keyframePlaybackRate,
}: {
	readonly timelineFrame: number;
	readonly keyframeDisplayOffset: EditorLayer['keyframeDisplayOffset'];
	readonly keyframePlaybackRate: EditorLayer['keyframePlaybackRate'];
}): number => {
	return (timelineFrame - keyframeDisplayOffset) * keyframePlaybackRate;
};

/** The actions that the source code of a layer allows. */
export const getEditorSequenceActions = ({
	track,
	propStatuses,
	splitFrame = null,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
	readonly splitFrame?: number | null;
}): EditorSequenceActions => {
	const {sequence, nodePathInfo} = track;
	const fromCanUpdate = propStatuses?.from?.status === 'static';
	const durationCanUpdate = propStatuses?.durationInFrames?.status === 'static';
	const trimBeforeCanUpdate = propStatuses?.trimBefore?.status === 'static';
	const canDelete = Boolean(sequence.controls) && nodePathInfo !== null;

	return {
		canMove:
			nodePathInfo !== null &&
			!sequence.isInsideSeries &&
			sequence.timelineTrack?.role !== 'track' &&
			Boolean(sequence.controls) &&
			fromCanUpdate,
		canTrimStart:
			nodePathInfo !== null &&
			isTimelineSequenceLeftEdgeDraggable(sequence) &&
			(isCascadingSequence(sequence) || fromCanUpdate) &&
			durationCanUpdate &&
			trimBeforeCanUpdate,
		canTrimEnd:
			nodePathInfo !== null &&
			isTimelineSequenceDurationDraggable(sequence) &&
			durationCanUpdate,
		canDuplicate:
			canDelete && nodePathInfo.numberOfSequencesWithThisNodePath <= 1,
		canDelete,
		canReorder: nodePathInfo?.numberOfSequencesWithThisNodePath === 1,
		canSplit: getEditorSequenceSplitEligibility({
			track,
			propStatuses,
			splitFrame,
		}).canSplit,
	};
};
