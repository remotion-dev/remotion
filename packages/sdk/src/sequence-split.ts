import type {
	CanUpdateSequencePropStatus,
	PropStatuses,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {findTrackForNodePathInfo} from './find-track-for-node-path-info';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from './get-timeline-sequence-sort-key';
import type {EditorSelectionItem} from './selection';
import {
	getEditorSequenceSplitEligibility,
	getSequenceSourceSplitFrame,
} from './sequence-actions';

export type SplitTimelineSequenceEligibility =
	| {
			canSplit: true;
			nodePathInfo: SequenceNodePathInfo;
	  }
	| {
			canSplit: false;
			reason: string;
	  };

type SplitPropStatuses = Partial<
	Record<
		'from' | 'durationInFrames' | 'trimBefore' | 'playbackRate',
		CanUpdateSequencePropStatus
	>
>;

export const getTimelineSequenceSplitEligibility = ({
	selection,
	sequence,
	splitFrame,
	propStatuses,
}: {
	selection: EditorSelectionItem;
	sequence: TSequence | null;
	splitFrame: number;
	propStatuses?: SplitPropStatuses;
}): SplitTimelineSequenceEligibility => {
	if (selection.type !== 'sequence') {
		return {
			canSplit: false,
			reason: 'Select one sequence to split',
		};
	}

	if (!sequence) {
		return {
			canSplit: false,
			reason: 'Could not find selected sequence',
		};
	}

	const eligibility = getEditorSequenceSplitEligibility({
		track: {
			sequence,
			nodePathInfo: selection.nodePathInfo,
		},
		propStatuses: propStatuses ?? {},
		splitFrame,
	});
	if (!eligibility.canSplit) {
		return eligibility;
	}

	return {
		canSplit: true,
		nodePathInfo: selection.nodePathInfo,
	};
};

type SplitTarget = {
	nodePathInfo: SequenceNodePathInfo;
	splitFrame: number;
	expectedDuration: number;
};

type SelectedSplitOptions = {
	selections: readonly EditorSelectionItem[];
	tracks: readonly EditorLayer[];
	propStatuses: PropStatuses | undefined;
	splitFrame: number;
};
export const prepareSelectedSplits = (
	{selections, tracks, propStatuses, splitFrame}: SelectedSplitOptions,
	requirePropStatuses: boolean,
) => {
	const eligible: SplitTarget[] = [];
	const skipped: {nodePathInfo: SequenceNodePathInfo; reason: string}[] = [];
	for (const selection of selections) {
		if (selection.type !== 'sequence') continue;
		const track = findTrackForNodePathInfo({
			tracks,
			nodePathInfo: selection.nodePathInfo,
		});
		const sequencePropStatuses = propStatuses
			? Internals.getPropStatusesCtx(
					propStatuses,
					selection.nodePathInfo.sequenceSubscriptionKey,
				)
			: undefined;
		if (requirePropStatuses && sequencePropStatuses === undefined) {
			skipped.push({
				nodePathInfo: selection.nodePathInfo,
				reason: 'Waiting for sequence prop status',
			});
			continue;
		}

		const eligibility = getTimelineSequenceSplitEligibility({
			selection,
			sequence: track?.sequence ?? null,
			splitFrame,
			propStatuses: sequencePropStatuses,
		});
		if (eligibility.canSplit && track) {
			eligible.push({
				nodePathInfo: eligibility.nodePathInfo,
				splitFrame: getSequenceSourceSplitFrame({
					timelineFrame: splitFrame,
					keyframeDisplayOffset: track.keyframeDisplayOffset,
					keyframePlaybackRate: track.keyframePlaybackRate,
				}),
				expectedDuration: splitFrame - track.sequence.from,
			});
		} else {
			skipped.push({
				nodePathInfo: selection.nodePathInfo,
				reason: eligibility.canSplit
					? 'Could not find selected sequence'
					: eligibility.reason,
			});
		}
	}

	return {eligible, skipped};
};
