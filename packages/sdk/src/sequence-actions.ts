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

export const getSplitBoundaryTolerance = (...values: number[]) => {
	let scale = 1;
	for (const value of values) {
		if (Number.isFinite(value)) {
			scale = Math.max(scale, Math.abs(value));
		}
	}

	return Number.EPSILON * scale * 64;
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

		if (splitFrame <= start + getSplitBoundaryTolerance(splitFrame, start)) {
			return {
				canSplit: false,
				reason: 'at-or-before-start',
			};
		}

		if (
			Number.isFinite(end) &&
			splitFrame >= end - getSplitBoundaryTolerance(splitFrame, start, end)
		) {
			return {
				canSplit: false,
				reason: 'at-or-after-end',
			};
		}
	}

	return {canSplit: true};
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
		}).canSplit,
	};
};
