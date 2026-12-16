import type {CanUpdateSequencePropSource, TSequence} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import {getKeyframeSourceFrame} from './keyframe-frames';
import {
	getEditorSequenceSplitEligibility,
	type EditorSequenceSplitReason,
} from './sequence-actions';

export type EditorSequenceSplit =
	| {
			readonly canSplit: true;
			/** The frame to split at in the source, as `splitSequences()` expects. */
			readonly sourceFrame: number;
	  }
	| {
			readonly canSplit: false;
			/** Why the layer cannot be split. The application writes the text. */
			readonly reason: EditorSequenceSplitReason;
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
