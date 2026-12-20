import type {CanUpdateSequencePropSource} from 'remotion';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {
	getEditorSequenceSplitEligibility,
	type EditorSequenceSplitReason,
} from './sequence-actions';
import {getTimelineParentFrame} from './timeline-clock';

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
	readonly track: Pick<
		EditorLayer,
		| 'sequence'
		| 'nodePathInfo'
		| 'keyframeDisplayOffset'
		| 'keyframePlaybackRate'
	>;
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
		sourceFrame: getTimelineParentFrame({track, frame}),
	};
};
