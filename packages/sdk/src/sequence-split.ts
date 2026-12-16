import type {
	CanUpdateSequencePropSource,
	PropStatuses,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {findTrackForNodePathInfo} from './find-track-for-node-path-info';
import type {
	SequenceNodePathInfo,
	EditorLayer,
} from './get-timeline-sequence-sort-key';
import {getKeyframeSourceFrame} from './keyframe-frames';
import type {EditorSelectionItem} from './selection';
import {getEditorSequenceSplitEligibility} from './sequence-actions';

export type EditorSequenceSplit =
	| {
			readonly canSplit: true;
			/** The frame to split at in the source, as `splitSequences()` expects. */
			readonly sourceFrame: number;
	  }
	| {
			readonly canSplit: false;
			readonly reason: string;
	  };

/** Whether a layer can be split at a composition frame, and where in its source. */
export const getEditorSequenceSplit = ({
	track,
	propStatuses,
	frame,
}: {
	readonly track: {
		readonly sequence: TSequence;
		readonly nodePathInfo: SequenceNodePathInfo | null;
		readonly keyframeDisplayOffset: number;
		readonly keyframePlaybackRate: number;
	};
	readonly propStatuses: Readonly<
		Record<string, CanUpdateSequencePropSource>
	> | null;
	readonly frame: number;
}): EditorSequenceSplit => {
	const eligibility = getEditorSequenceSplitEligibility({
		track,
		propStatuses,
		splitFrame: frame,
	});
	if (!eligibility.canSplit) {
		return eligibility;
	}

	return {
		canSplit: true,
		sourceFrame: getKeyframeSourceFrame({
			displayFrame: frame,
			keyframeDisplayOffset: track.keyframeDisplayOffset,
			keyframePlaybackRate: track.keyframePlaybackRate,
			propStatus: null,
		}),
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
		const {nodePathInfo} = selection;
		const track = findTrackForNodePathInfo({tracks, nodePathInfo});
		const sequencePropStatuses = propStatuses
			? Internals.getPropStatusesCtx(
					propStatuses,
					nodePathInfo.sequenceSubscriptionKey,
				)
			: undefined;
		if (requirePropStatuses && sequencePropStatuses === undefined) {
			skipped.push({
				nodePathInfo,
				reason: 'Waiting for sequence prop status',
			});
			continue;
		}

		if (!track) {
			skipped.push({
				nodePathInfo,
				reason: 'Could not find selected sequence',
			});
			continue;
		}

		const split = getEditorSequenceSplit({
			track: {...track, nodePathInfo},
			propStatuses: sequencePropStatuses ?? {},
			frame: splitFrame,
		});
		if (split.canSplit) {
			eligible.push({
				nodePathInfo,
				splitFrame: split.sourceFrame,
				expectedDuration: splitFrame - track.sequence.from,
			});
		} else {
			skipped.push({nodePathInfo, reason: split.reason});
		}
	}

	return {eligible, skipped};
};
