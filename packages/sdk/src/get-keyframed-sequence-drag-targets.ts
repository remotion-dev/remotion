import type {
	CanUpdateSequencePropStatusKeyframed,
	InteractivitySchema,
	PropStatuses,
	SequencePropsSubscriptionKey,
	TSequence,
} from 'remotion';
import {Internals} from 'remotion';
import {getParentSequencePlaybackRate} from './get-sequence-visible-range';

export type TimelineSequenceKeyframeDragTarget = {
	readonly parentPlaybackRate: number;
	readonly fileName: string;
	readonly fieldKey: string;
	readonly isDescendant: boolean;
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly schema: InteractivitySchema;
	readonly status: CanUpdateSequencePropStatusKeyframed;
};

export type TimelineSequenceEffectKeyframeDragTarget =
	TimelineSequenceKeyframeDragTarget & {
		readonly effectIndex: number;
	};

export const isKeyframeInSequenceSource = (
	root: SequencePropsSubscriptionKey,
	descendant: SequencePropsSubscriptionKey,
): boolean => {
	if (root.absolutePath !== descendant.absolutePath) {
		return false;
	}

	const elementPath = root.nodePath.slice(0, -1);
	return elementPath.every(
		(segment, index) => descendant.nodePath[index] === segment,
	);
};

export const getKeyframedSequenceDragTargets = ({
	nodePath: sourceNodePath,
	sequence,
	sequences,
	effects,
	propStatuses,
	isDescendant,
}: {
	readonly nodePath: SequencePropsSubscriptionKey;
	readonly sequence: TSequence;
	readonly sequences: readonly TSequence[];
	// The index in this list is the `effectIndex` in `propStatuses`.
	readonly effects: readonly {
		readonly definition: {readonly schema: InteractivitySchema};
	}[];
	readonly propStatuses: PropStatuses;
	readonly isDescendant: boolean;
}): {
	readonly effectKeyframes: TimelineSequenceEffectKeyframeDragTarget[];
	readonly sequenceKeyframes: TimelineSequenceKeyframeDragTarget[];
} => {
	const nodePath = {
		...sourceNodePath,
		videoConfigValues: sequence.controls?.videoConfigValues ?? null,
	};
	const status =
		propStatuses[Internals.makeSequencePropsSubscriptionKey(nodePath)];
	if (status === null || status === undefined || !status.canUpdate) {
		return {effectKeyframes: [], sequenceKeyframes: []};
	}

	const sequenceSchema = sequence.controls?.schema;
	const sequenceKeyframes =
		sequenceSchema === undefined
			? []
			: Object.entries(
					Internals.evaluateSourcePropStatuses(
						status.props,
						sequence.controls?.videoConfigValues ?? null,
					),
				).flatMap(([fieldKey, propStatus]) =>
					propStatus.status === 'keyframed' &&
					(!isDescendant || propStatus.keyframeDisplayOffsetAdjustment !== null)
						? [
								{
									parentPlaybackRate:
										(propStatus.keyframePlaybackRateAdjustment ?? 1) *
										getParentSequencePlaybackRate(sequence, sequences),
									fileName: nodePath.absolutePath,
									fieldKey,
									isDescendant,
									nodePath,
									schema: sequenceSchema,
									status: propStatus,
								},
							]
						: [],
				);

	const effectKeyframes = status.effects.flatMap((effectStatus) => {
		if (!effectStatus.canUpdate) {
			return [];
		}

		const effectSchema = effects[effectStatus.effectIndex]?.definition.schema;
		if (effectSchema === undefined) {
			return [];
		}

		return Object.entries(
			Internals.evaluateSourcePropStatuses(
				effectStatus.props,
				sequence.controls?.videoConfigValues ?? null,
			),
		).flatMap(([fieldKey, propStatus]) =>
			propStatus.status === 'keyframed' &&
			(!isDescendant || propStatus.keyframeDisplayOffsetAdjustment !== null)
				? [
						{
							effectIndex: effectStatus.effectIndex,
							parentPlaybackRate:
								(propStatus.keyframePlaybackRateAdjustment ?? 1) *
								getParentSequencePlaybackRate(sequence, sequences),
							fileName: nodePath.absolutePath,
							fieldKey,
							isDescendant,
							nodePath,
							schema: effectSchema,
							status: propStatus,
						},
					]
				: [],
		);
	});

	return {effectKeyframes, sequenceKeyframes};
};
