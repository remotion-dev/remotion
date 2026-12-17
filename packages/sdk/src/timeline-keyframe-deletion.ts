import type {
	CanUpdateSequencePropStatus,
	SequencePropsSubscriptionKey,
} from 'remotion';
import {Internals} from 'remotion';

type TimelineKeyframeDeletion = {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly fieldKey: string;
	readonly sourceFrame: number;
} & (
	| {readonly type: 'sequence'}
	| {readonly type: 'effect'; readonly effectIndex: number}
);

export const getValueWhenLastKeyframeDeleted = ({
	propStatus,
	playheadSourceFrame,
}: {
	propStatus: CanUpdateSequencePropStatus | null | undefined;
	playheadSourceFrame: number;
}): unknown | null => {
	if (
		propStatus?.status !== 'keyframed' ||
		!Number.isFinite(playheadSourceFrame)
	) {
		return null;
	}

	return (
		Internals.interpolateKeyframedStatus({
			forceSpringAllowTail: null,
			frame: playheadSourceFrame,
			status: propStatus,
		}) ?? null
	);
};

export const deduplicateTimelineKeyframeDeletions = <
	T extends TimelineKeyframeDeletion,
>(
	deletions: readonly T[],
): T[] =>
	deletions.filter(
		(deletion, i, all) =>
			all.findIndex(
				(item) =>
					item.type === deletion.type &&
					(item.type !== 'effect' ||
						deletion.type !== 'effect' ||
						item.effectIndex === deletion.effectIndex) &&
					Internals.makeSequencePropsSubscriptionKey(item.nodePath) ===
						Internals.makeSequencePropsSubscriptionKey(deletion.nodePath) &&
					item.fieldKey === deletion.fieldKey &&
					item.sourceFrame === deletion.sourceFrame,
			) === i,
	);
