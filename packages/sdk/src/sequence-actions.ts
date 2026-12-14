import type {CanUpdateSequencePropSource, TSequence} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';

export type EditorSequenceActions = {
	readonly canMove: boolean;
	readonly canTrimStart: boolean;
	readonly canTrimEnd: boolean;
	readonly canDuplicate: boolean;
	readonly canDelete: boolean;
	readonly canReorder: boolean;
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
	};
};
