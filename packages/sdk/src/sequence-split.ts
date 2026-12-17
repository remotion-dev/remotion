import type {CanUpdateSequencePropSource, VideoConfigValues} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import type {EditorLayer} from './get-timeline-sequence-sort-key';
import {
	getEditorSequenceSplitEligibility,
	getSplitBoundaryTolerance,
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

const readStaticNumericProp = (
	status: CanUpdateSequencePropSource | undefined,
	videoConfigValues: VideoConfigValues | null,
	defaultValue: number,
): number | null => {
	if (!status || status.status !== 'static') {
		return null;
	}

	if (status.numericExpression !== undefined) {
		const evaluated = NoReactInternals.evaluateSourceNumericValue(
			status.numericExpression,
			videoConfigValues,
		);
		return Number.isNaN(evaluated) ? null : evaluated;
	}

	if (typeof status.codeValue === 'number') {
		return status.codeValue;
	}

	return defaultValue;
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

	const sourceFrame = getTimelineParentFrame({track, frame});
	if (propStatuses !== null) {
		const videoConfigValues =
			track.nodePathInfo?.sequenceSubscriptionKey.videoConfigValues ??
			track.sequence.controls?.videoConfigValues ??
			null;
		const sourceFrom = readStaticNumericProp(
			propStatuses.from,
			videoConfigValues,
			0,
		);
		if (
			sourceFrom !== null &&
			sourceFrame <=
				sourceFrom + getSplitBoundaryTolerance(sourceFrame, sourceFrom)
		) {
			return {
				canSplit: false,
				reason: 'at-or-before-start',
			};
		}

		const sourceDuration = readStaticNumericProp(
			propStatuses.durationInFrames,
			videoConfigValues,
			Infinity,
		);
		if (sourceFrom !== null && sourceDuration !== null) {
			const playbackRate =
				readStaticNumericProp(
					propStatuses.playbackRate,
					videoConfigValues,
					1,
				) ?? 1;
			if (playbackRate > 0) {
				const sourceEnd =
					sourceDuration === Infinity
						? Infinity
						: sourceFrom + sourceDuration / playbackRate;
				if (
					Number.isFinite(sourceEnd) &&
					sourceFrame >=
						sourceEnd -
							getSplitBoundaryTolerance(sourceFrame, sourceFrom, sourceEnd)
				) {
					return {
						canSplit: false,
						reason: 'at-or-after-end',
					};
				}
			}
		}
	}

	return {
		canSplit: true,
		sourceFrame,
	};
};
